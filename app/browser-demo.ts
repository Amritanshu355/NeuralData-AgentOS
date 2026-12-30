import {
  generate,
  browserMode,
  isCloud,
  publicInput,
  stopGeneration,
  localModels,
  readStatus,
} from "./device";
import { localAnswer } from "./dialogue";
// Schedule the graph locally with the selected inference provider. Legacy demo runs are available only by explicit selection.
type Agent = {
  id: string;
  name: string;
  role: string;
  instruction: string;
  tools: string[];
};
type Workflow = {
  id: string;
  name: string;
  agents: Agent[];
  edges: { source: string; target: string }[];
};
type State = { name: string; status: string; output: string; tokens: number };
type Run = {
  workflow?: Workflow;
  id: string;
  workflow_name: string;
  task: string;
  mode: string;
  status: string;
  created: number;
  finished: number | null;
  events: { at: number; message: string; agent?: string }[];
  agents: Record<string, State>;
};
type Note = { id: number; title: string; content: string };
const standalone = process.env.NEXT_PUBLIC_NEURALDATA_PREVIEW === "true";
let transient: Run[] = [];
let volatileRuns: Run[] | undefined;
const PREFIX = "neuraldata-demo-v2:";
function read<T>(key: string, fallback: T): T {
  if (key === "runs" && volatileRuns) return structuredClone(volatileRuns) as T;
  if (!standalone && key === "runs") return structuredClone(transient) as T;
  try {
    const data = JSON.parse(localStorage.getItem(PREFIX + key) || "null");
    return Array.isArray(data)
      ? (data.filter(
          (item) =>
            item &&
            typeof item === "object" &&
            (key !== "runs" || (item.agents && Array.isArray(item.events))) &&
            (key !== "workflows" ||
              (Array.isArray(item.agents) && Array.isArray(item.edges))),
        ) as T)
      : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  if (!standalone && key === "runs") {
    transient = structuredClone(value as Run[]);
    return;
  }
  if (key === "runs") {
    const rows = (value as Run[]).slice();
    if (rows.length === 0) {
      localStorage.removeItem(PREFIX + key);
      volatileRuns = undefined;
      return;
    }
    while (rows.length > 0) {
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify(rows));
        volatileRuns = undefined;
        return;
      } catch {
        rows.pop();
      }
    }
    volatileRuns = structuredClone((value as Run[]).slice(0, 50));
    const latest = volatileRuns[0];
    if (
      latest &&
      !latest.events.some((e) => e.message.startsWith("Storage full"))
    )
      latest.events.push({
        at: Date.now() / 1000,
        message: "Storage full or disabled. Export this run before closing.",
      });
    return;
  }
  localStorage.setItem(PREFIX + key, JSON.stringify(value));
}
const now = () => Date.now() / 1000;
const sleep = (n: number) => new Promise((r) => setTimeout(r, n));
const isActive = (r: Run) => ["running", "queued"].includes(r.status);
// Live checkpoints stay visible to other tabs. Only recover a stale checkpoint
// after acquiring its per-run Web Lock. The browser releases it on reload.
const owned = new Set<string>();
const lockName = (id: string) => PREFIX + "run:" + id;
async function recover() {
  if (!standalone) return;
  for (const row of read<Run[]>("runs", []).filter(isActive)) {
    if (owned.has(row.id)) continue;
    const interrupt = () => {
      const r = read<Run[]>("runs", []).find((other) => other.id === row.id);
      if (!r || !isActive(r)) return;
      r.status = "interrupted";
      r.finished = now();
      for (const a of Object.values(r.agents))
        if (["queued", "running"].includes(a.status)) a.status = "interrupted";
      update(
        r,
        "The original tab closed or reloaded. Restore a copy to run again.",
      );
    };
    if (navigator.locks)
      await navigator.locks.request(
        lockName(row.id),
        { ifAvailable: true },
        (lock) => {
          if (lock) interrupt();
        },
      );
    else if (now() - row.created > 3600) interrupt();
  }
}

