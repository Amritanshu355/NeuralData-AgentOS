"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  addEdge,
  Node,
  Edge,
  NodeProps,
  Connection,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { stages, download } from "./planner";
import {
  browserMode,
  localModels,
  isCloud,
  cloudLabels,
  cloudNotice,
} from "./device";
import { browserApi } from "./browser-demo";
const PREVIEW = process.env.NEXT_PUBLIC_NEURALDATA_PREVIEW === "true";
import {
  BrainCircuit,
  Network,
  Bot,
  Activity,
  Database,
  ShieldCheck,
  Settings2,
  Play,
  Plus,
  Save,
  Search,
  Code2,
  FileText,
  CheckCircle2,
  ChevronDown,
  PanelRight,
  Trash2,
  StopCircle,
  RefreshCw,
  Layers3,
  Zap,
  Clock,
  ArrowUpRight,
  Menu,
  X,
} from "lucide-react";
type Agent = {
  id: string;
  name: string;
  role: string;
  instruction: string;
  tools: string[];
  x: number;
  y: number;
};
type Workflow = {
  objective?: string;
  id: string;
  name: string;
  agents: Agent[];
  edges: { source: string; target: string }[];
};
export type Run = {
  workflow?: Workflow;
  id: string;
  workflow_name: string;
  task: string;
  mode: string;
  status: string;
  created: number;
  finished: number | null;
  events: { at: number; message: string; agent?: string }[];
  agents: Record<
    string,
    { name: string; status: string; output: string; tokens: number }
  >;
};
type Memory = { id: number; title: string; content: string };
type AgentData = { agent: Agent; status: string };
const starter: Workflow = {
  id: "default",
  name: "Business intelligence team",
  agents: [
    {
      id: "hub",
      name: "Neural Intelligence Hub",
      role: "Planning & delegation",
      instruction:
        "Break down the objective into clear research and analysis questions.",
      tools: [],
      x: 310,
      y: 25,
    },
    {
      id: "research",
      name: "Research Agent",
      role: "Research & synthesis",
      instruction:
        "Identify likely causes, information gaps and useful sources. Do not invent evidence.",
      tools: [],
      x: 25,
      y: 195,
    },
    {
      id: "data",
      name: "Data Analyst",
      role: "Metrics & analysis",
      instruction:
        "Develop an analysis plan, define metrics and use the calculator as needed.",
      tools: ["calculator"],
      x: 310,
      y: 195,
    },
    {
      id: "critic",
      name: "Critic Agent",
      role: "Verification",
      instruction: "Independently identify risks, assumptions and checks.",
      tools: [],
      x: 595,
      y: 195,
    },
    {
      id: "report",
      name: "Report Agent",
      role: "Final synthesis",
      instruction:
        "Synthesize upstream findings into an actionable report with caveats.",
      tools: [],
      x: 310,
      y: 365,
    },
  ],
  edges: [
    { source: "hub", target: "research" },
    { source: "hub", target: "data" },
    { source: "hub", target: "critic" },
    { source: "research", target: "report" },
    { source: "data", target: "report" },
    { source: "critic", target: "report" },
  ],
};
const templates = [
  [
    "Research Agent",
    "Research & synthesis",
    "Identify evidence and uncertainty.",
  ],
  [
    "Data Analyst",
    "Data analysis",
    "Identify metrics, patterns and calculations.",
  ],
  [
    "Coding Agent",
    "Engineering",
    "Propose code and tests; do not claim execution.",
  ],
  ["Critic Agent", "Verification", "Check assumptions and factual confidence."],
  ["Report Agent", "Reporting", "Synthesize the inputs into a report."],
  ["Custom Agent", "Specialist", "Follow the assigned objective carefully."],
];
const icons = [BrainCircuit, Search, Database, ShieldCheck, FileText, Code2];
function AgentNode({ data, selected }: NodeProps<Node<AgentData>>) {
  const { agent, status } = data;
  const i =
    agent.id === "hub"
      ? 0
      : agent.role.includes("Research")
        ? 1
        : agent.role.includes("Data") || agent.role.includes("Metrics")
          ? 2
          : agent.role.includes("Verification")
            ? 3
            : agent.role.includes("Reporting") ||
                agent.role.includes("synthesis")
              ? 4
              : 5;
  const Icon = icons[i];
  return (
    <div
      className={
        "agent-node " +
        (selected ? "selected " : "") +
        (status === "running" ? "working" : "")
      }
    >
      <Handle type="target" position={Position.Top} />
      <div className="node-top">
        <span className={"node-icon icon-" + i}>
          <Icon size={18} />
        </span>
        <span className={"status " + status}>
          <i />
          {status}
        </span>
      </div>
      <strong>{agent.name}</strong>
      <small>{agent.role}</small>
      <div hidden className="node-foot">
        {agent.tools.length ? agent.tools.join(" · ") : "Reasoning"}{" "}
        <span>↗</span>
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
const nodeTypes = { agent: AgentNode };
const toNodes = (w: Workflow): Node<AgentData>[] =>
  w.agents.map((a) => ({
    id: a.id,
    type: "agent",
    position: { x: a.x, y: a.y },
    data: { agent: a, status: "idle" },
  }));
const toEdges = (w: Workflow): Edge[] =>
  w.edges.map((e) => ({
    id: JSON.stringify([e.source, e.target]),
    source: e.source,
    target: e.target,
    type: "smoothstep",
    style: { stroke: "#7264ad", strokeWidth: 1.7 },
  }));
async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  if (PREVIEW) return browserApi<T>(path, method, body);
  if (path.startsWith("runs/device-")) return browserApi<T>(path, method, body);
  if (path === "runs" && method === "POST" && browserMode((body as Run).mode)) {
    const args = body as { use_memory: boolean };
    return browserApi<T>(path, method, {
      ...args,
      notes: args.use_memory ? await api<Memory[]>("memory") : [],
    });
  }
  const r = await fetch("/api/agentos/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const v = await r.json();
  if (!r.ok)
    throw new Error(
      typeof v.detail === "string" ? v.detail : JSON.stringify(v.detail),
    );
  if (path === "runs" && method === "GET")
    return [...(await browserApi<Run[]>("runs", "GET")), ...v].sort(
      (a, b) => b.created - a.created,
    ) as T;
  return v;
}
const active = (r: Run | null) =>
  r?.status === "queued" || r?.status === "running";
const timestamp = (n: number) =>
  new Date(n * 1000).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
import { pythonBlocks } from "./blocks";
import { Lab } from "./lab";
import { Access, Library, Market, Dictate } from "./extensions";
import Center from "./center";
import { Store, Terminal, Wand2, MessagesSquare } from "lucide-react";
export default function Home() {
  return PREVIEW ? (
    <Studio />
  ) : (
    <Access api={api}>
      <Studio />
    </Access>
  );
}
function Studio() {
  const [web, W] = useState(false),
    [revise, R] = useState(false);

  const [nodes, setNodes, onNodesChange] = useNodesState(toNodes(starter));
  const [edges, setEdges, onEdgesChange] = useEdgesState(toEdges(starter));
  const [workflowId, setWorkflowId] = useState(starter.id),
    [name, setName] = useState(starter.name),
    [saved, setSaved] = useState<Workflow[]>([]);
  const [tab, setTab] = useState("Command center"),
    [selected, setSelected] = useState<string | null>("hub"),
    [showStudio, setShowStudio] = useState(false),
    [showMenu, setShowMenu] = useState(false);
  const [parallel, setParallel] = useState(false);
  const [snippet, setSnippet] = useState<{ code: string } | null>(null);
  const [requestScript, askScript] = useState(0);
  function openPython(code: string) {
    setSnippet({ code });
    setTab("Python lab");
    setShowMenu(false);
  }
  useEffect(() => {
    const onHash = () => {
      if (location.hash === "#python-lab") setTab("Python lab");
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function historyReplace() {
    window.history.replaceState(
      window.history.state,
      "",
      location.pathname + location.search,
    );
  }
  const [task, setTask] = useState(
    "Analyze a fictional online retailer's declining sales. Identify possible causes, propose data analysis, and recommend next steps.",
  );
  const [mode, setMode] = useState("auto"),
    [useMemory, setUseMemory] = useState(false),
    [config, setConfig] = useState<{
      providers?: string[];
      web?: boolean;
      python?: boolean;
      configured: boolean;
      model: string;
    } | null>(null);
  const [run, setRun] = useState<Run | null>(null),
    [history, setHistory] = useState<Run[]>([]),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [memory, setMemory] = useState<Memory[]>([]),
    [memTitle, setMemTitle] = useState(""),
    [memContent, setMemContent] = useState("");
  const [draft, setDraft] = useState<Agent>({
    id: "",
    name: "Custom Agent",
    role: "Specialist",
    instruction: "Follow the assigned task.",
    tools: [],
    x: 300,
    y: 200,
  });
  const [resultId, setResultId] = useState<string | null>(null);
  const locked = busy || active(run);
  const refresh = useCallback(async () => {
    try {
      const [w, h, m, c] = await Promise.all([
        api<Workflow[]>("workflows"),
        api<Run[]>("runs"),
        api<Memory[]>("memory"),
        api<{
          providers?: string[];
          web?: boolean;
          python?: boolean;
          configured: boolean;
          model: string;
        }>("config"),
      ]);
      setSaved(w);
      setHistory(h);
      setMemory(m);
      setConfig(c);
    } catch (e) {
      setNotice(String(e));
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!run || !active(run)) return;
    let disposed = false;
    let checking = false;
    const poll = async () => {
      if (checking || disposed) return;
      checking = true;
      try {
        const next = await api<Run>("runs/" + run.id);
        if (!disposed) setRun(next);
        if (!disposed && !active(next)) void refresh();
      } catch (e) {
        if (!disposed) setNotice(String(e));
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(poll, 650);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [run?.id, run?.status, refresh]);
  useEffect(() => {
    setNodes((ns) =>
      ns.map((n) => ({
        ...n,
        data: { ...n.data, status: run?.agents[n.id]?.status || "idle" },
      })),
    );
    setEdges((es) =>
      es.map((e) => ({
        ...e,
        animated: run?.agents[e.target]?.status === "running",
        style: {
          stroke:
            run?.agents[e.source]?.status === "completed"
              ? "#41c6a0"
              : "#7264ad",
          strokeWidth: 1.7,
        },
      })),
    );
  }, [run, setNodes, setEdges]);
  const graph = (): Workflow => ({
    id: workflowId,
    name,
    objective: task,
    agents: nodes.map((n) => ({
      ...n.data.agent,
      x: n.position.x,
      y: n.position.y,
    })),
    edges: edges.map((e) => ({ source: e.source, target: e.target })),
  });
  const [view, setView] = useState(0);
  const plan = useMemo(
    () =>
      stages(
        nodes.map((n) => n.id),
        edges,
      ),
    [nodes, edges],
  );
  const arrange = () => {
    const coords = new Map<string, { x: number; y: number }>();
    plan.forEach((level, i) =>
      level.forEach((id, j) =>
        coords.set(id, {
          x: 310 + (j - (level.length - 1) / 2) * 285,
          y: 25 + i * 190,
        }),
      ),
    );
    setNodes((ns) => ns.map((n) => ({ ...n, position: coords.get(n.id)! })));
    setView((v) => v + 1);
  };
  const exportRun = () => {
    if (!run) return;
    download(
      "NeuralData-" + run.id + ".md",
      [
        "# " + run.workflow_name,
        run.mode + " / " + run.status,
        new Date(run.created * 1000).toISOString(),
        run.task,
        ...Object.values(run.agents).map(
          (a) => "## " + a.name + " (" + a.status + ")\n\n" + a.output,
        ),
        "## Events",
        ...run.events.map((e) => "- " + timestamp(e.at) + " " + e.message),
      ].join("\n\n"),
    );
  };
  const selectedAgent = nodes.find((n) => n.id === selected)?.data.agent;
  const selectWorkflow = (w: Workflow) => {
    setView((v) => v + 1);
    W(false);
    R(false);
    setTask(w.objective ?? "");
    setUseMemory(false);
    setMode((prev) => (browserMode(prev) ? prev : "auto"));
    setWorkflowId(w.id);
    setName(w.name);
    setNodes(toNodes(w));
    setEdges(toEdges(w));
    setRun(null);
    setSelected(null);
    setTab("Workflow");
  };
  const notify = (e: unknown) =>
    setNotice(e instanceof Error ? e.message : String(e));
  const save = async () => {
    try {
      await api("workflows/" + workflowId, "PUT", graph());
      await refresh();
      setNotice("Workflow saved.");
    } catch (e) {
      notify(e);
    }
  };
  const start = async () => {
    if (
      isCloud(mode) &&
      !window.confirm(
        "Send this workflow to Kilo via " +
          localModels[mode] +
          "?\n\nThe objective, instructions and connected outputs will be sent for " +
          nodes.length +
          " agents. Memory is excluded. " +
          (parallel ? "Up to two independent agents can run at once. " : "") +
          cloudNotice,
      )
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      const r = await api<Run>("runs", "POST", {
        workflow: graph(),
        task,
        mode,
        parallel: isCloud(mode) && parallel,
        use_memory: useMemory && !isCloud(mode),
        web: web && !browserMode(mode) && mode !== "demo",
        revise,
      });
      setRun(r);
      setResultId(Object.keys(r.agents).at(-1) || null);
      setTab("Workflow");
    } catch (e) {
      notify(e);
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    try {
      if (run) setRun(await api<Run>("runs/" + run.id + "/cancel", "POST"));
      await refresh();
    } catch (e) {
      notify(e);
    }
  };
  const onConnect = useCallback(
    (c: Connection) => {
      try {
        stages(
          nodes.map((n) => n.id),
          [...edges, c],
        );
      } catch (e) {
        notify(e);
        return;
      }
      if (edges.length >= 120) return setNotice("Use at most 120 connections.");
      if (c.source && c.target && c.source !== c.target)
        setEdges((es) =>
          addEdge(
            {
              ...c,
              type: "smoothstep",
              style: { stroke: "#7264ad", strokeWidth: 1.7 },
            },
            es,
          ),
        );
    },
    [nodes, edges, setEdges],
  );
  const edit = (a?: Agent) => {
    setDraft(
      a
        ? { ...a, tools: [...a.tools] }
        : {
            id: "",
            name: "Custom Agent",
            role: "Specialist",
            instruction: "Follow the assigned objective carefully.",
            tools: [],
            x: 250 + Math.random() * 160,
            y: 180 + Math.random() * 120,
          },
    );
    setShowStudio(true);
  };
  const draftProblem =
    !draft.name.trim() || !draft.role.trim()
      ? "Add a name and role."
      : !draft.id && nodes.length >= 24
        ? "A workflow can have up to 24 agents."
        : nodes.some(
              (n) =>
                n.id !== draft.id &&
                [n.id, n.data.agent.name].some(
                  (t) =>
                    t.trim().toLowerCase() === draft.name.trim().toLowerCase(),
                ),
            )
          ? "Choose a unique name so chat can reach this agent."
          : "";
  const commit = () => {
    if (draftProblem || locked) return;
    const a = {
      ...draft,
      name: draft.name.trim(),
      role: draft.role.trim(),
      instruction: draft.instruction.trim(),
      id: draft.id || "agent-" + crypto.randomUUID(),
    };
    setNodes((ns) =>
      ns.some((n) => n.id === a.id)
        ? ns.map((n) =>
            n.id === a.id ? { ...n, data: { ...n.data, agent: a } } : n,
          )
        : [
            ...ns,
            {
              id: a.id,
              type: "agent",
              position: { x: a.x, y: a.y },
              data: { agent: a, status: "idle" },
            },
          ],
    );
    setSelected(a.id);
    setShowStudio(false);
  };
  const remove = () => {
    if (!selected) return;
    setNodes((ns) => ns.filter((n) => n.id !== selected));
    setEdges((es) =>
      es.filter((e) => e.source !== selected && e.target !== selected),
    );
    setSelected(null);
  };
  const completed = Object.values(run?.agents || {}).filter(
    (a) => a.status === "completed",
  ).length;
  const tokenCount = Object.values(run?.agents || {}).reduce(
    (sum, a) => sum + a.tokens,
    0,
  );
  const chosen =
    resultId && run?.agents[resultId] ? run.agents[resultId] : null;
  const addMemory = async () => {
    try {
      await api("memory", "POST", { title: memTitle, content: memContent });
      setMemTitle("");
      setMemContent("");
      await refresh();
      setNotice("Memory saved.");
    } catch (e) {
      notify(e);
    }
  };
  const autoPlan = async () => {
    if (task.trim().length < 3) return notify("Enter an objective first.");
    if (
      !confirm(
        "Build a new workflow from this objective? Save your current canvas first if you need it.",
      )
    )
      return;
    setBusy(true);
    try {
      let w: Workflow;
      if (browserMode(mode) || mode === "demo") {
        const code = /software|app\b|code|python|bug|api/i.test(task),
          data = /data|sales|revenue|csv|metric|trend/i.test(task);
        const picks = code
          ? [
              ["Architect", "Define interfaces and constraints."],
              ["Test engineer", "Define test cases and failure modes."],
              ["Implementation", "Propose the core implementation."],
            ]
          : data
            ? [
                ["Data Analyst", "Measure changes and compare periods."],
                ["Research Agent", "Identify plausible drivers."],
                ["Critic Agent", "Flag assumptions and missing evidence."],
              ]
            : [
                ["Research Agent", "Separate facts from assumptions."],
                ["Critic Agent", "Check gaps and alternatives."],
              ];
        const agents = [
          starter.agents[0],
          ...picks.map(([name, instruction], i) => ({
            ...starter.agents[i + 1],
            id: "worker" + i,
            name,
            instruction,
            role: name,
            tools: [],
          })),
          starter.agents[4],
        ];
        w = {
          id: "wf-" + crypto.randomUUID(),
          name: code
            ? "Software design"
            : data
              ? "Data investigation"
              : "Research brief",
          agents,
          objective: task,
          edges: agents.slice(1, -1).flatMap((a) => [
            { source: "hub", target: a.id },
            { source: a.id, target: "report" },
          ]),
        };
      } else w = await api<Workflow>("plan", "POST", { task, mode });
      const levels = stages(
        w.agents.map((a) => a.id),
        w.edges,
      );
      for (const a of w.agents) {
        const level = levels.findIndex((ids) => ids.includes(a.id));
        a.x =
          310 +
          (levels[level].indexOf(a.id) - (levels[level].length - 1) / 2) * 280;
        a.y = level * 175;
      }
      selectWorkflow(w);
      setMode(mode);
      setNotice(
        browserMode(mode) || mode === "demo"
          ? "Template plan ready. Review the team before running."
          : "Model plan ready. Review roles and permissions before running.",
      );
    } catch (e) {
      notify(e);
    } finally {
      setBusy(false);
    }
  };
  const nav = [
    ["Command center", MessagesSquare],
    ["Workflow", Network],
    ["Agent Studio", Bot],
    ["Executions", Activity],
    ["Memory", Database],
    ["Marketplace", Store],
    ["Python lab", Terminal],
    ["Security", ShieldCheck],
  ] as const;
  return (
    <div className={"shell " + (tab === "Command center" ? "chatmode" : "")}>
      <aside className={"sidebar " + (showMenu ? "open" : "")}>
        <div className="brand">
          <div className="brandicon">
            <BrainCircuit size={25} />
          </div>
          <div>
            <b>NeuralData</b>
            <small>
              AGENT OS <em>5.0</em>
            </small>
          </div>
        </div>
        <button className="workspace" onClick={() => setTab("Workflow")}>
          <div className="workspace-icon">N</div>
          <div>
            <b>Personal workspace</b>
            <small>{PREVIEW ? "Browser workspace" : "Local environment"}</small>
          </div>
          <ChevronDown size={14} />
        </button>
        <label className="navtitle">WORKSPACE</label>
        {nav.map(([label, Icon]) => (
          <button
            key={label}
            className={"nav " + (tab === label ? "active" : "")}
            onClick={() => {
              if (label !== "Python lab" && location.hash === "#python-lab")
                historyReplace();
              setTab(label);
              setShowMenu(false);
            }}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
        <div className="side-bottom">
          <span className="status running">
            <i />{" "}
            {isCloud(mode)
              ? "Free cloud · Kilo"
              : PREVIEW
                ? "On-device AI"
                : config
                  ? "Backend connected"
                  : "Backend offline"}
          </span>
          <p>
            {PREVIEW
              ? "Local browser storage"
              : config?.providers?.join(" · ") || "Browser models available"}
          </p>
          <button className="nav" onClick={refresh}>
            <RefreshCw size={16} /> Refresh status
          </button>
        </div>
      </aside>
      <main>
        <Center
          openPython={openPython}
          parallel={parallel}
          setParallel={setParallel}
          requestScript={requestScript}
          team={graph()}
          api={api}
          active={!!locked}
          shown={tab === "Command center"}
          mode={mode}
          providers={config?.providers || []}
          setMode={setMode}
          run={run}
          history={history}
          go={setTab}
          edit={edit}
          web={web && !browserMode(mode)}
          review={revise}
          memory={useMemory && !isCloud(mode)}
          menu={() => setShowMenu(!showMenu)}
          apply={(w) => {
            setName(w.name);
            setTask(w.objective || "");
            setWorkflowId(w.id);
            setNodes(toNodes(w));
            setEdges(toEdges(w));
            setRun(null);
            setView((v) => v + 1);
            setSelected(null);
            setNotice("");
            if (w.id !== workflowId) {
              W(false);
              R(false);
              setUseMemory(false);
            }
          }}
          onRun={async (w) => {
            const result = await api<Run>("runs", "POST", {
              workflow: w,
              task: w.objective,
              mode,
              parallel: isCloud(mode) && parallel,
              use_memory: useMemory && !isCloud(mode),
              web: web && !browserMode(mode) && mode !== "demo",
              revise,
            });
            setRun(result);
            setResultId(Object.keys(result.agents).at(-1) || null);
            return result;
          }}
          cancel={async () => {
            if (run)
              setRun(await api<Run>("runs/" + run.id + "/cancel", "POST"));
            await refresh();
          }}
          saveTeam={async (w) => {
            await api("workflows/" + w.id, "PUT", w);
            await refresh();
          }}
          exportRun={exportRun}
        />
        <header>
          <button
            className="mobile ghost"
            onClick={() => setShowMenu((v) => !v)}
          >
            <Menu />
          </button>
          <div>
            <div className="breadcrumb">Workspace / {tab}</div>
            <h1>{tab === "Workflow" ? "Workflow studio" : tab}</h1>
          </div>
          {tab !== "Python lab" && (
            <div className="header-actions">
              <span className="tag">
                <i />{" "}
                {mode === "demo"
                  ? "Simulation"
                  : localModels[mode] || mode.toUpperCase()}
              </span>
              <button className="secondary" disabled={!!locked} onClick={save}>
                <Save size={16} /> Save
              </button>
              <button className="primary" disabled={!!locked} onClick={start}>
                <Play size={16} /> Run workflow
              </button>
            </div>
          )}
        </header>
        {notice && (
          <div className="notice" role="status">
            <span>{notice}</span>
            <button
              className="ghost"
              aria-label="Dismiss message"
              onClick={() => setNotice("")}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {tab === "Workflow" && (
          <>
            <section className="goal">
              <div className="goal-title">
                <b>Objective</b>
                <div className="toolbar">
                  <Dictate
                    change={setTask}
                    notify={setNotice}
                    disabled={!!locked}
                  />
                  <button
                    className="secondary build"
                    disabled={!!locked}
                    onClick={autoPlan}
                  >
                    <Wand2 size={16} /> Build team
                  </button>
                </div>
              </div>{" "}
              <textarea
                aria-label="Task objective"
                value={task}
                onChange={(e) => setTask(e.target.value)}
                maxLength={12000}
                disabled={!!locked}
              />
              <div className="run-controls">
                <select
                  aria-label="Execution mode"
                  disabled={!!locked}
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                >
                  <optgroup label="Free cloud · Kilo">
                    {Object.entries(cloudLabels).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </optgroup>
                  <option value="smol">SmolLM2 · local</option>
                  <option value="qwen">Qwen 2.5 · on device</option>
                  {!PREVIEW && <option value="demo">Simulation (no AI)</option>}
                  <option value="nim" disabled={!config?.configured}>
                    NVIDIA NIM
                  </option>
                  <option
                    value="openai"
                    disabled={!config?.providers?.includes("openai")}
                  >
                    OpenAI
                  </option>
                  <option
                    value="ollama"
                    disabled={!config?.providers?.includes("ollama")}
                  >
                    Ollama
                  </option>
                </select>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={useMemory && !isCloud(mode)}
                    disabled={!!locked || isCloud(mode)}
                    onChange={(e) => setUseMemory(e.target.checked)}
                  />{" "}
                  Memory
                </label>
                <label
                  className="check"
                  title="Send the first 350 characters of the objective to Brave Search"
                >
                  <input
                    type="checkbox"
                    checked={web && !browserMode(mode) && mode !== "demo"}
                    disabled={
                      !!locked ||
                      !config?.web ||
                      browserMode(mode) ||
                      mode === "demo"
                    }
                    onChange={(e) => W(e.target.checked)}
                  />{" "}
                  Web research
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={!!locked || mode === "demo"}
                    checked={revise && mode !== "demo"}
                    onChange={(e) => R(e.target.checked)}
                  />{" "}
                  Review & revise
                </label>
                {isCloud(mode) && (
                  <label
                    className="check"
                    title="Run up to two independent cloud agents at a time. Free service limits apply."
                  >
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={parallel}
                      onChange={(e) => setParallel(e.target.checked)}
                    />
                    Parallel · 2
                  </label>
                )}
              </div>
              {PREVIEW && (
                <small>
                  {isCloud(mode)
                    ? "Kilo processes the objective, agent instructions and outputs. Memory is off. Use public data only."
                    : "Local inference · Team layouts use templates. Web search requires the full app."}
                </small>
              )}
            </section>{" "}
            <div className="workflow-bar">
              <div>
                <h2>Agent network</h2>
                <p>
                  {nodes.length} agents · {edges.length} connections ·{" "}
                  {completed} completed
                </p>
              </div>
              <div className="toolbar">
                <select
                  aria-label="Load saved workflow"
                  disabled={!!locked}
                  value=""
                  onChange={(e) => {
                    const w = saved.find((w) => w.id === e.target.value);
                    if (w) selectWorkflow(w);
                  }}
                >
                  <option value="">Load saved workflow</option>
                  {saved.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
                <button
                  className="secondary"
                  disabled={!!locked}
                  onClick={() =>
                    selectWorkflow({
                      ...starter,
                      id: "wf-" + crypto.randomUUID(),
                      name: "Untitled workflow",
                    })
                  }
                >
                  New
                </button>
                <button
                  className="secondary"
                  disabled={!!locked}
                  onClick={() => edit()}
                >
                  <Plus size={16} /> Agent
                </button>
              </div>
            </div>
            <div className="board">
              <section className="canvas-card">
                <div className="canvas-top">
                  <input
                    aria-label="Workflow name"
                    maxLength={120}
                    value={name}
                    disabled={!!locked}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <button
                    className="secondary"
                    disabled={!!locked || !nodes.length}
                    onClick={arrange}
                  >
                    <Layers3 size={15} /> Auto-arrange
                  </button>
                </div>
                <div className="canvas">
                  <ReactFlow
                    key={view}
                    colorMode="dark"
                    nodes={nodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    onNodesChange={locked ? undefined : onNodesChange}
                    onEdgesChange={locked ? undefined : onEdgesChange}
                    onConnect={locked ? undefined : onConnect}
                    onNodeClick={(_, n) => setSelected(n.id)}
                    nodesDraggable={!locked}
                    nodesConnectable={!locked}
                    fitView
                    fitViewOptions={{ padding: 0.1 }}
                    minZoom={0.25}
                  >
                    <Background color="#30334d" gap={22} size={1.2} />
                    <Controls />
                    {nodes.length > 7 && (
                      <MiniMap
                        bgColor="#101424"
                        nodeColor="#8b72e7"
                        maskColor="#070a15bb"
                        pannable
                        zoomable
                      />
                    )}
                  </ReactFlow>
                </div>
                <div className="canvas-bottom">
                  Drag nodes · Connect handles · Select an edge and press Delete
                </div>
              </section>
              <aside className="inspector">
                <div className="paneltitle">
                  <PanelRight size={17} /> Agent inspector
                </div>
                {selectedAgent ? (
                  <>
                    <div className="inspect-icon">
                      <Bot />
                    </div>
                    <h3>{selectedAgent.name}</h3>
                    <p>{selectedAgent.role}</p>
                    <label>INSTRUCTIONS</label>
                    <p className="instruction">{selectedAgent.instruction}</p>
                    <label>AUTHORIZED TOOLS</label>
                    <div className="chips">
                      {selectedAgent.tools.length ? (
                        selectedAgent.tools.map((t) => <span key={t}>{t}</span>)
                      ) : (
                        <span>None</span>
                      )}
                    </div>
                    <button
                      className="secondary full"
                      disabled={!!locked}
                      onClick={() => edit(selectedAgent)}
                    >
                      <Settings2 size={15} /> Edit agent
                    </button>
                    <button
                      className="danger full"
                      disabled={!!locked}
                      onClick={remove}
                    >
                      <Trash2 size={15} /> Remove agent
                    </button>
                  </>
                ) : (
                  <p>Select an agent to inspect it.</p>
                )}
              </aside>
            </div>
            <div className="bottom-grid">
              <section className="panel">
                <div className="paneltitle">
                  <Play size={16} /> Run objective
                </div>
                <p>
                  {completed} agents completed · {tokenCount} tokens
                </p>
                <p className="preserve">{run?.task || task}</p>{" "}
                <button
                  className="primary full"
                  disabled={!!locked}
                  onClick={start}
                >
                  <Play size={15} /> Execute workflow
                </button>
                {active(run) && (
                  <button className="danger full" onClick={cancel}>
                    <StopCircle size={15} /> Cancel run
                  </button>
                )}
              </section>
              <section className="panel">
                <div className="paneltitle">
                  <Activity size={16} /> Live execution{" "}
                  <span className={"status " + (run?.status || "idle")}>
                    <i />
                    {run?.status || "idle"}
                  </span>
                </div>
                <div className="events">
                  {run?.events.length ? (
                    [...run.events].reverse().map((e, i) => (
                      <div key={i}>
                        <Clock size={13} />
                        <time>{timestamp(e.at)}</time>
                        <span>{e.message}</span>
                      </div>
                    ))
                  ) : (
                    <p>No active execution. Run the workflow to see events.</p>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
        {tab === "Agent Studio" && (
          <section className="panel">
            <div className="workflow-bar">
              <div>
                <h2>Agent library</h2>
                <p>Create specialist agents with explicit tool permissions.</p>
              </div>
              <button
                className="primary"
                disabled={!!locked}
                onClick={() => edit()}
              >
                <Plus size={16} /> Create agent
              </button>
            </div>
            <div className="library-grid">
              {nodes.map((n) => (
                <article className="library-card" key={n.id}>
                  <Bot />
                  <h3>{n.data.agent.name}</h3>
                  <p>{n.data.agent.role}</p>
                  <button
                    className="secondary"
                    disabled={!!locked}
                    onClick={() => edit(n.data.agent)}
                  >
                    Configure
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}
        {tab === "Executions" && (
          <section className="panel">
            <div className="workflow-bar">
              <div>
                <h2>Execution history</h2>
                <p>
                  {PREVIEW
                    ? "Saved in this browser."
                    : "Browser-managed runs stay in this tab. Server runs are saved in the workspace."}
                </p>
              </div>
              <button className="secondary" onClick={refresh}>
                <RefreshCw size={15} /> Refresh
              </button>
            </div>
            <div className="history">
              {history.map((r) => (
                <button
                  key={r.id}
                  disabled={!!locked}
                  onClick={() => {
                    setRun(r);
                    setResultId(Object.keys(r.agents).at(-1) ?? null);
                  }}
                >
                  <Activity size={18} />
                  <div>
                    <b>{r.workflow_name}</b>
                    <small>
                      {new Date(r.created * 1000).toLocaleString()} · {r.mode}
                    </small>
                  </div>
                  <span className={"status " + r.status}>
                    <i />
                    {r.status}
                  </span>
                  <ArrowUpRight size={16} />
                </button>
              ))}
              {!history.length && <p>No saved runs yet.</p>}
            </div>
          </section>
        )}
        {tab === "Memory" && (
          <section className="panel">
            <h2>Workspace memory</h2>
            <Library
              api={api}
              preview={PREVIEW}
              refresh={refresh}
              notify={setNotice}
            />
            <p>
              Enable memory on the workflow and allow memory_lookup on the
              agents that need it.
            </p>
            <input
              placeholder="Note title"
              maxLength={120}
              value={memTitle}
              onChange={(e) => setMemTitle(e.target.value)}
            />
            <textarea
              placeholder="Useful project context"
              maxLength={6000}
              value={memContent}
              onChange={(e) => setMemContent(e.target.value)}
            />
            <button
              className="primary"
              disabled={!memTitle.trim() || !memContent.trim()}
              onClick={addMemory}
            >
              <Plus size={16} /> Save memory
            </button>
            <div className="library-grid">
              {memory.map((m) => (
                <article className="library-card" key={m.id}>
                  <Database />
                  <h3>{m.title}</h3>
                  <p className="preserve">{m.content}</p>
                  <button
                    className="danger"
                    onClick={async () => {
                      try {
                        await api("memory/" + m.id, "DELETE");
                        await refresh();
                      } catch (e) {
                        notify(e);
                      }
                    }}
                  >
                    <Trash2 size={15} /> Delete
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}
        {tab === "Marketplace" && (
          <Market
            api={api}
            preview={PREVIEW}
            agents={nodes.map((n) => n.data.agent)}
            install={(a) => {
              edit(a);
              setTab("Workflow");
            }}
            locked={!!locked}
          />
        )}
        <div hidden={tab !== "Python lab"}>
          <Lab
            snippet={snippet}
            ask={() => {
              setTab("Command center");
              askScript((n) => n + 1);
              if (location.hash === "#python-lab") historyReplace();
            }}
          />
        </div>
        {tab === "Security" && (
          <section className="panel">
            <h2>Provider & tool permissions</h2>
            <p>
              {PREVIEW
                ? "Free cloud sends messages and enabled workflow inputs to Kilo and its providers. They may log your content. Local models run in this browser and can fetch model files from Hugging Face. Dictation may use a remote service."
                : "Keep credentials on the server. Use authenticated mode for private team deployments."}
            </p>
            <p>
              {cloudNotice} Cloud runs have no memory access or tool
              permissions.
            </p>
            <div className="library-grid">
              <article className="library-card">
                <ShieldCheck />
                <h3>{PREVIEW ? "Browser AI" : "NVIDIA NIM"}</h3>
                <p>
                  {PREVIEW
                    ? "No API key required"
                    : config?.configured
                      ? "Server key configured"
                      : "No server key configured"}
                </p>
                <p>{config?.model || "Backend unavailable"}</p>
              </article>
              <article className="library-card">
                <Zap />
                <h3>Calculator</h3>
                <p>
                  Server providers only. Bounded arithmetic without shell or
                  file access.
                </p>
              </article>
              <article className="library-card">
                <Database />
                <h3>Memory lookup</h3>
                <p>
                  Read-only authorized note search; opt-in per run and agent.
                </p>
              </article>
            </div>
          </section>
        )}
        {(tab === "Workflow" || tab === "Executions") && (
          <section className="panel results">
            <div className="paneltitle">
              <FileText size={17} /> Agent outputs{" "}
              {run && (
                <span className="tag">
                  {run.mode === "demo" ? "SIMULATION" : run.mode.toUpperCase()}
                </span>
              )}
            </div>
            {run ? (
              <>
                <p className="preserve">{run.task}</p>
                <div className="toolbar">
                  {!active(run) && (
                    <button
                      className="danger"
                      disabled={locked}
                      onClick={async () => {
                        if (
                          !window.confirm(
                            "Delete this execution and all its saved outputs? This cannot be undone. Saved workflows and notes will remain.",
                          )
                        )
                          return;
                        try {
                          await api("runs/" + run.id, "DELETE");
                          setRun(null);
                          setResultId(null);
                          await refresh();
                          setNotice("Execution deleted.");
                        } catch (error) {
                          notify(error);
                        }
                      }}
                    >
                      <Trash2 size={15} />
                      Delete run
                    </button>
                  )}
                  <button className="secondary" onClick={exportRun}>
                    Export report (.md)
                  </button>
                  {run.workflow && (
                    <button
                      className="secondary"
                      disabled={!!locked}
                      onClick={() => {
                        if (
                          run.workflow &&
                          window.confirm(
                            "Replace the current canvas with a copy of this run? Save any unsaved changes first.",
                          )
                        )
                          selectWorkflow({
                            ...run.workflow,
                            id: "wf-" + crypto.randomUUID(),
                            name: run.workflow.name.slice(0, 112) + " copy",
                            objective: run.task,
                          });
                      }}
                    >
                      Restore as copy
                    </button>
                  )}
                  <span>
                    {run.finished
                      ? Math.max(0, run.finished - run.created).toFixed(1) +
                        " s"
                      : run.status}
                  </span>
                </div>
                <div className="chips result-tabs">
                  {Object.entries(run.agents).map(([id, a]) => (
                    <button
                      key={id}
                      className={resultId === id ? "primary" : "secondary"}
                      onClick={() => setResultId(id)}
                    >
                      {a.name} · {a.status}
                    </button>
                  ))}
                </div>
                {chosen ? (
                  <>
                    {pythonBlocks(chosen.output).map((code, i) => (
                      <button
                        key={i}
                        className="secondary tolab"
                        onClick={() => openPython(code)}
                      >
                        Review in Python lab{i ? " · " + (i + 1) : ""}
                      </button>
                    ))}
                    <pre>
                      {chosen.output ||
                        (["interrupted", "skipped", "cancelled"].includes(
                          chosen.status,
                        )
                          ? "No output. This step was " + chosen.status + "."
                          : "Waiting for output…")}
                    </pre>
                  </>
                ) : (
                  <p>Select an agent to inspect its result.</p>
                )}
              </>
            ) : (
              <p>Results will appear here when agents complete.</p>
            )}
          </section>
        )}
        <footer>
          NeuralData AgentOS 5.0 <span>Review AI results before use</span>
        </footer>
      </main>
      {showStudio && (
        <div className="modal-bg">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Agent configuration"
          >
            <div className="paneltitle">
              <Bot size={19} />
              {draft.id ? "Edit agent" : "Create agent"}
              <button className="ghost" onClick={() => setShowStudio(false)}>
                <X size={20} />
              </button>
            </div>
            <label>Preset</label>
            <select
              value=""
              onChange={(e) => {
                const t = templates[Number(e.target.value)];
                if (t)
                  setDraft((d) => ({
                    ...d,
                    name: t[0],
                    role: t[1],
                    instruction: t[2],
                  }));
              }}
            >
              <option value="">Choose a preset</option>
              {templates.map((t, i) => (
                <option key={i} value={i}>
                  {t[0]}
                </option>
              ))}
            </select>
            <label>Name</label>
            <input
              maxLength={80}
              value={draft.name}
              onChange={(e) =>
                setDraft((d) => ({ ...d, name: e.target.value }))
              }
            />
            <label>Role</label>
            <input
              maxLength={120}
              value={draft.role}
              onChange={(e) =>
                setDraft((d) => ({ ...d, role: e.target.value }))
              }
            />
            <label>Instructions</label>
            <textarea
              maxLength={4000}
              value={draft.instruction}
              onChange={(e) =>
                setDraft((d) => ({ ...d, instruction: e.target.value }))
              }
            />
            <label>Tool permissions</label>
            {["calculator", "memory_lookup"].map((t) => (
              <label className="check" key={t}>
                <input
                  type="checkbox"
                  checked={draft.tools.includes(t)}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      tools: e.target.checked
                        ? [...d.tools, t]
                        : d.tools.filter((x) => x !== t),
                    }))
                  }
                />
                {t}
              </label>
            ))}
            {draftProblem && <p role="alert">{draftProblem}</p>}
            <button
              className="primary full"
              onClick={commit}
              disabled={!!draftProblem || locked}
            >
              <CheckCircle2 size={15} /> Apply changes
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
