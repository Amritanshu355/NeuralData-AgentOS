import unittest, json, httpx, os
from unittest.mock import patch
from app.conversation import Conversation, converse
from fastapi import HTTPException


class ChatTests(unittest.IsolatedAsyncioTestCase):
    async def ask(self, reply, target=None):
        def service(req):
            data = json.loads(req.content)
            self.assertNotIn("tools", data)
            self.assertEqual(data["messages"][-1]["content"], "Help me")
            return httpx.Response(
                200, json={"choices": [{"message": {"content": reply}}]}
            )

        client = httpx.AsyncClient
        with patch.dict(os.environ, {"OLLAMA_MODEL": "test"}), patch(
            "app.conversation.httpx.AsyncClient",
            side_effect=lambda **kw: client(transport=httpx.MockTransport(service)),
        ):
            return await converse(
                Conversation(
                    message="Help me",
                    mode="ollama",
                    target=target,
                    workflow=dict(
                        name="Team", agents=[dict(id="a", name="A", role="expert")]
                    ),
                )
            )

    async def test_structured_proposal(self):
        a = await self.ask(
            '{"reply":"Review","edits":[{"action":"add","agent":"Writer"}]}'
        )
        self.assertEqual(a.edits[0].agent, "Writer")

    async def test_specialist_is_read_only(self):
        self.assertFalse(
            (await self.ask('{"edits":[{"action":"remove","agent":"A"}]}', "a")).edits
        )

    async def test_reject_tool(self):
        with self.assertRaises(HTTPException):
            await self.ask('{"reply":"ok","edits":[{"action":"python"}]}')

    async def test_unknown_target(self):
        with self.assertRaises(HTTPException):
            await self.ask("none", "z")

    async def test_reply(self):
        self.assertEqual((await self.ask("Hello")).reply, "Hello")
