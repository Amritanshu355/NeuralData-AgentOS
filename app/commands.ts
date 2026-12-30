export type Specialist = {
  id: string;
  name: string;
  role: string;
  instruction: string;
  tools: string[];
  x: number;
  y: number;
};
export type Team = {
  id: string;
  name: string;
  objective?: string;
  agents: Specialist[];
  edges: { source: string; target: string }[];
};
export type Op = {
  action: string;
  agent?: string;
  value?: string;
  role?: string;
};
export const examples = [
  "What if the Data Analyst goes offline?",
  "Add a Pricing Expert before Report Agent",
  "Rename Critic Agent to Quality Lead",
  "Instruct Research Agent: Compare two customer segments.",
  "Connect Research Agent to Data Analyst",
  "Disconnect Research Agent from Data Analyst",
  "Remove Critic Agent",
  "Set goal: Compare sales of 120, 105 and 84 units.",
  "Debate: Should we launch a subscription?",
  "Build a team for testing an app",
  "@Data Analyst Compare 120 to 84",
  "Fork as Alternate strategy",
  "Export team",
  "Import team",
  "Run workflow",
  "Status",
  "Show results",
  "Cancel run",
  "Save workflow",
  "Undo",
  "Redo",
  "Export report",
  "Open Python lab",
];
const clean = (s: string) =>
  s
    .trim()
    .replace(/^@/, "")
    .replace(/[?.!]+$/, "")
    .trim()
    .toLowerCase();
