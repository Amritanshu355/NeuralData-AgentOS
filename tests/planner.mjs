import assert from "node:assert/strict";
import { stages } from "../app/planner.ts";
const edges = [
  { source: "a", target: "c" },
  { source: "b", target: "c" },
];
assert.deepEqual(stages(["a", "b", "c"], edges), [["a", "b"], ["c"]]);
assert.throws(
  () => stages(["a", "b", "c"], edges.concat({ source: "c", target: "a" })),
  /cycle/,
);
assert.throws(() => stages(["a"], edges), /Unknown/);
console.log("Planner checks passed");
