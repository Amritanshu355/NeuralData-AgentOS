// Appended to the pinned Pyodide sources in a disposable blob worker.
// Only the three packaged runtime files are readable. CSP blocks remote requests.
self.onmessage = async ({ data: { files, code } }) => {
  self.onmessage = null;
  const send = self.postMessage.bind(self);
  const base = "https://python.invalid/";
  self.fetch = async (url) => {
    const key = String(url);
    if (!key.startsWith(base)) throw Error("Network access is disabled");
    const name = key.slice(base.length);
    if (!Object.hasOwn(files, name)) throw Error("Package unavailable");
    return new Response(files[name], {
      headers: {
        "Content-Type": name.endsWith(".wasm")
          ? "application/wasm"
          : name.endsWith(".json")
            ? "application/json"
            : "application/zip",
      },
    });
  };
  try {
    const py = await self.loadPyodide({
      indexURL: base,
      jsglobals: Object.create(null),
      stdin: () => null,
      stdout: () => {},
      stderr: () => {},
    });
    send({ phase: "running" });
    py.globals.set("_source", code);
    // Compile with a useful filename and cap text before crossing the worker boundary.
    const result = await py.runPythonAsync(`
import contextlib, io, json, sys, traceback, linecache
class _Console(io.TextIOBase):
    def __init__(self):
        self.text = ""
        self.clipped = False
    def write(self, value):
        if len(value) > 16000 - len(self.text):
            self.clipped = True
        self.text += value[:16000 - len(self.text)]
        return len(value)
def _execute(source):
    out = _Console()
    success = True
    linecache.cache["main.py"] = (len(source), None, source.splitlines(True), "main.py")
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        try:
            exec(compile(source, "main.py", "exec"), {"__name__": "__main__", "__file__": "main.py"})
        except SystemExit as exc:
            success = exc.code in (None, 0)
            if not success:
                print("SystemExit:", exc.code)
        except BaseException as exc:
            success = False
            traceback.print_exception(type(exc), exc, exc.__traceback__.tb_next, limit=-8)
    return json.dumps({"phase": "done" if success else "error", "output": out.text + ("\\n[Output clipped at 16,000 characters]" if out.clipped else "")})
_execute(_source)
`);
    send(JSON.parse(result));
  } catch (e) {
    send({
      phase: "error",
      output: "Python could not start or finish. " + String(e).slice(0, 350),
    });
  }
};
