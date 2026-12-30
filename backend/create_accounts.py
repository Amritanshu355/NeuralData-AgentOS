import getpass, hashlib, secrets, json, sys
from pathlib import Path
from dotenv import dotenv_values, set_key

path = Path(__file__).parent / ".env"
users = json.loads(dotenv_values(path).get("ND_ACCOUNTS") or "{}")
name = input("Account name: ").strip()
password = getpass.getpass("New password (at least 12 characters): ")
if not 1 <= len(name) <= 64 or not 12 <= len(password) <= 256 or name in users:
    sys.exit("Choose a valid new name and password.")
salt = secrets.token_bytes(16)
users[name] = (
    salt.hex()
    + ":"
    + hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1).hex()
)
set_key(str(path), "ND_ACCOUNTS", json.dumps(users))
print("Account created. Restart the backend.")
