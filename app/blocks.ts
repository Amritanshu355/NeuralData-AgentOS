// Only complete, labelled code fences can enter the editor. Execution is a separate action.
export function pythonBlocks(text: string) {
  const found: string[] = [];
  const pattern = /^`{3}(?:python3?|py)[ \t]*\r?\n([\s\S]*?)^`{3}[ \t]*\r?$/gim;
  for (const match of text.matchAll(pattern)) {
    const code = match[1].replace(/\r?\n$/, "");
    if (code.trim() && code.length <= 16000) found.push(code);
    if (found.length === 5) break;
  }
  return found;
}
