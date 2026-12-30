"""Local integration check. Run after npm run build, using the backend venv."""

import json, os, subprocess, sys, time, threading, tempfile
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import httpx

root = Path(__file__).resolve().parents[1]


class Provider(BaseHTTPRequestHandler):
    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert self.path == "/v1/chat/completions"
        assert "tools" not in payload
        assert payload["model"] == "integration-test"
        system = payload["messages"][0]["content"]
        reply = (
            '{"reply":"Review","edits":[{"action":"add","agent":"QA"}]}'
            if "coordinator" in system
            else "Agent advice"
        )
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(
            json.dumps({"choices": [{"message": {"content": reply}}]}).encode()
        )


def main():
    with tempfile.TemporaryDirectory() as temp, ThreadingHTTPServer(
        ("127.0.0.1", 0), Provider
    ) as provider:
        threading.Thread(target=provider.serve_forever, daemon=True).start()
        env = dict(
            os.environ,
            NEURALDATA_DB=str(Path(temp) / "test.sqlite"),
            NEURALDATA_BACKEND_URL="http://127.0.0.1:18291",
            NEURALDATA_ACCESS_TOKEN="",
            APP_ORIGIN="http://127.0.0.1:13291",
            ND_ACCOUNTS="",
            OLLAMA_URL="http://127.0.0.1:%s/v1" % provider.server_port,
            OLLAMA_MODEL="integration-test",
            NEXT_TELEMETRY_DISABLED="1",
        )
        processes = []
        try:
            for folder, cmd in [
                (
                    root / "backend",
                    [
                        sys.executable,
                        "-m",
                        "uvicorn",
                        "app.main:app",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        "18291",
                    ],
                ),
                (
                    root,
                    [
                        "node",
                        "node_modules/next/dist/bin/next",
                        "start",
                        "--hostname",
                        "127.0.0.1",
                        "--port",
                        "13291",
                    ],
                ),
            ]:
                processes.append(subprocess.Popen(cmd, cwd=folder, env=env))
            with httpx.Client(
                base_url=env["APP_ORIGIN"] + "/api/agentos/",
                trust_env=False,
                headers={"Origin": env["APP_ORIGIN"]},
            ) as client:
                for _ in range(60):
                    assert all(
                        p.poll() is None for p in processes
                    ), "Port conflict or startup failure"
                    try:
                        if client.get("config").is_success:
                            break
                    except httpx.TransportError:
                        pass
                    time.sleep(0.25)
                else:
                    raise RuntimeError("Service unavailable")
                headers = client.get(env["APP_ORIGIN"] + "/").raise_for_status().headers
                assert headers["x-content-type-options"] == "nosniff"
                assert "frame-ancestors 'self'" in headers["content-security-policy"]
                assert headers["referrer-policy"] == "same-origin"
                assert "x-powered-by" not in headers
                body = dict(
                    mode="ollama",
                    message="Add QA",
                    workflow=dict(
                        name="Trial",
                        agents=[dict(id="qa", name="Reviewer", role="Testing")],
                    ),
                )
                result = client.post("chat", json=body).raise_for_status().json()
                assert result["edits"][0]["agent"] == "QA"
                body.update(target="qa", message="What should we test?")
                result = client.post("chat", json=body).raise_for_status().json()
                assert result == {"reply": "Agent advice", "edits": []}
                assert not client.get("workflows").raise_for_status().json()
                print(
                    "PASS - coordinator proposal and specialist reply through production proxy. No workflow written."
                )
        finally:
            for p in processes:
                p.terminate()
                p.wait(timeout=10)
            provider.shutdown()


if __name__ == "__main__":
    main()
