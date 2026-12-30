import { build } from "esbuild";
import assert from "node:assert/strict";
const result = await build({
  entryPoints: ["app/browser-demo.ts"],
  bundle: true,
  format: "esm",
  write: false,
  define: { "process.env.NEXT_PUBLIC_NEURALDATA_PREVIEW": '"true"' },
});
const load = async (id) =>
  (
    await import(
      "data:text/javascript;base64," +
        Buffer.from(result.outputFiles[0].contents).toString("base64") +
        "#" +
        id
    )
  ).browserApi;
const db = new Map(),
  locks = new Set();
globalThis.localStorage = {
  getItem: (k) => db.get(k),
  setItem: (k, v) => db.set(k, v),
};
Object.defineProperty(navigator, "locks", {
  value: {
    async request(key, opts, callback) {
      if (!callback) callback = opts;
      if (locks.has(key)) return callback(null);
      locks.add(key);
      try {
        return await callback({ name: key });
      } finally {
        locks.delete(key);
      }
    },
  },
});
const first = await load(1),
  second = await load(2);
let release;
const pause = new Promise((resolve) => (release = resolve));
const prompts = [];
globalThis.fetch = async (url, opts) => {
  const { messages } = JSON.parse(opts.body);
  prompts.push(messages.at(-1).content);
  await pause;
  return new Response(
    "data: " +
      JSON.stringify({
        choices: [{ delta: { content: "Reply" + prompts.length } }],
      }) +
      "\n\ndata: [DONE]\n",
  );
};
const args = {
  task: "Test task",
  mode: "lightning",
  workflow: {
    name: "Review",
    agents: ["a", "b", "c"].map((id) => ({
      id,
      name: id,
      role: id,
      instruction: "check",
      tools: ["memory_lookup"],
    })),
    edges: [
      { source: "a", target: "c" },
      { source: "b", target: "c" },
    ],
  },
};
await assert.rejects(
  first("runs", "POST", { ...args, use_memory: true }),
  /Memory is disabled/,
);
assert.equal(prompts.length, 0);
const run = await first("runs", "POST", args);
assert.equal((await second("runs/" + run.id, "GET")).status, "running");
await assert.rejects(
  second("runs/" + run.id + "/cancel", "POST"),
  /tab that started/,
);
release();
await new Promise((resolve) => setImmediate(resolve));
const done = await second("runs/" + run.id, "GET");
assert.equal(done.status, "completed");
assert.equal(prompts.length, 3);
assert.ok(prompts[2].includes("Reply1") && prompts[2].includes("Reply2"));
assert.equal(done.agents.c.output, "Reply3");
const rows = JSON.parse(db.get("neuraldata-demo-v2:runs"));
rows[0].status = "running";
db.set("neuraldata-demo-v2:runs", JSON.stringify(rows));
assert.equal((await second("runs", "GET"))[0].status, "interrupted");
console.log(
  "PASS - graph input routing, cloud memory exclusion, cross-tab checkpoints, cancellation ownership and stale run recovery.",
);

// Two branches should actually overlap and their child must wait for both.
const stream = (text) =>
  new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta: { content: text } }] }) +
      "\n\ndata: [DONE]\n",
  );
const tick = () => new Promise((resolve) => setImmediate(resolve));
let finishA, finishB;
const calls = [];
globalThis.fetch = async (url, { body }) => {
  const p = JSON.parse(body).messages.at(-1).content;
  calls.push(p);
  if (calls.length === 1)
    return new Promise((r) => (finishA = () => r(stream("first"))));
  if (calls.length === 2)
    return new Promise((r) => (finishB = () => r(stream("second"))));
  return stream("merged");
};
const concurrent = await first("runs", "POST", { ...args, parallel: true });
assert.equal(calls.length, 2);
finishB();
await tick();
assert.equal(calls.length, 2);
finishA();
await tick();
assert.equal(calls.length, 3);
assert.match(calls[2], /first/);
assert.match(calls[2], /second/);
assert.equal((await first("runs/" + concurrent.id, "GET")).status, "completed");
let i = 0;
globalThis.fetch = async () =>
  ++i === 1 ? new Response("bad", { status: 503 }) : stream("independent");
const partial = await first("runs", "POST", { ...args, parallel: true });
await tick();
const failed = await first("runs/" + partial.id, "GET");
assert.equal(failed.status, "partial");
assert.equal(failed.agents.a.status, "failed");
assert.equal(failed.agents.b.output, "independent");
assert.equal(failed.agents.c.status, "skipped");
assert.equal(i, 2);
let aborts = 0;
globalThis.fetch = async (url, { signal }) =>
  new Promise((_, reject) =>
    signal.addEventListener("abort", () => {
      aborts++;
      reject(new Error("cancel"));
    }),
  );
const cancel = await first("runs", "POST", { ...args, parallel: true });
await first("runs/" + cancel.id + "/cancel", "POST");
await tick();
assert.equal(aborts, 2);
assert.equal((await first("runs/" + cancel.id, "GET")).status, "cancelled");
await assert.rejects(
  first("runs", "POST", {
    ...args,
    workflow: {
      ...args.workflow,
      edges: Array(2).fill(args.workflow.edges[0]),
    },
  }),
  /Duplicate connection/,
);
await first("runs/" + cancel.id, "DELETE");
await assert.rejects(first("runs/" + cancel.id, "GET"), /Not found/);
const save = globalThis.localStorage.setItem;
globalThis.localStorage.setItem = () => {
  throw new Error("Quota exceeded");
};
globalThis.fetch = async () => stream("in memory");
const backup = await first("runs", "POST", args);
await tick();
const local = await first("runs/" + backup.id, "GET");
assert.equal(local.status, "completed");
assert.ok(local.events.some((e) => e.message.startsWith("Storage full")));
globalThis.localStorage.setItem = save;
console.log(
  "PASS - parallel requests, dependency join, failure isolation, cancellation, duplicate links, browser storage fallback.",
);
