import unittest, tempfile
from unittest.mock import patch
from pathlib import Path
from app import store, runner
from app.schemas import RunRequest, Workflow
from pydantic import ValidationError


class UpgradeTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        db = patch.object(store, "DB_PATH", str(Path(folder.name) / "test.db"))
        db.start()
        self.addCleanup(db.stop)
        store.init()
        self.graph = dict(
            name="Team",
            objective="Retail sales",
            agents=[
                dict(id="a", name="A", role="Expert", tools=["memory_lookup"]),
                dict(id="b", name="B", role="Expert"),
                dict(id="c", name="C", role="Expert"),
            ],
            edges=[dict(source="a", target="c")],
        )

    async def test_memory_permissions_and_snapshot(self):
        store.add_memory("Retail", "Seasonality")
        observed = {}

        async def fake(agent, task, parents, memory, *rest):
            observed[agent.id] = memory
            return "result", 3

        req = RunRequest(workflow=self.graph, task="Retail sales", use_memory=True)
        run = runner.create(req)
        await runner.execute(req, run, fake)
        self.assertEqual(observed["a"][0]["content"], "Seasonality")
        self.assertIsNone(observed["b"])
        self.assertIsNone(observed["c"])
        old = store.get("runs", run["id"])["workflow"]
        self.assertEqual(old["objective"], "Retail sales")
        self.assertEqual(old["edges"], self.graph["edges"])
        req.use_memory = False
        await runner.execute(req, runner.create(req), fake)
        self.assertIsNone(observed["a"])

    async def test_failed_branch(self):
        async def fake(agent, *rest):
            return (" " if agent.id == "a" else "result"), 0

        req = RunRequest(workflow=self.graph, task="Retail sales")
        run = runner.create(req)
        await runner.execute(req, run, fake)
        self.assertEqual(run["status"], "partial")
        self.assertEqual(
            [run["agents"][k]["status"] for k in "abc"],
            ["failed", "completed", "skipped"],
        )

    def test_short_query(self):
        store.add_memory("Retail", "Private")
        self.assertEqual(store.memories("a b"), [])

    def test_duplicate_edges(self):
        self.graph["edges"] *= 2
        with self.assertRaises(ValidationError):
            Workflow(**self.graph)

    def test_whitespace(self):
        with self.assertRaises(ValidationError):
            RunRequest(workflow=self.graph, task="     ")
