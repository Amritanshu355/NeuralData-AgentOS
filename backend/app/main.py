import asyncio, secrets, os, re
from . import features, accounts, conversation
import hashlib
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from . import config, store, runner
from .schemas import Workflow, RunRequest, MemoryItem


@asynccontextmanager
async def lifespan(app):
    store.init()
    for r in store.listing("runs", 10000):
        if r["status"] in {"running", "queued"}:
            r["status"] = "interrupted"
            for a in r["agents"].values():
                if a["status"] in {"queued", "running"}:
                    a["status"] = "interrupted"
            runner.event(r, "Server restarted; run interrupted")
    yield
    tasks = list(runner.ACTIVE.values())
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


app = FastAPI(title="NeuralData AgentOS", version="5.0.0", lifespan=lifespan)
app.include_router(features.router)
app.post("/api/chat")(conversation.converse)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[config.FRONTEND_ORIGIN],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        if config.ACCESS_TOKEN:
            if not secrets.compare_digest(
                request.headers.get("authorization", ""),
                "Bearer " + config.ACCESS_TOKEN,
            ):
                return JSONResponse({"detail": "Unauthorized"}, 401)
        elif request.client and request.client.host not in {
            "127.0.0.1",
            "::1",
            "localhost",
            "testclient",
        }:
            return JSONResponse(
                {"detail": "Local access only; configure server token"}, 403
            )
        if os.getenv("ND_ACCOUNTS") and request.url.path not in (
            "/api/login",
            "/api/session",
            "/api/logout",
        ):
            user = accounts.identity(request.headers.get("x-session", ""))
            if not user:
                return JSONResponse({"detail": "Login required"}, 401)
            store.tenant.set(hashlib.sha256(user.encode()).hexdigest())
            store.init()
        origin = request.headers.get("origin")
        if origin and origin != config.FRONTEND_ORIGIN:
            return JSONResponse({"detail": "Origin denied"}, 403)
    return await call_next(request)


@app.get("/health")
def health():
    return {"status": "healthy", "configured": bool(config.NVIDIA_API_KEY)}


@app.get("/api/config")
def cfg():
    return {
        "web": bool(os.getenv("BRAVE_SEARCH_KEY")),
        "python": False, "python_runtime": "browser",
        "providers": [
            m for m in ("nim", "openai", "ollama") if features.provider(m)[2]
        ],
        "provider": "NVIDIA NIM",
        "model": config.NVIDIA_MODEL,
        "configured": bool(config.NVIDIA_API_KEY),
        "concurrency": runner.MAX_CONCURRENCY,
    }


@app.get("/api/workflows")
def workflows():
    return store.listing("workflows")


@app.put("/api/workflows/{key}")
def save(key: str, workflow: Workflow):
    if key != workflow.id:
        raise HTTPException(400, "ID mismatch")
    store.put("workflows", key, workflow.model_dump())
    return workflow


@app.delete("/api/workflows/{key}")
def remove(key: str):
    if not store.delete("workflows", key):
        raise HTTPException(404, "Not found")
    return {"deleted": True}


@app.get("/api/runs")
def runs():
    return store.listing("runs", 50)


@app.get("/api/runs/{key}")
def get_run(key: str):
    r = store.get("runs", key)
    if not r:
        raise HTTPException(404, "Run not found")
    return r


@app.delete("/api/runs/{key}")
def delete_run(key: str):
    record = store.get("runs", key)
    if not record:
        raise HTTPException(404, "Unknown run")
    if record["status"] in ("queued", "running") or key in runner.ACTIVE:
        raise HTTPException(409, "Stop the run before deleting it")
    if not store.delete("runs", key):
        raise HTTPException(404, "Unknown run")
    return {"deleted": True}


@app.post("/api/runs", status_code=202)
async def run(request: RunRequest):
    if request.mode == "nim" and not config.NVIDIA_API_KEY:
        raise HTTPException(503, "Configure NVIDIA_API_KEY on server")
    if request.mode != "demo" and not features.provider(request.mode)[2]:
        raise HTTPException(503, "Provider unavailable")
    if request.web and not os.getenv("BRAVE_SEARCH_KEY"):
        raise HTTPException(503, "Configure web search first")
    if len(runner.ACTIVE) >= 2:
        raise HTTPException(429, "Two active runs allowed")
    r = runner.create(request)
    task = asyncio.create_task(runner.execute(request, r))
    runner.ACTIVE[r["id"]] = task
    task.add_done_callback(lambda _: runner.ACTIVE.pop(r["id"], None))
    return r


@app.post("/api/runs/{key}/cancel")
async def cancel(key: str):
    if not store.get("runs", key):
        raise HTTPException(404, "Unknown run")
    t = runner.ACTIVE.get(key)
    if not t:
        raise HTTPException(409, "Run is not active")
    t.cancel()
    await asyncio.gather(t, return_exceptions=True)
    r = store.get("runs", key)
    if r["status"] == "queued":
        r["status"] = "cancelled"
        for a in r["agents"].values():
            a["status"] = "cancelled"
        runner.event(r, "Run cancelled before start")
    return r


@app.get("/api/memory")
def memory(q: str = ""):
    return store.memories(q)


@app.post("/api/memory", status_code=201)
def add(item: MemoryItem):
    return {"id": store.add_memory(item.title, item.content)}


@app.delete("/api/memory/{key}")
def delete_memory(key: int):
    if not store.delete("memory", key):
        raise HTTPException(404, "Not found")
    return {"deleted": True}


@app.get("/api/session")
def session(request: Request):
    return {
        "required": bool(os.getenv("ND_ACCOUNTS")),
        "user": accounts.identity(request.headers.get("x-session", "")),
    }


@app.post("/api/login")
def login(c: accounts.Credentials):
    return accounts.login(c)


@app.post("/api/logout")
def logout(request: Request):
    accounts.sessions.pop(request.headers.get("x-session", ""), None)
    return {"ok": True}
