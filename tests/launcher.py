"""Test the packaged offline HTTP server without opening a browser."""
from http.client import HTTPConnection
from threading import Thread
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from launch import ThreadingHTTPServer, LocalApp

with ThreadingHTTPServer(("127.0.0.1",0),LocalApp) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        for path,expected,mime in [
            ("/",200,"text/html"),
            ("/ai/worker.js",200,"text/javascript"),
            ("/ai/ort-wasm-simd-threaded.jsep.mjs",200,"text/javascript"),
            ("/ai/ort-wasm-simd-threaded.jsep.wasm",200,"application/wasm"),
            ("/ai/smol/chunk-00",404,"text/html"),
            ("/ai/source.json",200,"application/json"),
            ("/python/pyodide.asm.wasm",200,"application/wasm"),
            ("/python/runner.js",200,"text/javascript"),
            ("/backend/.env.example",404,"text/html"),
        ]:
            conn=HTTPConnection(*server.server_address,timeout=10)
            conn.request("HEAD",path)
            result=conn.getresponse()
            assert result.status==expected and result.getheader("Content-Type").startswith(mime),path
            conn.close()
    finally:
        server.shutdown()
print("PASS - compact launcher serves model assets, JavaScript and WebAssembly and keeps backend files outside the HTTP root.")
