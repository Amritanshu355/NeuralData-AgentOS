type Arc = { source: string; target: string };
export function stages(ids: string[], edges: Arc[]) {
  const deps = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const e of edges) {
    if (!deps.has(e.source) || !deps.has(e.target))
      throw Error("Unknown agent");
    deps.get(e.target)!.add(e.source);
  }
  const levels: string[][] = [];
  while (deps.size) {
    const ready = [...deps.keys()].filter((id) => !deps.get(id)!.size);
    if (!ready.length)
      throw Error(
        "This connection creates a cycle. Connect to a downstream agent.",
      );
    levels.push(ready);
    for (const id of ready) {
      deps.delete(id);
      deps.forEach((d) => d.delete(id));
    }
  }
  return levels;
}
export function download(name: string, data: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([data], { type: "text/plain;charset=utf-8" }),
  );
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
