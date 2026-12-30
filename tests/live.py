"""Local production checks. Use after npm run build. No external provider."""

import hashlib
import json
import os
import secrets
import shutil
import statistics
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
WEB = "http://127.0.0.1:13292"
API = "http://127.0.0.1:18292"


def account_key(password):
    salt = secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1)
    return salt.hex() + ":" + key.hex()


def check_account(client, user, password):
    assert client.get("workflows").status_code == 401
    response = client.post("login", json=dict(user=user, password=password))
    assert response.raise_for_status().json() == {"ok": True}
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie
    assert response.headers["cache-control"] == "no-store"
    assert client.get("session").json()["user"] == user
    assert client.get("memory").json() == []
    assert client.get("workflows").json() == []
    assert client.get("runs").json() == []
    workflow = dict(
        id="sample", name=user, agents=[dict(id="editor", name="Editor", role="Review")]
    )
    client.put("workflows/sample", json=workflow).raise_for_status()
    client.post(
        "memory", json=dict(title=user, content="Private note")
    ).raise_for_status()
    result = client.post("runs", json=dict(workflow=workflow, mode="demo", task=user))
    key = result.raise_for_status().json()["id"]
    for _ in range(100):
        if client.get("runs/" + key).raise_for_status().json()["status"] == "completed":
            return
        time.sleep(0.1)
    raise AssertionError("Demo run did not finish")


def load(pairs):
    def read(i):
        client, user = pairs[i % 2]
        path, field = [("memory", "title"), ("workflows", "name"), ("runs", "task")][
            i % 3
        ]
        start = time.perf_counter()
        rows = client.get(path).raise_for_status().json()
        assert [r[field] for r in rows] == [user], (user, path)
        return 1000 * (time.perf_counter() - start)

    with ThreadPoolExecutor(max_workers=12) as pool:
        start = time.perf_counter()
        times = list(pool.map(read, range(240)))
        rate = len(times) / (time.perf_counter() - start)
    print(
        f"PASS 240 authenticated reads, 12 workers, {rate:.1f} req/s, "
        f"median {statistics.median(times):.1f} ms, p95 {sorted(times)[227]:.1f} ms"
    )


def browser_check(user, password):
    from playwright.sync_api import sync_playwright, expect

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which("chromium"))
        errors = []
        for width, height in [(1440, 900), (390, 844)]:
            page = browser.new_page(viewport=dict(width=width, height=height))
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.goto(WEB + "/#python-lab")
            page.get_by_placeholder("Username").fill(user)
            page.get_by_placeholder("Password").fill(password)
            page.get_by_role("button", name="Sign in").click()
            editor = page.get_by_label("Python code")
            expect(editor).to_be_visible(timeout=15000)
            editor.fill("print(6 * 7)")
            page.get_by_role("button", name="Run Python", exact=True).click()
            expect(page.get_by_label("Python output")).to_contain_text(
                "42", timeout=60000
            )
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            if width > 1000:
                page.get_by_role("button", name="Workflow", exact=True).click()
                expect(page.locator(".react-flow__node").first).to_be_visible()
            page.get_by_role("button", name="Sign out").click()
            expect(page.get_by_placeholder("Username")).to_be_visible()
            page.close()
            assert not errors, errors
            print(
                f"PASS Chromium {browser.version} {width}x{height}, login, Python, logout"
            )
        browser.close()


def main():
    users = {name: secrets.token_urlsafe(24) for name in ("alice", "bobby")}
    with tempfile.TemporaryDirectory() as data, ExitStack() as stack:
        env = dict(
            os.environ,
            NEURALDATA_DB=str(Path(data) / "local.sqlite"),
            NEURALDATA_BACKEND_URL=API,
            APP_ORIGIN=WEB,
            NEURALDATA_ACCESS_TOKEN=secrets.token_hex(32),
            ND_ACCOUNTS=json.dumps({u: account_key(p) for u, p in users.items()}),
            NEXT_TELEMETRY_DISABLED="1",
        )
        processes = []
        for cwd, command, port in [
            (
                ROOT / "backend",
                [
                    os.getenv("BACKEND_PYTHON", sys.executable),
                    "-m",
                    "uvicorn",
                    "app.main:app",
                    "--no-access-log",
                    "--host",
                    "127.0.0.1",
                ],
                "18292",
            ),
            (
                ROOT,
                [
                    "node",
                    "node_modules/next/dist/bin/next",
                    "start",
                    "--hostname",
                    "127.0.0.1",
                ],
                "13292",
            ),
        ]:
            proc = stack.enter_context(
                subprocess.Popen(command + ["--port", port], cwd=cwd, env=env)
            )
            stack.callback(proc.terminate)
            processes.append(proc)

        def client():
            return stack.enter_context(
                httpx.Client(
                    base_url=WEB + "/api/agentos/",
                    headers={"Origin": WEB},
                    timeout=15,
                    trust_env=False,
                )
            )

        anon = client()
        for _ in range(100):
            assert all(proc.poll() is None for proc in processes)
            try:
                if anon.get("session").is_success:
                    break
            except httpx.TransportError:
                pass
            time.sleep(0.2)
        else:
            raise RuntimeError("Services unavailable")
        assert anon.get(API + "/api/workflows").status_code == 401
        assert (
            anon.get(
                "session", headers={"Origin": "https://example.invalid"}
            ).status_code
            == 403
        )
        big = b" " * (5 * 1024 * 1024 + 1)
        for content in (big, iter([big[:1024], big[1024:]])):
            assert anon.post("documents", content=content).status_code == 413
        pairs = [(client(), user) for user in users]
        for c, user in pairs:
            check_account(c, user, users[user])
        load(pairs)
        for c, user in pairs:
            session = c.cookies["nd_session"]
            c.post("logout", json={}).raise_for_status()
            assert "nd_session" not in c.cookies
            anon.cookies.set("nd_session", session)
            assert anon.get("memory").status_code == 401
            anon.cookies.clear()
        print("PASS service token, origin, body limits, account separation and logout")
        if "--browser" in sys.argv:
            browser_check("alice", users["alice"])


if __name__ == "__main__":
    main()