export function resolve(team: Team, text: string) {
  const q = clean(text);
  if (!q) throw Error("Include an agent name.");
  const hits = team.agents.filter((a) =>
    [a.id, a.name].some((k) => clean(k) === q),
  );
  const matches = hits.length
    ? hits
    : team.agents.filter((a) => clean(a.name).includes(q));
  if (matches.length !== 1)
    throw Error(
      matches.length
        ? "Several agents match. Use a full name or ID."
        : "I couldn't match “" + text + "”. Type team to see names.",
    );
  return matches[0];
}
export function ripple(team: Team, id: string) {
  const blocked = new Set([id]);
  for (let i = 0; i < team.agents.length; i++)
    for (const e of team.edges)
      if (blocked.has(e.source)) blocked.add(e.target);
  return team.agents.filter((a) => blocked.has(a.id) && a.id !== id);
}
export function levels(w: Team) {
  const ids = new Set(w.agents.map((a) => a.id));
  if (
    ids.size !== w.agents.length ||
    !ids.size ||
    ids.size > 24 ||
    w.edges.length > 120
  )
    throw Error("Use 1–24 unique agents and up to 120 links.");
  const done = new Set<string>(),
    layers: string[][] = [];
  for (const e of w.edges)
    if (!ids.has(e.source) || !ids.has(e.target))
      throw Error("Missing endpoint.");
  while (done.size < ids.size) {
    const next = [...ids].filter(
      (id) =>
        !done.has(id) &&
        w.edges.every((e) => e.target !== id || done.has(e.source)),
    );
    if (!next.length)
      throw Error("That would create a cycle. Try reversing the connection.");
    layers.push(next);
    next.forEach((id) => done.add(id));
  }
  return layers;
}
export function layout(w: Team) {
  const layers = levels(w);
  layers.forEach((l, i) =>
    l.forEach((id, j) => {
      const a = w.agents.find((a) => a.id === id)!;
      a.x = 310 + (j - (l.length - 1) / 2) * 284;
      a.y = i * 170 + 25;
    }),
  );
  return w;
}
export function change(original: Team, ops: Op[]) {
  if (!ops.length || ops.length > 10)
    throw Error("Choose between one and ten edits.");
  const w = structuredClone(original),
    notes: string[] = [];
  for (const op of ops) {
    const value = op.value?.trim() || "",
      name = op.agent?.trim() || "";
    const unique = (s: string) => {
      if (
        !s ||
        s.length > 80 ||
        w.agents.some((a) => [clean(a.name), clean(a.id)].includes(clean(s)))
      )
        throw Error("Choose a unique name up to 80 characters.");
    };
    if (op.action === "goal") {
      if (value.length < 3 || value.length > 12000)
        throw Error("Use a goal of 3–12,000 characters.");
      w.objective = value;
      notes.push("New objective · " + value);
      continue;
    }
    if (op.action === "add") {
      unique(name);
      const target = value ? resolve(w, value) : undefined;
      const id = "agent-" + crypto.randomUUID();
      const role = (op.role || name).slice(0, 120);
      w.agents.push({
        id,
        name,
        role,
        instruction:
          "Contribute as " +
          role +
          ". Explain your evidence, assumptions and recommended next action.",
        tools: [],
        x: 0,
        y: 0,
      });
      if (target) {
        const sources = w.edges
          .filter((e) => e.target === target.id)
          .map((e) => e.source);
        // A parallel reviewer reads the same inputs without removing the original evidence routes.
        for (const source of sources) w.edges.push({ source, target: id });
        w.edges.push({ source: id, target: target.id });
      }
      notes.push(
        "Add " +
          name +
          " · " +
          role +
          (target
            ? " → " + target.name + " (also reads its existing inputs)"
            : " as an independent agent") +
          " · no tools",
      );
      continue;
    }
    const a = resolve(w, name);
    switch (op.action) {
      case "remove": {
        const links = w.edges.filter(
          (e) => e.source === a.id || e.target === a.id,
        );
        w.agents = w.agents.filter((n) => n !== a);
        w.edges = w.edges.filter((e) => !links.includes(e));
        notes.push(
          "Remove " +
            a.name +
            " and " +
            links.length +
            " links. Affected downstream: " +
            (ripple(original, a.id)
              .map((x) => x.name)
              .join(", ") || "none"),
        );
        break;
      }
      case "rename":
        unique(value);
        notes.push(a.name + " → " + value);
        a.name = value;
        break;
      case "instruct":
        if (!value || value.length > 4000)
          throw Error("Use 1–4,000 characters.");
        a.instruction = value;
        notes.push("Replace instructions for " + a.name + "\n" + value);
        break;
      case "connect":
      case "disconnect": {
        const b = resolve(w, value),
          link = w.edges.find((e) => e.source === a.id && e.target === b.id);
        if (op.action === "connect") {
          if (link) throw Error("These agents are already connected.");
          w.edges.push({ source: a.id, target: b.id });
        } else {
          if (!link) throw Error("No matching link.");
          w.edges = w.edges.filter((e) => e !== link);
        }
        notes.push(
          (op.action === "connect" ? "Connect " : "Disconnect ") +
            a.name +
            " → " +
            b.name,
        );
        break;
      }
      default:
        throw Error("Unsupported edit. No changes applied.");
    }
  }
  levels(w);
  if (
    ops.some((op) =>
      ["add", "connect", "disconnect", "remove"].includes(op.action),
    )
  )
    layout(w);
  return { w, notes };
}
export function parse(text: string): Op | undefined {
  const s = text
    .trim()
    .replace(/^please\s+/i, "")
    .replace(/[.?!]+$/, "")
    .trim();
  let m = s.match(
    /^(?:what if|simulate failure of)\s+(.+?)(?:\s+(?:goes offline|fails|is down|is offline|stops working))?$/i,
  );
  if (m)
    return { action: "whatif", agent: m[1].replace(/^(the|we remove) /i, "") };
  m = s.match(
    /^(add|create|hire)\s+(?:(?:a|an)\s+)?(.+?)(?:\s+before\s+(.+))?$/i,
  );
  if (m && !/^(a )?team\b/i.test(m[2]))
    return { action: "add", agent: m[2], value: m[3] };
  m = s.match(/^(connect|disconnect|rename) (.+?) (?:to|from|->|→) (.+)$/i);
  if (m) return { action: m[1].toLowerCase(), agent: m[2], value: m[3] };
  m = s.match(/^(?:remove|delete) (.+)$/i);
  if (m) return { action: "remove", agent: m[1] };
  m = s.match(/^(?:instruct|update instructions for) (.+?):\s*(.+)$/is);
  if (m) return { action: "instruct", agent: m[1], value: m[2] };
  m = s.match(
    /^(?:set (?:the )?(?:goal|objective)|goal|task|objective)\s*:?\s+(.+)/is,
  );
  if (m) return { action: "goal", value: m[1] };
}
export function template(goal: string, debate = false) {
  const roles = debate
    ? [
        ["Advocate", "Make the strongest case for the proposal."],
        ["Skeptic", "Find counterexamples and reasons to decline."],
        [
          "Experiment designer",
          "Propose a low-cost reversible test with a stop rule.",
        ],
      ]
    : /app|software|code|python|test/i.test(goal)
      ? [
          ["Architect", "Define interfaces and constraints."],
          ["QA engineer", "Find edge cases and propose tests."],
          ["Developer", "Propose implementation steps."],
        ]
      : [
          ["Research Agent", "Map evidence and unknowns."],
          ["Data Analyst", "Check calculations and assumptions."],
          ["Critic Agent", "Propose an alternative explanation."],
        ];
  const workers = roles.map((r, i) => ({
    id: "member" + i,
    name: r[0],
    role: r[0],
    instruction: r[1],
    x: 0,
    y: 0,
    tools: [],
  }));
  const end = {
    id: "decision",
    name: debate ? "Decision editor" : "Report Agent",
    role: "Reporting",
    instruction: debate
      ? "Compare competing claims. Give a decision, dissent, uncertainty and the cheapest test that could reverse it."
      : "Summarize findings and recommendations.",
    x: 0,
    y: 0,
    tools: [],
  };
  return layout({
    id: "wf-" + crypto.randomUUID(),
    name: debate ? "Decision room" : "Custom team",
    objective: goal,
    agents: [...workers, end],
    edges: workers.map((a) => ({ source: a.id, target: end.id })),
  });
}

