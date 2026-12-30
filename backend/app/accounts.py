import os, json, secrets, time, hashlib
from fastapi import HTTPException
from pydantic import BaseModel, Field

sessions = {}


class Credentials(BaseModel):
    user: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


def identity(token):
    user, until = sessions.get(token, ("", 0))
    if time.time() > until:
        sessions.pop(token, None)
        return ""
    return user


def login(c):
    users = json.loads(os.getenv("ND_ACCOUNTS", "{}"))
    salt, expected = users.get(c.user, "00:" + "0" * 64).split(":")
    digest = hashlib.scrypt(
        c.password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1
    ).hex()
    if not secrets.compare_digest(digest, expected):
        raise HTTPException(401, "Invalid login")
    token = secrets.token_hex(32)
    sessions[token] = (c.user, time.time() + 28800)
    return {"token": token}
