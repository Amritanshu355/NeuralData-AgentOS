// With both servers running: node tests/smoke-api.mjs
import assert from "node:assert/strict";
const base = "http://localhost:3000/api/agentos/";
const req = async (path, method = "GET", body) => {
  const r = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const v = await r.json();
  assert.ok(r.ok, JSON.stringify(v));
  return v;
};
assert.equal((await req("config")).provider, "NVIDIA NIM");
const workflow = {
  id: "smoke-test",
  name: "Smoke test",
  agents: [
    { id: "a", name: "A", role: "test" },
    { id: "b", name: "B", role: "test" },
    { id: "c", name: "C", role: "test" },
  ],
  edges: [
    { source: "a", target: "c" },
    { source: "b", target: "c" },
  ],
};
await req("workflows/smoke-test", "PUT", workflow);
let run = await req("runs", "POST", {
  workflow,
  task: "Test execution",
  mode: "demo",
});
for (let i = 0; i < 40 && ["queued", "running"].includes(run.status); i++) {
  await new Promise((r) => setTimeout(r, 250));
  run = await req("runs/" + run.id);
}
assert.equal(run.status, "completed");
assert.ok(
  run.agents.c.output.includes("A (a)") &&
    run.agents.c.output.includes("B (b)"),
);
await req("runs/" + run.id, "DELETE");
assert.ok(!(await req("runs")).some((item) => item.id === run.id));
await req("workflows/smoke-test", "DELETE");
console.log(
  "PASS: Next.js proxy, FastAPI workflow save, graph execution and result retrieval.",
);
