import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { pythonBlocks } from "../app/blocks.ts";
const fence = "```";
assert.deepEqual(pythonBlocks(fence + "python\nprint(1)\n" + fence), [
  "print(1)",
]);
assert.deepEqual(
  pythonBlocks("before\r\n" + fence + "py\r\nprint(2)\r\n" + fence + "\r\n"),
  ["print(2)"],
);
assert.deepEqual(pythonBlocks(fence + "python\nprint(1)"), []);
assert.deepEqual(pythonBlocks(fence + "js\nalert(1)\n" + fence), []);
assert.deepEqual(
  pythonBlocks(fence + "python\n" + "x".repeat(16001) + "\n" + fence),
  [],
);
const contents = readFileSync("public/python/runner.js", "utf8");
const wrapper = contents
  .split("py.runPythonAsync(`")[1]
  .split("`);")[0]
  .replaceAll("\\\\", "\\");
assert.ok(wrapper.includes("_execute(_source)"));
// Exercise only fixed fixtures from this test. No runtime server ever executes visitor code.
function evaluate(code) {
  const py = spawnSync(
    process.env.PYTHON || "python",
    [
      "-I",
      "-c",
      "_source=" +
        JSON.stringify(code) +
        "\n" +
        wrapper.replace("\n_execute(_source)", "\nprint(_execute(_source))"),
    ],
    { encoding: "utf8", timeout: 4000 },
  );
  assert.equal(py.status, 0, py.stderr);
  return JSON.parse(py.stdout);
}
assert.equal(
  evaluate("from statistics import mean\nprint(mean([2,6]))").output,
  "4\n",
);
assert.match(
  evaluate("print(5 / 0)").output,
  /main.py[\s\S]*ZeroDivisionError/,
);
assert.match(evaluate("print(").output, /SyntaxError/);
assert.equal(evaluate("raise SystemExit(0)").phase, "done");
assert.match(evaluate('print("x"*20000)').output, /Output clipped/);
console.log(
  "PASS - Python block extraction, error lines, syntax errors, exit codes and output limits.",
);
