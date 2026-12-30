// The parent only loads static assets. No script, stdout or workspace data is sent to a server.
const sources = ["pyodide.js", "pyodide.asm.js", "runner.js"];
const assets = ["pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
let cache: ArrayBuffer[] | undefined;
export type LabResult = {
  phase: "running" | "done" | "error";
  output?: string;
};
const frameHTML = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"></head>
<body><script>
addEventListener("message",function setup(e){
 if(e.source!==parent||!e.ports[0])return;
 removeEventListener("message",setup);
 const port=e.ports[0];
 let worker,url;
 function stop(){if(worker)worker.terminate();if(url)URL.revokeObjectURL(url);worker=null;}
 function fail(){stop();port.postMessage({phase:"error",output:"Unable to load the Python worker. Check browser permissions and retry."})}
 port.onmessage=stop;
 try {
  url=URL.createObjectURL(new Blob([e.data.source],{type:"text/javascript"}));
  worker=new Worker(url);
  worker.onerror=fail;
  worker.onmessage=({data})=>{
   if(!data||!["running","done","error"].includes(data.phase))return;
   port.postMessage({phase:data.phase,output:typeof data.output==="string"?data.output.slice(0,16100):""});
   if(data.phase!=="running")stop();
  };
  worker.postMessage({files:e.data.files,code:e.data.code},Object.values(e.data.files));
 } catch {fail()}
});
<\/script></body></html>`;

export function runPython(code: string, notify: (result: LabResult) => void) {
  const abort = new AbortController();
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "Isolated Python worker";
  frame.setAttribute("sandbox", "allow-scripts");
  frame.referrerPolicy = "no-referrer";
  const channel = new MessageChannel();
  let closed = false,
    started = false;
  let timer = window.setTimeout(
    () =>
      finish({
        phase: "error",
        output: "Python took too long to load. Check the connection and retry.",
      }),
    60000,
  );
  function stop() {
    if (closed) return;
    closed = true;
    abort.abort();
    window.clearTimeout(timer);
    channel.port1.postMessage("stop");
    channel.port1.close();
    frame.remove();
  }
  function finish(result: LabResult) {
    if (closed) return;
    stop();
    notify(result);
  }
  channel.port1.onmessage = ({ data }) => {
    if (closed) return;
    if (data.phase === "running") {
      if (started) return;
      started = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () =>
          finish({
            phase: "error",
            output:
              "Stopped after 10 seconds. Check for a loop or reduce the workload.",
          }),
        10000,
      );
      notify(data);
    } else finish(data);
  };
  async function load() {
    const parts =
      cache ??
      (await Promise.all(
        [...sources, ...assets].map(async (name) => {
          const response = await fetch("/python/" + name, {
            credentials: "omit",
            signal: abort.signal,
            redirect: "error",
          });
          if (!response.ok) throw Error(name);
          return response.arrayBuffer();
        }),
      ));
    if (closed) return;
    cache = parts;
    const source = parts
      .slice(0, sources.length)
      .map((p) => new TextDecoder().decode(p))
      .join("\n;\n");
    const files = Object.fromEntries(
      assets.map((name, i) => [name, parts[sources.length + i].slice(0)]),
    );
    frame.onload = () => {
      if (!closed)
        frame.contentWindow?.postMessage({ source, code, files }, "*", [
          channel.port2,
          ...Object.values(files),
        ]);
    };
    frame.srcdoc = frameHTML;
    document.body.appendChild(frame);
  }
  void load().catch(() =>
    finish({
      phase: "error",
      output:
        "Could not load the bundled Python files. Check the site connection and retry.",
    }),
  );
  return stop;
}
