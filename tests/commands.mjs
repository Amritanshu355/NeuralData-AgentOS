import {
  exportTeam,
  importTeam,
  change,
  parse,
  resolve,
  ripple,
  levels,
  template,
} from "../app/commands.ts";
import { localAnswer } from "../app/dialogue.ts";
import assert from "node:assert/strict";
const team = template("Data investigation");
const act = (s) => change(team, [parse(s)]).w;
assert.equal(
  parse("What if the Data Analyst goes offline?").agent,
  "Data Analyst",
);
assert.equal(ripple(team, "member1")[0].name, "Report Agent");
assert.equal(act("remove critic").agents.length, 3);
assert.equal(act("Add a Pricing Expert before Report Agent").edges.length, 7);
assert.equal(act("Rename Critic Agent to QA").agents[2].name, "QA");
assert.equal(
  act("Instruct Data Analyst: Use local figures").agents[1].instruction,
  "Use local figures",
);
assert.equal(act("Disconnect Critic Agent from Report Agent").edges.length, 2);
assert.equal(act("Set goal: Compare apples").objective, "Compare apples");
assert.throws(() => act("Connect Report Agent to Research Agent"), /cycle/);
assert.throws(() => act("Add Data Analyst"), /unique/);
assert.throws(() => resolve(team, "Agent"), /Several/);
assert.throws(() =>
  change(team, [parse("remove Critic Agent"), { action: "execute" }]),
);
assert.equal(team.agents.length, 4);
assert.match(localAnswer("Data Analyst", "Compare 120 to 84"), /-30.0%/);
assert.equal(levels(template("A or B", true)).length, 2);
team.agents[0].tools = ["calculator"];
const packet = exportTeam(team);
assert.ok(!packet.includes("calculator") && !packet.includes(team.objective));
const malicious = JSON.parse(packet);
malicious.agents[0].tools = ["memory_lookup"];
const copy = importTeam(JSON.stringify(malicious));
assert.deepEqual(copy.agents[0].tools, []);
assert.notEqual(copy.id, team.id);
assert.deepEqual(copy.edges, team.edges);
malicious.edges.push({ source: "decision", target: "member0" });
assert.throws(() => importTeam(JSON.stringify(malicious)), /cycle/);
console.log("All command and team exchange checks passed");
