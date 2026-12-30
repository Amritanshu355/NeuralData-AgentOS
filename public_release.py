"""Build a clean static site ZIP or check the live page without signing in."""
import argparse
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
ORIGIN = "https://neuraldata-agentos-3-studio.rayan-9480.chatgpt.site"
ASSETS = (
    "NOTICES.txt", "ort-wasm-simd-threaded.jsep.mjs",
    "ort-wasm-simd-threaded.jsep.wasm", "transformers.min.js", "worker.js",
    "smol/config.json", "smol/generation_config.json", "smol/tokenizer.json",
    "smol/tokenizer_config.json",
)


def page():
    html = (ROOT / "preview/index.html").read_bytes()
    for expected in (b"NeuralData AgentOS 5.0", b"api.kilo.ai/api/gateway/v1/chat/completions",
                     b"kilo-auto/free", b"Command center"):
        if expected not in html:
            raise ValueError("Rebuild the browser edition first. Missing " + expected.decode())
    return html


def package(target):
    # Never copy the project directory, server secrets, stored data or weight shards.
    files = {"index.html": page(), "ai/source.json": json.dumps({"weights": "hub"}).encode()}
    for name in ASSETS:
        path = ROOT / "public" / "ai" / name
        if path.is_symlink() or not path.resolve().is_relative_to(ROOT / "public/ai"):
            raise ValueError("Unexpected asset path " + name)
        files["ai/" + name] = path.read_bytes()
    for name in ("pyodide.js", "pyodide.asm.js", "runner.js", "pyodide.asm.wasm",
                 "python_stdlib.zip", "pyodide-lock.json", "LICENSE-MPL.txt", "LICENSE-PYTHON.txt", "NOTICE.txt"):
        asset = ROOT / "public/python" / name
        if asset.is_symlink() or not asset.resolve().is_relative_to(ROOT / "public/python"):
            raise ValueError("Unexpected Python asset")
        files["python/" + name] = asset.read_bytes()
    if target.suffix.lower() != ".zip":
        raise ValueError("Use a .zip destination.")
    with ZipFile(target, "x", ZIP_DEFLATED) as bundle:
        for name, data in files.items():
            bundle.writestr(name, data)
    with ZipFile(target) as bundle:
        if bundle.testzip() or set(bundle.namelist()) != set(files):
            raise ValueError("Archive verification failed.")
    print(f"Created {target} with {len(files)} public files. Publish its contents at the root of an HTTPS site.")


class NoRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def check(url):
    origin = urllib.parse.urlsplit(url)
    if (origin.scheme != "https" or not origin.hostname or origin.username is not None
            or origin.password is not None or origin.query or origin.fragment or origin.path not in ("", "/")):
        raise ValueError("Provide an HTTPS site root without credentials, query parameters or fragments.")
    client = urllib.request.build_opener(NoRedirects)
    # No cookie jar, auth handler, API key, or chat data.
    with client.open(url.rstrip("/") + "/", timeout=30) as response:
        if response.status != 200 or response.headers.get_content_type() != "text/html":
            raise ValueError("Expected a publicly readable HTML document.")
        html = response.read(4_000_000)
    if b"<title>NeuralData AgentOS 5.0</title>" not in html:
        raise ValueError("Unexpected page. Check the hosting audience.")
    for tag in (b"script", b"style"):
        # A host can append its own script after the app.
        pattern = b"<" + tag + b"[^>]*>(.*?)</" + tag + b">"
        expected = re.findall(pattern, page(), re.S)
        if not expected or not all(item in re.findall(pattern, html, re.S) for item in expected):
            raise ValueError("The live browser build differs from the local release.")
    print("PASS - anonymous HTTPS 200, no redirect, matching AgentOS JavaScript and CSS.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument("--check", nargs="?", const=ORIGIN, metavar="HTTPS_ORIGIN")
    actions.add_argument("--output", type=Path, default=Path("AgentOS-public-site.zip"))
    args = parser.parse_args()
    try:
        if args.check is None:
            package(args.output)
        else:
            check(args.check)
    except urllib.error.HTTPError as error:
        parser.exit(1, f"HTTP {error.code}. Redirects and sign-in pages fail this check.\n")
    except (ValueError, OSError) as error:
        parser.exit(1, str(error) + "\n")