// Exchange only a reusable graph. Never inherit tool grants, run data or storage IDs.
export function exportTeam(team: Team) {
  levels(team);
  return JSON.stringify(
    {
      format: "neuraldata/team-1",
      name: team.name,
      agents: team.agents.map(({ id, name, role, instruction }) => ({
        id,
        name,
        role,
        instruction,
      })),
      edges: team.edges.map(({ source, target }) => ({ source, target })),
    },
    null,
    2,
  );
}
export function importTeam(raw: string): Team {
  if (raw.length > 200000) throw Error("This team file is too large.");
  const obj = JSON.parse(raw);
  if (
    obj?.format !== "neuraldata/team-1" ||
    !Array.isArray(obj.agents) ||
    !Array.isArray(obj.edges) ||
    obj.agents.length > 24 ||
    obj.edges.length > 120
  )
    throw Error("Choose an exported NeuralData team JSON file.");
  function field(str: unknown, len: number) {
    if (typeof str !== "string" || !str.trim() || str.length > len)
      throw Error("Invalid team field.");
    return str.trim();
  }
  const names = new Set<string>();
  const agents: Specialist[] = obj.agents.map((a: Specialist) => {
    const id = field(a.id, 80),
      name = field(a.name, 80);
    if (
      !/^[a-zA-Z0-9_-]+$/.test(id) ||
      id in Object.prototype ||
      names.has(clean(name)) ||
      names.has(clean(id)) ||
      !clean(name)
    )
      throw Error("Check for duplicate names or invalid agent IDs.");
    names.add(clean(name));
    names.add(clean(id));
    return {
      id,
      name,
      role: field(a.role, 120),
      instruction: a.instruction === "" ? "" : field(a.instruction, 4000),
      tools: [],
      x: 0,
      y: 0,
    };
  });
  const edges: Team["edges"] = obj.edges.map((e: Team["edges"][number]) => ({
    source: field(e.source, 80),
    target: field(e.target, 80),
  }));
  if (new Set(edges.map((e) => JSON.stringify(e))).size !== edges.length)
    throw Error("Duplicate routes.");
  return layout({
    id: "wf-" + crypto.randomUUID(),
    name: field(obj.name, 120),
    objective: "",
    agents,
    edges,
  });
}
