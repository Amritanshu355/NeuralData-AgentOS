import { useEffect, useRef, useState } from "react";
import {
  Copy,
  Download,
  Play,
  Square,
  Terminal,
  FileCode2,
  Check,
} from "lucide-react";
import { runPython } from "./lab-engine";
const examples = {
  "Sales analysis": `from statistics import mean

sales = [120, 95, 83]
change = (sales[-1] / sales[0] - 1) * 100

print("Monthly sales:", sales)
print(f"Average: {mean(sales):.1f} units")
print(f"Change: {change:+.2f}%")`,
  "Word frequency": `from collections import Counter

words = "research test plan test build research test"
for word, count in Counter(words.split()).most_common():
    print(f"{word:10} {'#' * count}  {count}")`,
  "Read CSV": `import csv
from io import StringIO

data = """product,price,units
Notebook,80,5
Pen,15,20
Pencil,5,12"""
rows = csv.DictReader(StringIO(data))
total = sum(int(r["price"]) * int(r["units"]) for r in rows)
print(f"Revenue: ₹{total:,}")`,
  "Blank script": "",
};
type Phase =
  "Ready" | "Loading" | "Running" | "Completed" | "Stopped" | "Error";
export function Lab({
  snippet,
  ask,
}: {
  snippet: { code: string } | null;
  ask: () => void;
}) {
  const [code, setCode] = useState(examples["Sales analysis"]);
  const [phase, setPhase] = useState<Phase>("Ready");
  const [output, setOutput] = useState("");
  const [elapsed, setElapsed] = useState("");
  const [copy, setCopy] = useState("");
  const [needsReview, review] = useState(false);
  useEffect(() => {
    if (!snippet) return;
    if (cancel.current) {
      if (!window.confirm("Stop this run to review the new code?")) return;
      stop();
    }
    if (
      code !== snippet.code &&
      code.trim() &&
      !Object.values(examples).includes(code) &&
      !window.confirm("Replace your current Python draft with this code?")
    )
      return;
    edit(snippet.code);
    review(true);
  }, [snippet]);
  const picker = useRef<HTMLInputElement>(null);
  const lines = useRef<HTMLPreElement>(null);
  const cancel = useRef<null | (() => void)>(null);
  const busy = phase === "Loading" || phase === "Running";
  useEffect(() => () => cancel.current?.(), []);
  function edit(text: string) {
    setCode(text);
    setPhase("Ready");
    setOutput("");
    setElapsed("");
    setCopy("");
  }
  function stop() {
    cancel.current?.();
    cancel.current = null;
    setPhase("Stopped");
    setOutput("Run stopped. Your code is still in the editor.");
  }
  function run() {
    if (cancel.current || !code.trim()) return;
    review(false);
    setPhase("Loading");
    setOutput("");
    setElapsed("");
    setCopy("");
    let start = performance.now();
    cancel.current = runPython(code, ({ phase, output }) => {
      if (phase === "running") {
        start = performance.now();
        setPhase("Running");
        return;
      }
      cancel.current = null;
      setElapsed(((performance.now() - start) / 1000).toFixed(2) + " s");
      setPhase(phase === "done" ? "Completed" : "Error");
      setOutput(
        output || "Finished without output. Use print() to display a value.",
      );
    });
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([code], { type: "text/plain;charset=utf-8" }),
    );
    link.download = "main.py";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
  }
  return (
    <section className="lab">
      <div className="labIntro">
        <div>
          <h2>Run Python in your browser</h2>
          <p>
            Choose an example or write a script. Each run starts with a clean
            Python 3.12 session.
          </p>
        </div>
        <div className="toolbar">
          <span className="labBadge">Local runtime</span>
          <button className="secondary" onClick={ask}>
            Ask AI for a script
          </button>
        </div>
      </div>
      {needsReview && (
        <p className="notice">
          Draft loaded. Check the code before pressing Run Python.
        </p>
      )}
      <div className="labGrid">
        <article>
          <div className="labBar">
            <strong>
              <FileCode2 size={17} /> main.py
            </strong>
            <select
              aria-label="Load example"
              value=""
              disabled={busy}
              onChange={(e) => {
                const name = e.target.value as keyof typeof examples;
                if (
                  !Object.values(examples).includes(code) &&
                  !window.confirm("Replace your script with this example?")
                )
                  return;
                review(false);
                edit(examples[name]);
              }}
            >
              <option value="" disabled>
                Load example
              </option>
              {Object.keys(examples).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="labEditor">
            <pre aria-hidden="true" ref={lines}>
              {code
                .split("\n")
                .map((_, i) => i + 1)
                .join("\n")}
            </pre>
            <textarea
              aria-label="Python code"
              wrap="off"
              spellCheck={false}
              readOnly={busy}
              maxLength={16000}
              onScroll={(e) => {
                if (lines.current)
                  lines.current.scrollTop = e.currentTarget.scrollTop;
              }}
              value={code}
              onChange={(e) => edit(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  run();
                }
              }}
            />
          </div>
          <div className="labBar">
            <input
              hidden
              type="file"
              ref={picker}
              accept=".py,.txt"
              aria-label="Open local Python file"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  if (file.size > 64000 || !/\.(py|txt)$/i.test(file.name))
                    throw Error(
                      "Choose a .py or .txt file up to 16,000 characters.",
                    );
                  const text = await file.text();
                  if (text.length > 16000 || text.includes("\0"))
                    throw Error("Use a UTF-8 script up to 16,000 characters.");
                  if (cancel.current) return;
                  if (
                    !Object.values(examples).includes(code) &&
                    !window.confirm(
                      "Replace your script with the selected file?",
                    )
                  )
                    return;
                  edit(text);
                  review(true);
                } catch (error) {
                  setPhase("Error");
                  setOutput(String(error));
                }
              }}
            />
            <button
              className="secondary"
              disabled={busy}
              onClick={() => picker.current?.click()}
            >
              Open .py
            </button>
            <button
              className="secondary"
              onClick={download}
              disabled={!code.trim()}
            >
              <Download size={15} />
              Save .py
            </button>
            {busy ? (
              <button className="danger" onClick={stop}>
                <Square size={14} />
                Stop
              </button>
            ) : (
              <button className="primary" disabled={!code.trim()} onClick={run}>
                <Play size={15} />
                Run Python
              </button>
            )}
          </div>
        </article>
        <article>
          <div className="labBar">
            <strong>
              <Terminal size={17} />
              Output
            </strong>
            <button
              className="secondary"
              disabled={!output}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(output);
                  setCopy("Copied");
                } catch {
                  setCopy("Select text to copy");
                }
              }}
            >
              {copy === "Copied" ? <Check size={15} /> : <Copy size={15} />}
              {copy || "Copy"}
            </button>
          </div>
          <pre
            className={"labOut " + phase}
            tabIndex={0}
            aria-label="Python output"
          >
            {output ||
              (busy
                ? phase === "Loading"
                  ? "Preparing Python…"
                  : "Executing main.py…"
                : "Run a script to see its output here.")}
          </pre>
          <div className="labBar" role="status">
            <span className={"labState " + phase}>{phase}</span>
            <span>{elapsed || "10 s execution limit"}</span>
          </div>
        </article>
      </div>
      <p className="labNote">
        Ctrl / ⌘ + Enter to run · Standard library only · No package installs or
        network access. Review code before running it. The runtime loads on
        first use.
      </p>
    </section>
  );
}
