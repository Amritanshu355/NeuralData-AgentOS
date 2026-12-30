from unittest import TestCase, IsolatedAsyncioTestCase
from unittest.mock import patch
import tempfile, os, hashlib, json, base64, io, zipfile
from fastapi.testclient import TestClient
from app import store, features, runner
from app.schemas import RunRequest
from app.main import app
from openpyxl import Workbook
from pypdf import PdfWriter
import httpx


class V3(TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.object(store, "DB_PATH", tmp.name + "/workspace"))
        self.enterContext(
            patch.dict(
                os.environ,
                {"ND_ACCOUNTS": "", "ENABLE_PYTHON": "", "BRAVE_SEARCH_KEY": ""},
            )
        )
        self.client = self.enterContext(TestClient(app))

    def test_private_sessions(self):
        salt = os.urandom(16)
        pwd = os.urandom(16).hex()
        record = (
            salt.hex()
            + ":"
            + hashlib.scrypt(pwd.encode(), salt=salt, n=16384, r=8, p=1).hex()
        )
        os.environ["ND_ACCOUNTS"] = json.dumps({"a": record, "b": record})

        def login(name):
            return {
                "x-session": self.client.post(
                    "/api/login", json={"user": name, "password": pwd}
                ).json()["token"]
            }

        self.assertEqual(self.client.get("/api/memory").status_code, 401)
        a, b = login("a"), login("b")
        self.client.post(
            "/api/memory", headers=a, json={"title": "Alpha", "content": "private"}
        )
        self.assertEqual(len(self.client.get("/api/memory", headers=a).json()), 1)
        self.assertEqual(self.client.get("/api/memory", headers=b).json(), [])
        self.client.post("/api/logout", headers=a)
        self.assertEqual(self.client.get("/api/memory", headers=a).status_code, 401)

    def test_market(self):
        self.client.post(
            "/api/market",
            json=dict(
                id="a", name="Reviewer", role="Research", tools=["memory_lookup"]
            ),
        )
        self.assertEqual(self.client.get("/api/market").json()[0]["tools"], [])

    def test_runner_disabled(self):
        self.assertEqual(
            self.client.post("/api/python", json={"code": "print(1)"}).status_code, 403
        )

    def test_legacy_switch_cannot_enable_server_code(self):
        with patch.dict(os.environ, {"ENABLE_PYTHON": "1"}):
            self.assertEqual(self.client.post("/api/python", json={"code": "print(1)"}).status_code, 403)
            self.assertEqual(self.client.get("/api/config").json()["python_runtime"], "browser")

    def test_delete_finished_only(self):
        store.put("runs", "test", {"id": "test", "status": "running"})
        self.assertEqual(self.client.delete("/api/runs/test").status_code, 409)
        store.put("runs", "test", {"id": "test", "status": "completed"})
        self.assertEqual(self.client.delete("/api/runs/test").status_code, 200)
        self.assertEqual(self.client.get("/api/runs/test").status_code, 404)

    def test_files(self):
        wb = Workbook()
        wb.active.append(["Revenue", 222])
        sheet = io.BytesIO()
        wb.save(sheet)
        doc = io.BytesIO()
        with zipfile.ZipFile(doc, "w") as z:
            z.writestr("word/document.xml", "<p>Revenue</p>")
        for ext, data in [
            ("xlsx", sheet.getvalue()),
            ("docx", doc.getvalue()),
            ("csv", b"Revenue,222"),
        ]:
            r = self.client.post(
                "/api/documents",
                json=dict(name="test." + ext, data=base64.b64encode(data).decode()),
            )
            self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(len(store.memories("Revenue")), 3)

    def test_pdf(self):
        from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject

        pdf = PdfWriter()
        page = pdf.add_blank_page(200, 200)
        font = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
        )
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 10 100 Td (Revenue) Tj ET")
        page[NameObject("/Contents")] = pdf._add_object(stream)
        buf = io.BytesIO()
        pdf.write(buf)
        self.assertIn(
            "Revenue",
            features.extract(
                features.Upload(
                    name="a.pdf", data=base64.b64encode(buf.getvalue()).decode()
                )
            ),
        )

    def test_ranking(self):
        store.add_memory("van", "van")
        store.add_memory("van rental", "van rental contract")
        self.assertEqual(store.memories("rental contract")[0]["title"], "van rental")


class AI(IsolatedAsyncioTestCase):
    async def test_search_and_review(self):
        with patch.dict(os.environ, {"BRAVE_SEARCH_KEY": "mock"}):
            async with httpx.AsyncClient(
                transport=httpx.MockTransport(
                    lambda r: httpx.Response(
                        200,
                        json={
                            "web": {
                                "results": [
                                    {"url": "https://example.org", "title": "Test"}
                                ]
                            }
                        },
                    )
                )
            ) as c:
                sources = await features.research("query", c)
            self.assertEqual(sources[0]["url"], "https://example.org")
        with patch.object(store, "put"):
            req = RunRequest(
                workflow={
                    "name": "test",
                    "agents": [dict(id="a", role="test", name="A")],
                },
                mode="openai",
                task="Check answer",
                revise=True,
            )
            run = runner.create(req)
            outputs = iter(["draft", "fix", "final"])

            async def fake(*args):
                return next(outputs), 5

            await runner.execute(req, run, fake)
            self.assertEqual(run["agents"]["a"]["output"], "final")
            self.assertEqual(run["agents"]["a"]["tokens"], 15)


class Planning(IsolatedAsyncioTestCase):
    async def test_generated_team(self):
        graph = dict(
            name="Project",
            agents=[
                dict(id=x, name=x, role="Test", tools=["memory_lookup"]) for x in "abc"
            ],
            edges=[dict(source=x, target="c") for x in "ab"],
        )

        def respond(req):
            return httpx.Response(
                200, json={"choices": [{"message": {"content": json.dumps(graph)}}]}
            )

        client = httpx.AsyncClient
        with patch.dict(os.environ, {"OLLAMA_MODEL": "fixture"}), patch.object(
            features.httpx,
            "AsyncClient",
            side_effect=lambda **kw: client(transport=httpx.MockTransport(respond)),
        ):
            goal = features.Goal(task="Plan a test", mode="ollama")
            w = await features.plan(goal)
            self.assertEqual(w.objective, goal.task)
            self.assertFalse(any(a.tools for a in w.agents))
            graph["edges"].append(dict(source="c", target="a"))
            with self.assertRaises(features.HTTPException):
                await features.plan(goal)
