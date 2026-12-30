"use client";
import { useSyncExternalStore, useEffect, useRef, useState } from "react";
import {
  Cloud,
  Cpu,
  Zap,
  Layers3,
  BrainCircuit,
  Search,
  ChartNoAxesCombined,
  ShieldCheck,
  FileText,
  Bot,
  SendHorizontal,
  Undo2,
  Redo2,
  Network,
  Split,
  Users,
  Plus,
  MessagesSquare,
  AtSign,
  SquarePen,
  ArrowUpRight,
  Play,
  Square,
  ChevronRight,
  Download,
  Menu,
  X,
  Activity,
  Check,
  Terminal,
  SlidersHorizontal,
} from "lucide-react";
import {
  exportTeam,
  importTeam,
  change,
  examples,
  layout,
  levels,
  parse,
  resolve,
  ripple,
  template,
  type Team,
  type Specialist,
  type Op,
} from "./commands";
import { localAnswer } from "./dialogue";
import { download } from "./planner";
import {
  listen,
  readStatus,
  stopGeneration,
  askDevice,
  localModels,
  onDevice,
  isCloud,
  cloudNotice,
  cloudLabels,
  publicInput,
} from "./device";
import { pythonBlocks } from "./blocks";
import { Orb } from "./orb";
import { Dictate } from "./extensions";
import type { Run } from "./page";
type Line = {
  model?: string;
  by: string;
  text: string;
  target?: string;
  scope: string;
};
type Proposal = { w: Team; notes: string[]; base: string };
type Props = {
  openPython: (s: string) => void;
  requestScript: number;
  parallel: boolean;
  setParallel: (value: boolean) => void;
  team: Team;
  api: <T>(p: string, m?: string, b?: unknown) => Promise<T>;
  active: boolean;
  run: Run | null;
  history: Run[];
  mode: string;
  setMode: (s: string) => void;
  providers: string[];
  apply: (w: Team) => void;
  go: (s: string) => void;
  edit: (a?: Specialist) => void;
  menu: () => void;
  onRun: (w: Team) => Promise<Run>;
  cancel: () => Promise<void>;
  saveTeam: (w: Team) => Promise<void>;
  exportRun: () => void;
  shown: boolean;
  web: boolean;
  memory: boolean;
  review: boolean;
};
const glyphs = [
  BrainCircuit,
  Search,
  ChartNoAxesCombined,
  ShieldCheck,
  FileText,
  Bot,
];
const modeLabel: Record<string, string> = {
  ...localModels,
  demo: "Simulation",
  nim: "NVIDIA NIM",
  openai: "OpenAI",
  ollama: "Ollama",
};
function snapshot(w: Team) {
  return JSON.stringify([
    w.id,
    w.name,
    w.objective,
    w.agents.map((a) => [a.id, a.name, a.instruction, a.role, a.tools]),
    w.edges,
  ]);
}
function Avatar({ index }: { index: number }) {
  const Icon = glyphs[index] || Bot;
  return (
    <span className={"av av" + index}>
      <Icon size={18} />
    </span>
  );
}
export default function Center(p: Props) {
  const { team, api, active, run, mode, shown } = p;
  const [lines, L] = useState<Line[]>([]),
    [draft, D] = useState(""),
    [pending, P] = useState<Proposal | null>(null),
    [busy, B] = useState(false),
    [roster, T] = useState(false),
    [help, H] = useState(false),
    [chosen, A] = useState<string | null>(null),
    [confirmRun, F] = useState(""),
    [route, U] = useState<string | null>(null);
  const [undo, Z] = useState<Team[]>([]),
    [redo, Y] = useState<Team[]>([]);
  const picker = useRef<HTMLInputElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    log = useRef<HTMLDivElement>(null),
    tracked = useRef(""),
    last = useRef("");
  useEffect(() => {
    if (
      p.requestScript &&
      (!draft.trim() ||
        window.confirm("Replace your current draft with a Python prompt?"))
    )
      fill(
        "Write a short Python 3.12 script using only the standard library. Return one fenced python code block with print output. Task: calculate the percentage change from 120 to 83 units.",
      );
  }, [p.requestScript]);
  const who = team.agents.find((a) => a.id === chosen);
  const scope = JSON.stringify([mode, team.id]);
  const device = onDevice(mode),
    cloud = isCloud(mode);
  const [permission, setPermission] = useState<
    null | ((allowed: boolean) => void)
  >(null);
  const approved = useRef("");
  const chats = useRef<{ scope: string; role: string; content: string }[]>([]);
  const [retry, setRetry] = useState("");
  function decide(allow: boolean) {
    if (allow) approved.current = scope;
    permission?.(allow);
    setPermission(null);
  }
  useEffect(() => {
    if (!shown && permission) {
      permission(false);
      setPermission(null);
    }
  }, [shown, permission]);
  useEffect(() => {
    F("");
    setRetry("");
  }, [scope]);
  const engine = useSyncExternalStore(listen, readStatus, readStatus);
  const live = engine.running && (busy || active);
  const demo = mode === "demo",
    key = snapshot(team),
    locked = active || busy;
  function post(
    text: string,
    by = "NeuralData",
    target?: string,
    model?: string,
  ) {
    L((old) => [...old, { by, text, target, scope, model }].slice(-120));
  }
  useEffect(() => {
    if (shown && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [
    lines,
    shown,
    pending,
    busy,
    confirmRun,
    run?.events.length,
    engine.text,
    engine.running,
    permission,
  ]);
  useEffect(() => {
    if (
      run?.id !== tracked.current ||
      active ||
      !run ||
      last.current === run.id
    )
      return;
    last.current = run.id;
    const finals = Object.entries(run.agents).filter(
      ([id]) => !run.workflow?.edges.some((e) => e.source === id),
    );
    post(
      "Run " +
        run.status +
        " · " +
        Object.values(run.agents).filter((x) => x.status === "completed")
          .length +
        " of " +
        Object.keys(run.agents).length +
        " agents completed.",
    );
    if (
      run.status === "failed" ||
      run.status === "partial" ||
      run.status === "interrupted"
    )
      post(run.events.at(-1)?.message || "Generation failed.");
    for (const [, a] of finals)
      if (a.output && a.status !== "failed") post(a.output, a.name);
  }, [run, active]);
  async function loadTeam(file: File) {
    try {
      if (file.size > 500000) throw Error("Select a team JSON under 500 KB.");
      const w = importTeam(await file.text());
      propose(w, [
        "Replace the canvas with " +
          w.name +
          " · no tools or objective. Review each role and instruction before applying.",
        ...w.agents.map((a) => a.name + " (" + a.role + ") · " + a.instruction),
      ]);
    } catch {
      post(
        "Cannot import this team. Use a valid NeuralData team JSON under 500 KB with unique IDs, names and no cycles.",
      );
    }
  }
  function fill(s: string) {
    D(s);
    T(false);
    H(false);
    input.current?.focus();
  }
  function propose(w: Team, notes: string[]) {
    P({ w, notes, base: key });
    F("");
  }
  function apply() {
    if (!pending || locked) return;
    if (pending.base !== key) {
      post("The canvas changed. Please propose the edit again.");
      P(null);
      return;
    }
    Z((old) => [...old, team].slice(-20));
    Y([]);
    p.apply(pending.w);
    P(null);
    post(
      "Updated " +
        pending.w.name +
        ". Type undo to restore the last team, or save workflow to keep this version.",
    );
  }
  function shift(back: boolean) {
    const next = (back ? undo : redo).at(-1);
    if (!next) return post("No more changes to " + (back ? "undo." : "redo."));
    if (back) {
      Z(undo.slice(0, -1));
      Y([...redo, team]);
    } else {
      Y(redo.slice(0, -1));
      Z([...undo, team]);
    }
    p.apply(next);
    P(null);
    post("Restored " + next.name + " · " + next.agents.length + " agents.");
  }
  function test(id: string) {
    const a = team.agents.find((n) => n.id === id)!;
    const blocked = ripple(team, id);
    post(
      a.name +
        " offline\n" +
        (blocked.length
          ? "Blocked downstream · " + blocked.map((x) => x.name).join(", ")
          : "No downstream agents would be blocked.") +
        "\nCan still run · " +
        (team.agents
          .filter((n) => n.id !== id && !blocked.includes(n))
          .map((n) => n.name)
          .join(", ") || "none") +
        "\nThis is a dependency check. Your workflow is unchanged.",
    );
    U(id);
  }
  async function launch(goal: string) {
    B(true);
    F("");
    try {
      const r = await p.onRun({ ...team, objective: goal });
      tracked.current = r.id;
      post(
        (demo ? "Simulating" : "Running") +
          " “" +
          goal +
          "” with " +
          team.agents.length +
          " agents.",
      );
    } catch (e) {
      post(String(e));
    } finally {
      B(false);
    }
  }
  async function send(raw: string) {
    const s = raw.trim();
    if (!s || busy) return;
    D("");
    H(false);
    F("");
    U(null);
    setRetry("");
    if (cloud) {
      try {
        publicInput(s);
      } catch (error) {
        post(
          error instanceof Error
            ? error.message
            : "Check your prompt for credentials.",
        );
        return;
      }
    }
    post(s, "You");
    const cmd = s
        .replace(/^\//, "")
        .replace(/[.!?]+$/, "")
        .trim(),
      q = cmd.toLowerCase();
    try {
      if (/^(open )?python lab$/.test(q)) return p.go("Python lab");
      if (/^(help|commands)$/.test(q)) {
        H(true);
        return;
      }
      if (
        /^(team|list agents|show team|who is on my team|list my agents)$/.test(
          q,
        )
      )
        return post(
          team.agents
            .map((a) => a.name + " · " + a.role + " [" + a.id + "]")
            .join("\n") || "No agents. Type add Researcher.",
        );
      if (/^(status|progress|how is it going)$/.test(q))
        return post(
          run
            ? run.status +
                " · " +
                Object.values(run.agents)
                  .map((a) => a.name + " — " + a.status)
                  .join("\n")
            : "No run selected. Type run workflow.",
        );
      if (/^(stop|cancel run|stop workflow|cancel workflow)$/.test(q)) {
        if (!active) return post("No active run.");
        await p.cancel();
        return;
      }
      if (/^(results|show results|last report|export report)$/.test(q)) {
        if (!run)
          return post(
            "No selected run. Open Executions or run your workflow first.",
          );
        if (q === "export report") {
          p.exportRun();
          return post("Requested a Markdown download.");
        }
        return post(
          Object.values(run.agents)
            .map((a) => a.name + "\n" + (a.output || a.status))
            .join("\n\n"),
        );
      }
      if (active)
        return post(
          "A run is active. Check status or cancel run before making changes.",
        );
      if (q === "discard" || q === "cancel") {
        P(null);
        return post("Cleared the proposal.");
      }
      if (q === "apply") return apply();
      if (q === "undo" || q === "redo") return shift(q === "undo");
      if (q === "export team") {
        download("NeuralData-team.json", exportTeam(team));
        return post(
          "Team JSON prepared. It includes names, roles, instructions and routes. Check instructions for sensitive details before sharing. Tools, objective, memory and results are excluded.",
        );
      }
      if (q === "import team") {
        picker.current?.click();
        return post("Choose a NeuralData team JSON to review.");
      }
      const fork = cmd.match(/^fork(?: team)? as (.+)$/i);
      if (fork) {
        const name = fork[1].trim();
        if (!name || name.length > 120)
          throw Error("Choose a name up to 120 characters.");
        return propose(
          { ...structuredClone(team), id: "wf-" + crypto.randomUUID(), name },
          [
            "Fork this workflow as " +
              name +
              ". The copy keeps the objective and agent settings. Use Save workflow to store it separately.",
          ],
        );
      }
      if (q === "workflow" || q === "open workflow") return p.go("Workflow");
      if (q === "goal" || q === "show goal")
        return post(team.objective || "No objective selected.");
      if (/^save( workflow| team)?$/.test(q)) {
        if (pending)
          return post("Apply or discard the proposal before saving.");
        await p.saveTeam(team);
        return post("Saved “" + team.name + "” with its objective.");
      }
      if (
        /^(run|run workflow|run team|start workflow|execute workflow|run: .+)$/.test(
          q,
        )
      ) {
        if (pending)
          return post("Apply or discard the proposal before starting.");
        const goal = /^run: /i.test(s)
          ? s.slice(5).trim()
          : team.objective || "";
        if (goal.length < 3) return post("Enter a goal using Set goal: …");
        if (!demo && !device) {
          F(goal);
          return;
        }
        return await launch(goal);
      }
      const alias = team.agents
        .flatMap((a) => [a.id, a.name].map((k) => ({ k, a })))
        .sort((a, b) => b.k.length - a.k.length)
        .find(
          ({ k }) =>
            s.toLowerCase().startsWith("@" + k.toLowerCase() + " ") ||
            s.toLowerCase().startsWith("@" + k.toLowerCase() + ":"),
        );
      if (s.startsWith("@") && !alias)
        throw Error(
          "Use @ followed by an agent’s name and a question. Click a teammate to address them.",
        );
      const target = alias ? resolve(team, alias.k) : undefined;
      const message = alias ? s.slice(alias.k.length + 2).trim() : s;
      if (!message) throw Error("Add a question after the name.");
      if (!target) {
        const op = parse(s);
        if (op?.action === "whatif") return test(resolve(team, op.agent!).id);
        if (op) {
          const out = change(team, [op]);
          return propose(out.w, out.notes);
        }
        const plan = s.match(
          /^(debate|build (?:a )?team(?: for)?|create a team for|plan)[: ]+(.+)/is,
        );
        if (plan || demo) {
          const goal = plan ? plan[2].trim() : s;
          if (goal.length < 3) throw Error("Give me a longer objective.");
          if (
            !plan &&
            /^(how|why|what|which|can|who|where|when|do)\b/i.test(goal)
          )
            return post(
              "Local demo supports team edits, failure checks, workflow runs and @mentions. Type help for examples. Connect a provider in the full app for general questions.",
            );
          const debate = plan?.[1].toLowerCase() === "debate";
          B(true);
          const w =
            device || cloud || demo || debate
              ? template(goal, debate)
              : layout(await api<Team>("plan", "POST", { task: goal, mode }));
          return propose(w, [
            "Replace the canvas with a new " +
              (debate
                ? "decision room"
                : demo || device || cloud
                  ? "template team"
                  : "AI-planned team"),
            "Objective · " + goal,
            ...w.agents.map((a) => a.name + " · " + a.instruction),
          ]);
        }
      }
      if (demo && target)
        return post(
          "Local exercise\n" + localAnswer(target.name, message),
          target.name,
          target.id,
        );
      B(true);
      const prior = lines
        .filter(
          (l) =>
            l.scope === scope &&
            (l.by === "You" ||
              l.by === "NeuralData" ||
              l.target === target?.id),
        )
        .slice(-6)
        .map((l) => ({
          role: l.by === "You" ? "user" : "assistant",
          content: l.text.slice(0, 4000),
        }));
      if (cloud) {
        const whoScope = scope + "|" + (target?.id || "assistant");
        publicInput(
          message +
            " " +
            (target?.name || "") +
            " " +
            (target?.instruction || ""),
        );
        if (approved.current !== scope) {
          const ok = await new Promise<boolean>((resolve) =>
            setPermission(() => resolve),
          );
          if (!ok) {
            D(s);
            return post(
              "Message kept here. Choose a local model for private chat.",
            );
          }
        }
        try {
          const previous = chats.current
            .filter((t) => t.scope === whoScope)
            .slice(-6)
            .map(({ role, content }) => ({ role, content }));
          const answer = await askDevice(mode, message, previous, target);
          chats.current = [
            ...chats.current,
            { scope: whoScope, role: "user", content: message },
            { scope: whoScope, role: "assistant", content: answer.text },
          ].slice(-40);
          return post(answer.text, target?.name, target?.id, answer.model);
        } catch (error) {
          setRetry(s);
          throw error;
        }
      }
      if (device) {
        const reply = await askDevice(mode, message, prior, target);
        return post(reply.text, target?.name, target?.id);
      }
      const result = await api<{ reply: string; edits: Op[] }>("chat", "POST", {
        message,
        mode,
        workflow: team,
        previous: prior,
        target: target?.id,
      });
      post(result.reply, target?.name, target?.id);
      if (!target && result.edits.length) {
        const out = change(team, result.edits);
        propose(out.w, out.notes);
      }
    } catch (e) {
      post(e instanceof Error ? e.message : String(e));
    } finally {
      B(false);
    }
  }
  const star = team.agents.find((a) => a.id === "data") || team.agents[0];
  const offline = team.agents.find((a) => a.id === route);
  const mini = (() => {
    try {
      return levels(team);
    } catch {
      return [];
    }
  })();
  const blocked = offline ? ripple(team, offline.id) : [];
  const quick = [
    {
      icon: Split,
      title: "Compare viewpoints",
      sub: "Start a structured debate",
      ask: "Debate: Should we launch a subscription plan?",
    },
    {
      icon: BrainCircuit,
      title: "Ask the model",
      sub: "Generate a live answer",
      ask: "Explain how a neural network learns with a simple example. Use three sentences.",
    },
    {
      icon: Activity,
      title: "Test a failure",
      sub: "Trace blocked agents",
      ask: star ? "What if " + star.name + " fails?" : "team",
    },
  ];
  const label = modeLabel[mode] || mode;
  return (
    <div className={"command " + (cloud ? "remote" : "")} hidden={!shown}>
      <input
        ref={picker}
        type="file"
        hidden
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void loadTeam(file);
        }}
      />
      <div className="cmd-top">
        <button
          className="ghost mobile"
          aria-label="Open menu"
          onClick={p.menu}
        >
          <Menu size={20} />
        </button>
        <h1>Command center</h1>
        {cloud && (
          <span className={"devicechip cloudtag " + (live ? "working" : "")}>
            <Cloud size={15} />
            {live ? engine.label : "Free cloud"}
          </span>
        )}
        {device && (
          <span className={"devicechip " + (live ? "working" : "")}>
            <i />
            {live
              ? engine.label
              : engine.mode === mode
                ? "Model loaded"
                : "On-device AI"}
          </span>
        )}
        <button
          className="ghost thread"
          disabled={locked}
          onClick={() => {
            L([]);
            approved.current = "";
            chats.current = [];
            setRetry("");
            P(null);
            Z([]);
            Y([]);
            D("");
            F("");
            U(null);
            H(false);
            tracked.current = "";
          }}
        >
          <SquarePen size={16} /> New chat
        </button>
        <button className="ghost smallteam" onClick={() => T(!roster)}>
          <Users size={18} /> {team.agents.length}
        </button>
      </div>
      <div className="desk">
        <section className="conversation">
          <div className="transcript" ref={log} aria-live="polite">
            {!lines.length && !pending && !confirmRun ? (
              <div className="landing">
                {shown && <Orb active={draft.length > 0} />}
                <h2>What should we work on?</h2>
                <p>
                  {cloud
                    ? "Chat with a model or bring in your whole team."
                    : "Ask a question, message an agent, or build a team."}
                </p>
                {cloud && (
                  <div
                    className="choices"
                    role="group"
                    aria-label="Quick model selection"
                  >
                    {[
                      { id: "auto", icon: Layers3, label: "Auto Free" },
                      { id: "super", icon: Cpu, label: "Super 120B" },
                      { id: "lightning", icon: Zap, label: "Lightning 30B" },
                    ].map(({ id, icon: Icon, label }) => (
                      <button
                        key={id}
                        aria-pressed={mode === id}
                        onClick={() => p.setMode(id)}
                      >
                        <Icon size={15} />
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="ideas">
                  {quick.map(({ icon: Icon, title, sub, ask }) => (
                    <button key={title} onClick={() => send(ask)}>
                      <div>
                        <Icon size={19} />
                      </div>
                      <b>{title}</b>
                      <small>{sub}</small>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="chatcontent">
                {lines.map((l, i) => (
                  <article
                    key={i}
                    className={l.by === "You" ? "mine" : "their"}
                  >
                    {l.by !== "You" && (
                      <div>
                        <Avatar
                          index={
                            l.by === "NeuralData"
                              ? 0
                              : team.agents.findIndex((a) => a.name === l.by)
                          }
                        />
                        <b>{l.by}</b>
                        {l.model && <span className="attrib">{l.model}</span>}
                      </div>
                    )}
                    <div className="prose">{l.text}</div>
                    {l.by !== "You" &&
                      pythonBlocks(l.text).map((code, i) => (
                        <button
                          key={i}
                          className="secondary tolab"
                          onClick={() => p.openPython(code)}
                        >
                          Review in Python lab{i ? " · " + (i + 1) : ""}
                        </button>
                      ))}
                  </article>
                ))}
                {live && (
                  <div className="generation">
                    <div className="brainband">
                      {shown && <Orb active compact />}
                      <div>
                        <strong>{engine.owner}</strong>
                        <span>
                          {engine.label}{" "}
                          {engine.percent !== undefined
                            ? engine.percent + "%"
                            : engine.count
                              ? engine.count + " tokens"
                              : ""}
                        </span>
                      </div>
                      {busy && !active && (
                        <button
                          className="secondary"
                          onClick={() => stopGeneration()}
                        >
                          <Square size={13} />
                          Stop
                        </button>
                      )}
                    </div>
                    {engine.percent !== undefined && (
                      <progress value={engine.percent} max="100" />
                    )}
                    {engine.text && (
                      <div className="prose">
                        {engine.text}
                        <i className="cursor" />
                      </div>
                    )}
                  </div>
                )}
                {permission && (
                  <div
                    className="proposal allow"
                    role="region"
                    aria-label="Cloud consent"
                  >
                    <strong>
                      <Cloud size={17} /> Use {label} with Kilo?
                    </strong>
                    <p>
                      Send this message and up to six recent messages from this
                      chat to Kilo and its model providers. Direct messages
                      include the agent’s instructions.
                    </p>
                    <p>{cloudNotice}</p>
                    <div className="toolbar">
                      <button className="primary" onClick={() => decide(true)}>
                        Send and allow this chat
                      </button>
                      <button
                        className="secondary"
                        onClick={() => decide(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                {retry && !locked && (
                  <button
                    className="secondary"
                    onClick={() => {
                      fill(retry);
                      setRetry("");
                    }}
                  >
                    Restore question
                  </button>
                )}
                {busy && !live && !permission && <p>Working…</p>}
                {active && run && (
                  <div className="proposal">
                    <b>{run.workflow_name}</b>
                    {Object.entries(run.agents).map(([id, a]) => (
                      <div key={id} className="runrow">
                        <span>{a.name}</span>
                        <span className={"status " + a.status}>{a.status}</span>
                      </div>
                    ))}
                    <button
                      className="danger"
                      onClick={() => send("cancel run")}
                    >
                      <Square size={12} /> Cancel run
                    </button>
                  </div>
                )}
                {pending && (
                  <div className="proposal">
                    <strong>Review changes</strong>
                    {pending.notes.map((n, i) => (
                      <p key={i}>{n}</p>
                    ))}
                    <details>
                      <summary>New routes · {pending.w.edges.length}</summary>
                      {pending.w.edges.map((e) => (
                        <p key={e.source + "-" + e.target}>
                          {
                            pending.w.agents.find((a) => a.id === e.source)
                              ?.name
                          }{" "}
                          →{" "}
                          {
                            pending.w.agents.find((a) => a.id === e.target)
                              ?.name
                          }
                        </p>
                      ))}
                    </details>
                    <div className="toolbar">
                      <button
                        disabled={locked}
                        className="primary"
                        onClick={apply}
                      >
                        <Check size={16} />
                        Apply changes
                      </button>
                      <button className="secondary" onClick={() => P(null)}>
                        Discard
                      </button>
                    </div>
                  </div>
                )}
                {confirmRun && (
                  <div className="proposal">
                    <b>Confirm live run · {label}</b>
                    <p>{confirmRun}</p>
                    {cloud && (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={p.parallel}
                          onChange={(e) => p.setParallel(e.target.checked)}
                        />
                        Run up to two independent agents at once
                      </label>
                    )}
                    <p>
                      {team.agents.length} agents · Web {p.web ? "on" : "off"} ·
                      Memory {p.memory ? "on" : "off"} · Review{" "}
                      {p.review ? "on" : "off"}.{" "}
                      {cloud
                        ? "Kilo will receive the objective, roles, instructions and connected outputs. " +
                          cloudNotice
                        : "Provider charges may apply."}
                    </p>
                    <button
                      className="primary"
                      disabled={locked || demo}
                      onClick={() => launch(confirmRun)}
                    >
                      Start live run
                    </button>{" "}
                    <button className="secondary" onClick={() => F("")}>
                      Cancel
                    </button>
                  </div>
                )}
                {run && !active && (
                  <button className="secondary" onClick={p.exportRun}>
                    <Download size={15} /> Export last run
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="composerArea">
            {help && (
              <div className="examples">
                <div className="runrow">
                  <b>Try a command</b>
                  <button className="ghost" onClick={() => H(false)}>
                    <X size={15} />
                  </button>
                </div>
                {examples.map((e) => (
                  <button
                    key={e}
                    onClick={() => (e === "Import team" ? send(e) : fill(e))}
                  >
                    {e}
                  </button>
                ))}
              </div>
            )}
            <div className={"composer " + (live ? "generating" : "")}>
              <textarea
                ref={input}
                aria-label="Chat message"
                placeholder="Message NeuralData or @mention an agent…"
                maxLength={4000}
                value={draft}
                onChange={(e) => D(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void send(draft);
                  }
                }}
              />
              <div className="composebar">
                <select
                  aria-label="Chat provider"
                  value={mode}
                  disabled={locked}
                  onChange={(e) => {
                    p.setMode(e.target.value);
                    F("");
                  }}
                >
                  <optgroup label="Free cloud · Kilo">
                    {Object.entries(cloudLabels).map(([id, name]) => (
                      <option value={id} key={id}>
                        {name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Optional local models">
                    <option value="smol">SmolLM2 · local</option>
                    <option value="qwen">Qwen 0.5B · local</option>
                  </optgroup>
                  {process.env.NEXT_PUBLIC_NEURALDATA_PREVIEW !== "true" && (
                    <optgroup label="Full server">
                      {["demo", ...p.providers].map((k) => (
                        <option value={k} key={k}>
                          {modeLabel[k]}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <button
                  className="ghost"
                  onClick={() => H(!help)}
                  title="Command examples"
                  aria-label="Command examples"
                >
                  <Terminal size={17} />
                  <span>Commands</span>
                </button>
                <div className="spacer" />
                <Dictate
                  change={fill}
                  notify={(msg) => post(msg)}
                  disabled={busy}
                />
                <button
                  aria-label="Send message"
                  className="send"
                  disabled={!draft.trim() || busy}
                  onClick={() => send(draft)}
                >
                  <SendHorizontal size={19} />
                </button>
              </div>
            </div>
            <div className="fineprint">
              {cloud
                ? "Via Kilo · No API key or model download · Public prompts only"
                : device
                  ? engine.mode === mode && !engine.running
                    ? "Model loaded · Runs on your device · Check important answers"
                    : mode === "qwen"
                      ? "Optional Qwen download from Hugging Face · ~540 MB · Prompts stay local"
                      : "SmolLM2 runs in your browser · ~162 MB on first use · No API key"
                  : demo
                    ? "Local demo · Built-in commands and sample replies. No model calls."
                    : "Live chat sends your team and recent messages to " +
                      label +
                      ". Review proposed edits."}
            </div>
          </div>
        </section>
        <aside className={"roster " + (roster ? "expanded" : "")}>
          <div className="runrow">
            <h3>
              Agent team <span>{team.agents.length}</span>
            </h3>
            <button
              aria-label="Add a specialist"
              className="ghost"
              disabled={locked}
              onClick={() => p.edit()}
            >
              <Plus size={18} />
            </button>
            <button className="ghost smallteam" onClick={() => T(false)}>
              <X size={18} />
            </button>
          </div>
          <div className="teamrows">
            {team.agents.map((a, i) => (
              <div className="member" key={a.id}>
                <button
                  onClick={() => {
                    A(a.id);
                    fill("@" + a.name + " ");
                  }}
                  title={"Message " + a.name}
                >
                  <Avatar index={i} />
                  <div>
                    <b>{a.name}</b>
                    <small>
                      {offline === a
                        ? "Offline scenario"
                        : blocked.includes(a)
                          ? "Would be blocked"
                          : run?.agents[a.id]?.status || a.role}
                    </small>
                  </div>
                  <span
                    className={
                      "presence " +
                      (offline === a || blocked.includes(a)
                        ? "risk"
                        : run?.agents[a.id]?.status || "")
                    }
                  />
                </button>
                <button
                  aria-label={"Configure " + a.name}
                  className="ghost chevron"
                  onClick={() => A(chosen === a.id ? null : a.id)}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            ))}
          </div>
          {who && (
            <div className="profile">
              <div className="runrow">
                <b>{who.name}</b>
                <button className="ghost" onClick={() => A(null)}>
                  <X size={15} />
                </button>
              </div>
              <p>{who.instruction}</p>
              <div className="toolbar">
                <button
                  className="secondary"
                  disabled={locked}
                  onClick={() => p.edit(who)}
                >
                  Edit
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    T(false);
                    send("What if " + who.name + " fails?");
                  }}
                >
                  Test outage
                </button>
              </div>
            </div>
          )}
          <div className="dividerline" />
          <h3>Active workflow</h3>
          <button className="flowmini" onClick={() => p.go("Workflow")}>
            <div className="runrow">
              <Network size={16} />
              <b>{team.name}</b>
              <ArrowUpRight size={14} />
            </div>
            <div className="tinygraph">
              {mini.map((l, i) => (
                <div key={i}>
                  {l.slice(0, 6).map((id) => (
                    <i
                      key={id}
                      className={
                        "av" + team.agents.findIndex((a) => a.id === id)
                      }
                    />
                  ))}
                </div>
              ))}
            </div>
            <small>{team.edges.length} connections · Open canvas</small>
          </button>
          <div className="toolbar changebar">
            <button
              className="ghost"
              disabled={!undo.length || locked}
              onClick={() => shift(true)}
            >
              <Undo2 size={15} />
              Undo
            </button>
            <button
              className="ghost"
              disabled={!redo.length || locked}
              onClick={() => shift(false)}
            >
              <Redo2 size={15} />
              Redo
            </button>
          </div>
          <div className="rosterbottom">
            <p>{team.objective || "Set an objective in chat."}</p>
            <button
              className="primary full"
              disabled={busy || !team.agents.length}
              onClick={() => {
                T(false);
                send(active ? "Cancel run" : "Run workflow");
              }}
            >
              {active ? <Square size={13} /> : <Play size={14} />}
              {active ? "Cancel run" : "Run workflow"}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
