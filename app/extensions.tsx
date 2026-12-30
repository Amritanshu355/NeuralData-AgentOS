import { useState, useEffect } from "react";
import { Mic, Upload, Box, Plus, Search } from "lucide-react";
type Agent = {
  id: string;
  name: string;
  role: string;
  instruction: string;
  tools: string[];
  x: number;
  y: number;
};
type API = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export function Access({
  api,
  children,
}: {
  api: API;
  children: React.ReactNode;
}) {
  const [session, set] = useState<{ required: boolean; user: string } | null>(
      null,
    ),
    [error, msg] = useState(""),
    [user, U] = useState(""),
    [password, P] = useState("");
  useEffect(() => {
    api<{ required: boolean; user: string }>("session")
      .then(set)
      .catch(() => msg("Start FastAPI and reload this page."));
  }, [api]);
  if (!session)
    return <div className="panel">{error || "Opening workspace…"}</div>;
  if (session.required && !session.user)
    return (
      <form
        className="panel signin"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("login", "POST", { user, password });
            location.reload();
          } catch {
            msg("Sign-in failed");
          }
        }}
      >
        <h1>NeuralData</h1>
        <input
          placeholder="Username"
          value={user}
          onChange={(e) => U(e.target.value)}
        />
        <input
          placeholder="Password"
          type="password"
          value={password}
          onChange={(e) => P(e.target.value)}
        />
        <button className="primary">Sign in</button>
        {error}
      </form>
    );
  return (
    <>
      {session.user && (
        <div className="account">
          {session.user}
          <button
            className="secondary"
            onClick={async () => {
              await api("logout", "POST", {});
              location.reload();
            }}
          >
            Sign out
          </button>
        </div>
      )}
      {children}
    </>
  );
}
export function Dictate({
  change,
  notify,
  disabled,
}: {
  change: (s: string) => void;
  notify: (s: string) => void;
  disabled: boolean;
}) {
  const [listening, set] = useState(false);
  function voice() {
    const w = window as any;
    const Voice = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Voice)
      return notify(
        "Voice input is unavailable in this browser. Type your objective instead.",
      );
    const v = new Voice();
    v.lang = navigator.language;
    v.onresult = (e: any) => change(e.results[0][0].transcript);
    v.onend = () => set(false);
    v.onerror = () =>
      notify("Could not hear speech. Check microphone permissions.");
    try {
      v.start();
      set(true);
    } catch {
      set(false);
    }
  }
  return (
    <button
      className="secondary"
      disabled={disabled || listening}
      onClick={voice}
      title="Replace objective with speech. Your browser may use a remote speech service."
    >
      <Mic size={15} />
      {listening ? "Listening…" : "Dictate"}
    </button>
  );
}
export function Library({
  api,
  preview,
  refresh,
  notify,
}: {
  api: API;
  preview: boolean;
  refresh: () => void;
  notify: (s: string) => void;
}) {
  const [busy, B] = useState(false);
  return (
    <div className="panel upload">
      <Upload size={18} />
      <b>Import to memory</b>
      <input
        disabled={busy}
        type="file"
        accept={preview ? ".txt,.md,.csv" : ".txt,.md,.csv,.pdf,.xlsx,.docx"}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          B(true);
          try {
            if (f.size > 3000000) throw Error("File exceeds 3 MB");
            if (preview) {
              if (!/\.(csv|md|txt)$/i.test(f.name))
                throw Error("Preview accepts text and CSV");
              const content = (await f.text()).slice(0, 6000);
              await api("memory", "POST", { title: f.name, content });
              notify("Imported up to 6,000 characters locally.");
            } else {
              const data = await new Promise<string>((resolve, reject) => {
                const r = new FileReader();
                r.onload = () => resolve(String(r.result).split(",")[1]);
                r.onerror = reject;
                r.readAsDataURL(f);
              });
              const v = await api<{ chunks: number }>("documents", "POST", {
                name: f.name,
                data,
              });
              notify(
                "Indexed " +
                  v.chunks +
                  " passages. Enable memory for the relevant agents.",
              );
            }
            refresh();
          } catch (e) {
            notify(String(e));
          } finally {
            B(false);
          }
        }}
      />
      <small>
        {preview
          ? "TXT, Markdown and CSV in this preview"
          : "PDF, DOCX, XLSX, CSV, TXT or Markdown · 3 MB"}
      </small>
    </div>
  );
}
export function Market({
  api,
  preview,
  agents,
  install,
  locked,
}: {
  api: API;
  preview: boolean;
  agents: Agent[];
  install: (a: Agent) => void;
  locked: boolean;
}) {
  const [items, S] = useState<Agent[]>([]),
    [query, Q] = useState(""),
    [id, I] = useState(""),
    [error, E] = useState("");
  const built = [
    [
      "Evidence reviewer",
      "Check claims against provided sources. Flag unsupported claims.",
    ],
    [
      "Forecast analyst",
      "Identify patterns, calculate growth rates and distinguish assumptions from evidence.",
    ],
    [
      "Test engineer",
      "Write a test plan with realistic examples and edge cases.",
    ],
    [
      "Copy editor",
      "Edit for clarity and consistency while keeping facts intact.",
    ],
    [
      "Product strategist",
      "Map user problems to experiments and measurable outcomes.",
    ],
    [
      "Decision writer",
      "Write a recommendation with options, tradeoffs and next steps.",
    ],
  ].map(([name, instruction], i) => ({
    id: "builtin-" + i,
    name,
    role: name,
    instruction,
    x: 0,
    y: 0,
    tools: [],
  }));
  useEffect(() => {
    if (preview) {
      try {
        const raw = JSON.parse(localStorage.getItem("nd-market") || "[]");
        if (!Array.isArray(raw)) throw Error();
        S(
          raw.filter(
            (a) =>
              a &&
              [a.name, a.instruction, a.role].every(
                (t) => typeof t === "string",
              ),
          ),
        );
      } catch {
        E(
          "Saved templates could not be read. Built-in agents are still available.",
        );
      }
    } else
      api<Agent[]>("market")
        .then(S)
        .catch((e) => E(String(e)));
  }, [api, preview]);
  return (
    <section className="panel">
      <h2>Agent marketplace</h2>
      <p>Review templates before installing. Permissions start empty.</p>
      <div className="toolbar">
        <Search size={16} />
        <input
          placeholder="Find an agent"
          value={query}
          onChange={(e) => Q(e.target.value)}
        />
        <select value={id} onChange={(e) => I(e.target.value)}>
          <option value="">Share a canvas agent</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <button
          className="secondary"
          disabled={!id}
          onClick={async () => {
            const a = agents.find((a) => a.id === id);
            if (
              !a ||
              !confirm(
                preview
                  ? "Save this template in this browser?"
                  : "Share name, role and instructions with all accounts on this installation?",
              )
            )
              return;
            try {
              const x = { ...a, id: crypto.randomUUID(), tools: [] };
              const next = [
                preview ? x : await api<Agent>("market", "POST", x),
                ...items,
              ];
              if (preview)
                localStorage.setItem("nd-market", JSON.stringify(next));
              S(next);
              I("");
            } catch (e) {
              E(String(e));
            }
          }}
        >
          Share template
        </button>
      </div>
      {error}
      <div className="library-grid">
        {[...items, ...built]
          .filter((a) => a.name.toLowerCase().includes(query.toLowerCase()))
          .map((a) => (
            <article key={a.id} className="library-card">
              <Box />
              <h3>{a.name}</h3>
              <p>{a.instruction}</p>
              <button
                disabled={locked}
                className="secondary"
                onClick={() =>
                  install({ ...a, id: "", tools: [], x: 120, y: 180 })
                }
              >
                <Plus size={14} /> Add to workflow
              </button>
            </article>
          ))}
      </div>
    </section>
  );
}