function startJob(r: Run, work: () => Promise<void>) {
  return new Promise<void>((resolve, reject) => {
    const start = async () => {
      owned.add(r.id);
      try {
        update(r, "Run queued");
        resolve();
        await work();
      } finally {
        owned.delete(r.id);
      }
    };
    (standalone && navigator.locks
      ? navigator.locks.request(lockName(r.id), start)
      : start()
    ).catch(reject);
  });
}
function update(run: Run, message: string, agent?: string) {
  run.events.push({ at: now(), message, agent });
  write(
    "runs",
    [run, ...read<Run[]>("runs", []).filter((r) => r.id !== run.id)].slice(
      0,
      50,
    ),
  );
}
function validate(w: Workflow) {
  if (
    !w.name.trim() ||
    w.name.length > 120 ||
    !w.agents.length ||
    w.agents.length > 24
  )
    throw Error("Workflow needs a name and 1–24 agents.");
  if (w.edges.length > 120) throw Error("Use at most 120 connections.");
  if (
    new Set(w.edges.map((e) => JSON.stringify([e.source, e.target]))).size !==
    w.edges.length
  )
    throw Error("Duplicate connection.");
  const ids = new Set(w.agents.map((a) => a.id));
  if (ids.size !== w.agents.length) throw Error("Duplicate agent IDs.");
  const deps = new Map(w.agents.map((a) => [a.id, new Set<string>()]));
  w.edges.forEach((e) => {
    if (!ids.has(e.source) || !ids.has(e.target)) throw Error("Invalid edge.");
    deps.get(e.target)!.add(e.source);
  });
  const copy = new Map([...deps].map(([k, v]) => [k, new Set(v)]));
  while (copy.size) {
    const ready = [...copy].filter(([, v]) => !v.size).map(([k]) => k);
    if (!ready.length) throw Error("Workflow contains a cycle.");
    ready.forEach((k) => copy.delete(k));
    copy.forEach((v) => ready.forEach((k) => v.delete(k)));
  }
  return deps;
}
const cancelled = new Set<string>();
async function simulate(w: Workflow, run: Run, includeMemory: boolean) {
  const deps = validate(w);
  run.status = "running";
  update(run, "Simulation started");
  const pending = new Set(w.agents.map((a) => a.id));
  const inflight = new Map<string, Promise<void>>();
  while ((pending.size || inflight.size) && !cancelled.has(run.id)) {
    for (const id of [...pending]) {
      if (inflight.size >= 4) break;
      const parents = [...deps.get(id)!];
      if (!parents.every((p) => run.agents[p].status === "completed")) continue;
      pending.delete(id);
      const a = w.agents.find((x) => x.id === id)!;
      const state = run.agents[id];
      state.status = "running";
      update(run, a.name + " started", id);
      const promise = (async () => {
        await sleep(900);
        if (cancelled.has(run.id)) return;
        state.status = "completed";
        const notes =
          includeMemory && a.tools.includes("memory_lookup")
            ? read<Note[]>("memory", [])
                .filter((m) =>
                  run.task
                    .toLowerCase()
                    .split(/\s+/)
                    .some(
                      (t) =>
                        t.length > 2 &&
                        (m.title + " " + m.content).toLowerCase().includes(t),
                    ),
                )
                .slice(0, 5)
            : [];
        state.output =
          "[Local simulation]\n" +
          localAnswer(a.name, run.task) +
          "\n\nInputs · " +
          (parents.map((p) => run.agents[p].name).join(", ") || "Objective") +
          "\nMatching notes · " +
          notes.length;
        update(run, a.name + " completed", id);
      })().finally(() => inflight.delete(id));
      inflight.set(id, promise);
    }
    if (inflight.size) await Promise.race(inflight.values());
    else break;
  }
  if (cancelled.has(run.id)) {
    await Promise.all(inflight.values());
    cancelled.delete(run.id);
    return;
  }
  run.status = "completed";
  run.finished = now();
  update(run, "Run completed");
}
async function execute(
  w: Workflow,
  r: Run,
  notes: Note[],
  revise: boolean,
  parallel = false,
) {
  const deps = validate(w);
  r.status = "running";
  const remote = isCloud(r.mode);
  update(
    r,
    localModels[r.mode] +
      (remote ? " · free cloud run started" : " · on-device run started"),
  );
  const pending = new Set(w.agents.map((a) => a.id));
  const width = remote && parallel ? 2 : 1;
  const batch = width > 1 ? r.id : undefined;
  if (batch) update(r, "Parallel execution · up to 2 independent agents");
  async function work(agent: Agent) {
    const a = r.agents[agent.id];
    const parents = [...deps.get(agent.id)!].map((id) => r.agents[id]);
    const sources = parents
      .map(
        (a) =>
          a.name +
          ": " +
          a.output.slice(
            0,
            Math.floor((remote ? 9000 : 1600) / Math.max(1, parents.length)),
          ),
      )
      .join("\n");
    const memory = agent.tools.includes("memory_lookup")
      ? notes
          .filter((note) =>
            r.task
              .toLowerCase()
              .split(/\s+/)
              .some(
                (t) =>
                  t.length > 3 &&
                  (note.title + " " + note.content).toLowerCase().includes(t),
              ),
          )
          .slice(0, 2)
          .map((note) => note.content.slice(0, 280))
          .join("\n")
      : "";
    a.status = "running";
    update(
      r,
      agent.name +
        " started" +
        (sources
          ? " · inputs from " + parents.map((p) => p.name).join(", ")
          : "") +
        (memory ? " · using memory" : ""),
      agent.id,
    );
    const prompt =
      "Task: " +
      r.task.slice(0, remote ? 12000 : 1600) +
      (sources ? "\nTeam notes:\n" + sources : "") +
      (memory ? "\nReference notes: " + memory : "") +
      "\n" +
      agent.instruction.slice(0, remote ? 4000 : 480) +
      " Give a concise answer.";
    const system = {
      role: "system",
      content:
        "You are " +
        agent.name +
        ", a " +
        agent.role +
        ". Do not invent data or claim external actions.",
    };
    const isFinal = !w.edges.some((e) => e.source === agent.id);
    const output = await generate(
      r.mode,
      [system, { role: "user", content: prompt }],
      agent.name,
      remote ? (isFinal ? 4096 : 2048) : isFinal ? 180 : 90,
      batch,
    );
    if (cancelled.has(r.id)) return;
    if (output.model) update(r, agent.name + " · " + output.model, agent.id);
    a.output = output.text;
    a.tokens = output.count;
    if (revise && isFinal) {
      update(r, agent.name + " reviewing draft", agent.id);
      const next = await generate(
        r.mode,
        [
          system,
          { role: "user", content: prompt },
          { role: "assistant", content: a.output },
          {
            role: "user",
            content:
              "Check for unsupported claims and rewrite the answer more clearly.",
          },
        ],
        agent.name,
        remote ? 4096 : 180,
        batch,
      );
      a.output = next.text;
      a.tokens += next.count;
    }
    if (cancelled.has(r.id)) return;
    a.status = "completed";
    update(r, agent.name + " completed", agent.id);
  }
  const running = new Map<string, Promise<void>>();
  try {
    while (pending.size || running.size) {
      if (cancelled.has(r.id)) {
        await Promise.allSettled(running.values());
        return;
      }
      let skipped = false;
      for (const agent of w.agents) {
        if (!pending.has(agent.id)) continue;
        const parents = [...deps.get(agent.id)!].map(
          (id) => r.agents[id].status,
        );
        if (parents.some((s) => s === "failed" || s === "skipped")) {
          pending.delete(agent.id);
          r.agents[agent.id].status = "skipped";
          update(r, agent.name + " skipped because an input failed", agent.id);
          skipped = true;
          continue;
        }
        if (running.size >= width || !parents.every((s) => s === "completed"))
          continue;
        pending.delete(agent.id);
        const step = work(agent)
          .catch((error) => {
            if (cancelled.has(r.id)) return;
            const state = r.agents[agent.id];
            state.status = "failed";
            state.output =
              error instanceof Error ? error.message : "Inference failed";
            update(r, agent.name + " · " + state.output, agent.id);
          })
          .finally(() => running.delete(agent.id));
        running.set(agent.id, step);
      }
      if (running.size) await Promise.race(running.values());
      else if (pending.size && !skipped) throw Error("No executable agent.");
    }
    if (cancelled.has(r.id)) return;
    const states = Object.values(r.agents);
    r.status = states.every((a) => a.status === "completed")
      ? "completed"
      : states.some((a) => a.status === "completed")
        ? "partial"
        : "failed";
    r.finished = now();
    const failure = states.find((a) => a.status === "failed");
    update(
      r,
      failure ? failure.name + " · " + failure.output : "Run completed",
    );
  } catch (error) {
    if (cancelled.has(r.id)) return;
    const reason = error instanceof Error ? error.message : "Inference failed";
    for (const a of Object.values(r.agents)) {
      if (a.status === "running") {
        a.status = "failed";
        a.output = reason;
      }
      if (a.status === "queued") a.status = "skipped";
    }
    r.status = "failed";
    r.finished = now();
    update(r, reason);
  } finally {
    cancelled.delete(r.id);
  }
}
export async function browserApi<T>(
  path: string,
  method: string,
  body?: unknown,
): Promise<T> {
  if (path.split("/")[0] === "runs") await recover();
  const parts = path.split("/"),
    key = parts[1];
  const w = read<Workflow[]>("workflows", []),
    runs = read<Run[]>("runs", []),
    notes = read<Note[]>("memory", []);
  const b = body as {
    workflow: Workflow;
    task: string;
    mode: string;
    use_memory: boolean;
    revise: boolean;
    parallel?: boolean;
    notes?: Note[];
    title: string;
    content: string;
  };
  let result: unknown;
  if (path === "config")
    result = {
      configured: false,
      model: "Kilo free gateway or local inference",
      providers: [],
      concurrency: 1,
    };
  else if (parts[0] === "workflows") {
    if (method === "GET") result = w;
    else if (method === "PUT") {
      const workflow = body as Workflow;
      validate(workflow);
      write("workflows", [workflow, ...w.filter((x) => x.id !== key)]);
      result = workflow;
    }
  } else if (parts[0] === "runs") {
    if (method === "GET") result = key ? runs.find((x) => x.id === key) : runs;
    else if (method === "DELETE" && key) {
      const target = runs.find((r) => r.id === key);
      if (!target || isActive(target)) throw Error("Select a finished run.");
      write(
        "runs",
        runs.filter((r) => r.id !== key),
      );
      result = { deleted: true };
    } else if (parts[2] === "cancel") {
      const r = runs.find((x) => x.id === key);
      if (!r || !isActive(r)) throw Error("Run is not active.");
      if (!owned.has(r.id))
        throw Error("Cancel this run in the tab that started it.");
      cancelled.add(r.id);
      if (browserMode(r.mode)) stopGeneration();
      r.status = "cancelled";
      r.finished = now();
      Object.values(r.agents).forEach((a) => {
        if (["queued", "running"].includes(a.status)) a.status = "cancelled";
      });
      update(r, "Run cancelled");
      result = r;
    } else if (method === "POST") {
      validate(b.workflow);
      if (isCloud(b.mode)) {
        if (b.use_memory)
          throw Error("Memory is disabled for free cloud runs.");
        publicInput(b.task);
        for (const a of b.workflow.agents)
          publicInput([a.name, a.role, a.instruction].join(" "));
      }
      if (!browserMode(b.mode) && b.mode !== "demo")
        throw Error("Choose an available model.");
      if (readStatus().running || runs.some(isActive))
        throw Error("Wait for the current generation.");
      if (b.task.trim().length < 3) throw Error("Enter an objective.");
      if (runs.filter(isActive).length >= 2)
        throw Error("Too many active runs.");
      const r: Run = {
        workflow: b.workflow,
        id: "device-" + crypto.randomUUID(),
        workflow_name: b.workflow.name,
        task: b.task,
        mode: b.mode,
        status: "queued",
        created: now(),
        finished: null,
        events: [],
        agents: Object.fromEntries(
          b.workflow.agents.map((a) => [
            a.id,
            { name: a.name, status: "queued", output: "", tokens: 0 },
          ]),
        ),
      };
      await startJob(r, () =>
        browserMode(b.mode)
          ? execute(
              b.workflow,
              r,
              b.use_memory ? (standalone ? notes : b.notes || []) : [],
              b.revise,
              b.parallel,
            )
          : simulate(b.workflow, r, b.use_memory),
      );
      result = structuredClone(r);
    }
  } else if (parts[0] === "memory") {
    if (method === "GET") result = notes;
    else if (method === "POST") {
      if (!b.title.trim() || !b.content.trim())
        throw Error("Enter title and content.");
      const id = Date.now();
      write("memory", [{ id, title: b.title, content: b.content }, ...notes]);
      result = { id };
    } else if (method === "DELETE") {
      write(
        "memory",
        notes.filter((n) => String(n.id) !== key),
      );
      result = { deleted: true };
    }
  }
  if (result === undefined) throw Error("Not found.");
  return result as T;
}
