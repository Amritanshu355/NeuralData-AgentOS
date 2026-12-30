import sqlite3, json, time
from pathlib import Path
from contextlib import contextmanager
from .config import DB_PATH
from contextvars import ContextVar
import math, re
from collections import Counter

tenant = ContextVar("tenant", default="")


def location():
    return DB_PATH + "." + tenant.get() if tenant.get() else DB_PATH


@contextmanager
def db(shared=False):
    Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH if shared else location(), timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init():
    with db() as c:
        c.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS catalog(body TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS workflows (id TEXT PRIMARY KEY, body TEXT NOT NULL, updated REAL);
        CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, body TEXT NOT NULL, updated REAL);
        CREATE TABLE IF NOT EXISTS memory (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, content TEXT, created REAL);
        """)


def put(table, key, body):
    assert table in {"runs", "workflows"}
    with db() as c:
        c.execute(
            f"INSERT INTO {table} VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,updated=excluded.updated",
            (key, json.dumps(body), time.time()),
        )


def get(table, key):
    assert table in {"runs", "workflows"}
    with db() as c:
        r = c.execute(f"SELECT body FROM {table} WHERE id=?", (key,)).fetchone()
        return json.loads(r[0]) if r else None


def listing(table, limit=100):
    assert table in {"runs", "workflows"}
    with db() as c:
        return [
            json.loads(r[0])
            for r in c.execute(
                f"SELECT body FROM {table} ORDER BY updated DESC LIMIT ?", (limit,)
            )
        ]


def delete(table, key):
    if table not in {"workflows", "memory", "runs"}:
        raise ValueError("Invalid table")
    with db() as c:
        return c.execute(f"DELETE FROM {table} WHERE id=?", (key,)).rowcount


def memories(query=""):
    terms = [t.lower() for t in query.split() if len(t) > 2][:16]
    with db() as c:
        rows = [
            dict(r)
            for r in c.execute("SELECT * FROM memory ORDER BY id DESC LIMIT 200")
        ]
    if not terms:
        return [] if query else rows

    def vec(s):
        return Counter(t for t in re.findall(r"\w+", s.lower()) if len(t) > 2)

    docs = [vec(r["title"] + " " + r["content"]) for r in rows]
    df = Counter(t for d in docs for t in d)

    def norm(d):
        weights = {
            t: (1 + math.log(v)) * (1 + math.log((len(rows) + 1) / (df[t] + 1)))
            for t, v in d.items()
        }
        length = math.sqrt(sum(v * v for v in weights.values())) or 1
        return {t: v / length for t, v in weights.items()}

    q = norm(vec(query))
    scores = [
        (sum(q.get(t, 0) * x for t, x in norm(d).items()), r)
        for d, r in zip(docs, rows)
    ]
    return [
        r for score, r in sorted(scores, key=lambda p: p[0], reverse=True) if score > 0
    ][:5]


def add_memory(title, content):
    with db() as c:
        return c.execute(
            "INSERT INTO memory(title,content,created) VALUES(?,?,?)",
            (title, content, time.time()),
        ).lastrowid
