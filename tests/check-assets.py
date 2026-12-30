"""Check the portable model payload without network access."""
from pathlib import Path
import hashlib

root = Path(__file__).resolve().parents[1]
ai = root / "public/ai"
import json
assert json.loads((ai / "source.json").read_text())["weights"] == "hub"
assert (ai / "ort-wasm-simd-threaded.jsep.wasm").read_bytes()[:4] == b"\x00asm"
for name in ["worker.js","transformers.min.js","ort-wasm-simd-threaded.jsep.mjs","NOTICES.txt","smol/tokenizer.json","smol/config.json","smol/tokenizer_config.json","smol/generation_config.json"]:
    assert (ai / name).stat().st_size > 0
assert "NeuralData AgentOS 5.0" in (root / "preview/index.html").read_text("utf8")
print("PASS - SmolLM2 is configured for first-use download. WASM header and supporting assets present.")
import zipfile
lab = root / "public/python"
assert (lab / "pyodide.asm.wasm").read_bytes()[:4] == b"\x00asm"
with zipfile.ZipFile(lab/"python_stdlib.zip") as library:
    assert library.testzip() is None
for asset in ["runner.js","pyodide.js","pyodide.asm.js","pyodide-lock.json","NOTICE.txt","LICENSE-MPL.txt","LICENSE-PYTHON.txt"]:
    assert (lab / asset).stat().st_size > 100
print("PASS - bundled Python runtime, standard library and notices present.")
