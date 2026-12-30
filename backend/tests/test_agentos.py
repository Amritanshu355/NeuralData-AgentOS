import os, tempfile, unittest, time, asyncio, httpx
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from pydantic import ValidationError
from app import store, engine, runner
from app.main import app
from app.schemas import Workflow, RunRequest


def graph(edges=None):
    return {
        "id": "test",
        "name": "Test graph",
        "agents": [{"id": x, "name": x, "role": "test"} for x in ("a", "b", "c")],
        "edges": (
            edges
            if edges is not None
            else [{"source": "a", "target": "c"}, {"source": "b", "target": "c"}]
        ),
    }


class TestAPI(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.patch = patch.object(
            store, "DB_PATH", str(Path(self.temp.name) / "test.sqlite")
        )
        self.patch.start()
        self.client = TestClient(app)
        self.client.__enter__()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        self.patch.stop()
        self.temp.cleanup()

    def test_workflow_memory(self):
        self.assertEqual(
            self.client.put("/api/workflows/test", json=graph()).status_code, 200
        )
        self.assertEqual(self.client.get("/api/workflows").json()[0]["id"], "test")
        self.assertEqual(
            self.client.post(
                "/api/memory", json={"title": "Retail", "content": "Sales are seasonal"}
            ).status_code,
            201,
        )
        self.assertEqual(len(self.client.get("/api/memory?q=seasonal").json()), 1)
        self.assertEqual(self.client.get("/api/memory?q=unrelated").json(), [])

    def test_graph_parallel_and_dependencies(self):
        r = self.client.post(
            "/api/runs",
            json={"workflow": graph(), "task": "Analyze sales", "mode": "demo"},
        )
        self.assertEqual(r.status_code, 202)
        key = r.json()["id"]
        for _ in range(100):
            result = self.client.get("/api/runs/" + key).json()
            if result["status"] == "completed":
                break
            time.sleep(0.04)
        self.assertEqual(result["status"], "completed")
        messages = [e["message"] for e in result["events"]]
        self.assertLess(messages.index("b started"), messages.index("a completed"))
        self.assertGreater(messages.index("c started"), messages.index("a completed"))
        self.assertGreater(messages.index("c started"), messages.index("b completed"))
        self.assertIn("a (a)", result["agents"]["c"]["output"])
        self.assertIn("b (b)", result["agents"]["c"]["output"])
        self.assertEqual(len(self.client.get("/api/runs").json()), 1)

    def test_cycle_and_missing_edge(self):
        for es in [
            [{"source": "a", "target": "b"}, {"source": "b", "target": "a"}],
            [{"source": "a", "target": "missing"}],
        ]:
            self.assertEqual(
                self.client.put("/api/workflows/test", json=graph(es)).status_code, 422
            )

    def test_cancel(self):
        key = self.client.post(
            "/api/runs", json={"workflow": graph(), "task": "Analyze sales"}
        ).json()["id"]
        r = self.client.post("/api/runs/" + key + "/cancel").json()
        self.assertEqual(r["status"], "cancelled")
        self.assertTrue(all(a["status"] == "cancelled" for a in r["agents"].values()))

    def test_origin_denied(self):
        self.assertEqual(
            self.client.get(
                "/api/runs", headers={"Origin": "https://untrusted.example"}
            ).status_code,
            403,
        )

    def test_tool_allowlist_and_memory(self):
        self.assertEqual(
            engine.invoke_tool("calculator", {"expression": "(2+3)*4"}, ["calculator"]),
            "20",
        )
        for exp in ["__import__('os')", "2**10000000", "[1,2]", "1/0"]:
            with self.assertRaises((ValueError, ArithmeticError)):
                engine.invoke_tool("calculator", {"expression": exp}, ["calculator"])
        with self.assertRaises(ValueError):
            engine.invoke_tool("calculator", {"expression": "2+3"}, [])
        with self.assertRaises(ValueError):
            engine.invoke_tool("memory_lookup", {"query": "x"}, [])

    def test_nim_requires_key(self):
        with patch("app.config.NVIDIA_API_KEY", ""):
            self.assertEqual(
                self.client.post(
                    "/api/runs",
                    json={"workflow": graph(), "task": "Analyze sales", "mode": "nim"},
                ).status_code,
                503,
            )


class TestProvider(unittest.IsolatedAsyncioTestCase):
    async def test_tool_roundtrip(self):
        calls = []

        def responder(req):
            import json

            payload = json.loads(req.content)
            calls.append(payload)
            if len(calls) == 1:
                return httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "content": None,
                                    "tool_calls": [
                                        {
                                            "id": "1",
                                            "type": "function",
                                            "function": {
                                                "name": "calculator",
                                                "arguments": '{"expression":"2+3"}',
                                            },
                                        }
                                    ],
                                }
                            }
                        ],
                        "usage": {"total_tokens": 10},
                    },
                )
            self.assertEqual(payload["messages"][-1]["content"], "5")
            return httpx.Response(
                200,
                json={
                    "choices": [{"message": {"content": "Answer: 5"}}],
                    "usage": {"total_tokens": 12},
                },
            )

        from app.schemas import AgentSpec

        a = AgentSpec(
            id="a", name="Math", role="Math", tools=["calculator", "memory_lookup"]
        )
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(responder)
        ) as client:
            events = []
            result, tokens = await engine.execute_agent(
                a, "Calculate", {}, None, "nim", client, lambda *v: events.append(v)
            )
            self.assertEqual(result, "Answer: 5")
            self.assertEqual(tokens, 22)
            self.assertEqual(events, [("calculator", False)])
            self.assertEqual(
                [x["function"]["name"] for x in calls[0]["tools"]], ["calculator"]
            )


if __name__ == "__main__":
    unittest.main()
