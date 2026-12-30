export type Message = { role: string; content: string };
type Output = { text: string; count: number; model?: string };
type Status = Output & {
  label: string;
  percent?: number;
  running: boolean;
  owner: string;
  mode: string;
};
export const cloudIDs: Record<string, string> = {
  auto: "kilo-auto/free",
  super: "nvidia/nemotron-3.5-super-vl:free",
  liquid: "liquid/lfm-3-1.7b:free",
  lightning: "nvidia/nemotron-3.5-lightning:free",
};
export const cloudLabels: Record<string, string> = {
  auto: "Auto Free",
  super: "Nemotron Super",
  lightning: "Nemotron Lightning",
  liquid: "Liquid LFM3",
};
export const isCloud = (mode: string) => Object.hasOwn(cloudIDs, mode);
export const browserMode = (mode: string) => isCloud(mode) || onDevice(mode);
export const cloudNotice =
  "Kilo and its model providers may log prompts and responses or use them for training. Trial use only. Do not send personal or confidential data.";
export function publicInput(content: string) {
  if (
    /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-(?:proj-)?|nvapi-|ghp_|github_pat_|AIza|xoxb-)[\w-]{14,}|\b(?:authorization\s*:\s*bearer\s+|(?:api[_-]?key|password|access_token)\s*[:=]\s*["']?)[^\s]{6,}/i.test(
      content,
    )
  )
    throw Error(
      "Possible credential detected. Remove it before sending. Nothing was sent.",
    );
}
// Only requests in the same opt-in workflow may run concurrently.
const sessions = new Map<AbortController, { batch?: string; state: Status }>();
function publishStreams() {
  const active = Array.from(sessions.values());
  if (!active.length) return emit(initial);
  if (active.length === 1) return emit(active[0].state);
  emit({
    ...initial,
    running: true,
    mode: active[0].state.mode,
    owner: active.map((s) => s.state.owner).join(" · "),
    label: active.length + " agents running",
  });
}
async function cloudGenerate(
  mode: string,
  messages: Message[],
  owner: string,
  limit: number,
  batch?: string,
): Promise<Output> {
  const model = cloudIDs[mode];
  if (
    !isCloud(mode) ||
    (!model.endsWith(":free") && model !== "kilo-auto/free")
  )
    throw Error("Unknown free model.");
  for (const message of messages) publicInput(message.content);
  const controller = new AbortController();
  const current = {
    batch,
    state: {
      ...initial,
      mode,
      owner,
      label: "Connecting to Kilo",
      running: true,
    },
  };
  sessions.set(controller, current);
  function progress(change: Partial<Status>) {
    current.state = { ...current.state, ...change };
    publishStreams();
  }
  publishStreams();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 120000);
  let text = "",
    count = 0,
    done = false,
    final = "",
    resolved = "",
    buffer = "",
    bytes = 0;
  try {
    let response: Response;
    try {
      response = await fetch(
        "https://api.kilo.ai/api/gateway/v1/chat/completions",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          cache: "no-store",
          signal: controller.signal,
          body: JSON.stringify({
            model,
            messages,
            stream: true,
            max_tokens: limit,
          }),
        },
      );
    } catch {
      throw Error(
        "Could not reach Kilo. Check the connection or select an optional local model.",
      );
    }
    if (!response.ok) {
      const delay = Number(response.headers.get("retry-after"));
      if (response.status === 429)
        throw Error(
          "Free capacity is busy. " +
            (delay > 0
              ? "Try again in " + Math.ceil(delay) + " seconds."
              : "Try again later."),
        );
      if ([401, 402, 403, 404].includes(response.status))
        throw Error(
          "This free model is unavailable. Try another free option. No paid request was made.",
        );
      throw Error(
        "The free provider returned HTTP " + response.status + ". Retry later.",
      );
    }
    if (!response.body) throw Error("Empty model response. Retry later.");
    resolved = response.headers.get("x-kilo-resolved-model") || "";
    progress({ label: "Waiting for answer" });
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    function consume(line: string) {
      if (!line.startsWith("data:")) return;
      const payload = line.slice(5).trim();
      if (!payload) return;
      if (payload === "[DONE]") {
        done = true;
        return;
      }
      let part;
      try {
        part = JSON.parse(payload);
      } catch {
        throw Error("Invalid model stream. Please try again.");
      }
      if (part.error)
        throw Error("The model stopped unexpectedly. Please try again.");
      if (!resolved && typeof part.model === "string") resolved = part.model;
      if (Number.isFinite(part.usage?.completion_tokens))
        count = part.usage.completion_tokens;
      const choice = part.choices?.[0];
      if (choice?.finish_reason) final = choice.finish_reason;
      // Only user-visible answer text is rendered, stored or passed to the next node.
      const value = choice?.delta?.content;
      if (typeof value === "string" && value) {
        text += value;
        if (text.length > 48000)
          throw Error("Answer too long. Ask for a shorter reply.");
        progress({ label: "Generating", text });
      }
    }
    try {
      while (!done) {
        const piece = await reader.read();
        if (controller.signal.aborted) throw Error("Generation stopped.");
        if (piece.done) {
          consume(buffer + decoder.decode());
          break;
        }
        bytes += piece.value.length;
        if (bytes > 12000000)
          throw Error("Model stream too large. Try a shorter request.");
        const rows = (
          buffer + decoder.decode(piece.value, { stream: true })
        ).split("\n");
        buffer = rows.pop() || "";
        for (const row of rows) {
          consume(row);
          if (done) break;
        }
      }
    } finally {
      void reader.cancel().catch(() => {});
    }
    if (!done && !final)
      throw Error("The response was interrupted. Please retry.");
    if (final === "error" || !text.trim())
      throw Error("No answer received. Try Auto Free or shorten the question.");
    if (final === "length") text += "\n\n[Response limit reached]";
    return {
      text: text.trim(),
      count,
      model: /^[\w./:~-]{1,110}$/.test(resolved) ? resolved : model,
    };
  } catch (err) {
    if (controller.signal.aborted)
      throw Error(
        timedOut
          ? "The free model timed out. Choose another model or retry."
          : "Generation stopped.",
      );
    throw err;
  } finally {
    clearTimeout(timer);
    sessions.delete(controller);
    publishStreams();
  }
}

export const localModels: Record<string, string> = {
  ...cloudLabels,
  smol: "SmolLM2 · local",
  qwen: "Qwen 0.5B · local",
};
export const onDevice = (mode: string) => mode === "smol" || mode === "qwen";
let worker: Worker | undefined;
let current = "";
const listeners = new Set<() => void>();
const initial: Status = {
  label: "Ready to load",
  text: "",
  running: false,
  owner: "",
  mode: "",
  count: 0,
};
let status = initial;
export const readStatus = () => status;
export function listen(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
function emit(patch: Partial<Status>) {
  status = { ...status, ...patch };
  listeners.forEach((cb) => cb());
}
let rejectJob: ((reason: Error) => void) | undefined;
export function stopGeneration(reason = "Generation stopped.") {
  for (const c of sessions.keys()) c.abort();
  const reject = rejectJob;
  rejectJob = undefined;
  worker?.terminate();
  worker = undefined;
  current = "";
  emit(initial);
  reject?.(new Error(reason));
}
export async function generate(
  mode: string,
  messages: Message[],
  owner: string,
  limit = 180,
  batch?: string,
): Promise<Output> {
  if (
    rejectJob ||
    (sessions.size &&
      (!batch ||
        !isCloud(mode) ||
        sessions.size >= 2 ||
        Array.from(sessions.values()).some((s) => s.batch !== batch)))
  )
    throw Error("The model is busy. Wait for the current response.");
  if (isCloud(mode)) return cloudGenerate(mode, messages, owner, limit, batch);
  if (!onDevice(mode)) throw Error("Choose a supported model.");
  if (!globalThis.isSecureContext || location.protocol === "file:")
    throw Error(
      "Open this app over HTTPS or localhost. In the ZIP, start launch.py.",
    );
  if (!worker || current !== mode) {
    worker?.terminate();
    worker = new Worker("/ai/worker.js", { type: "module" });
    current = mode;
  }
  const w = worker;
  emit({ ...initial, mode, owner, label: "Preparing model", running: true });
  return new Promise((resolve, reject) => {
    let timeout: ReturnType<typeof setTimeout>;
    function reset() {
      clearTimeout(timeout);
      timeout = setTimeout(
        () =>
          stopGeneration(
            "The model stopped responding. Retry or switch to SmolLM2.",
          ),
        180000,
      );
    }
    reset();
    rejectJob = (error) => {
      clearTimeout(timeout);
      reject(error);
    };
    w.onerror = () =>
      stopGeneration(
        "Unable to start the model worker. Use a current browser with WebAssembly on HTTPS or localhost.",
      );
    w.onmessage = ({ data: d }) => {
      if (w !== worker) return;
      reset();
      if (d.type === "phase") emit({ label: d.label, percent: d.percent });
      if (d.type === "text") emit({ text: d.text, count: d.count });
      if (d.type === "error")
        stopGeneration(
          "Local AI could not finish. " +
            d.reason +
            " Try again with SmolLM2 or close other tabs.",
        );
      if (d.type === "done") {
        clearTimeout(timeout);
        rejectJob = undefined;
        emit({ ...initial, mode, label: "Loaded", count: d.count });
        resolve({ text: d.text, count: d.count });
      }
    };
    w.postMessage({ mode, messages, limit });
  });
}
export function askDevice(
  mode: string,
  question: string,
  prior: Message[],
  target?: { name: string; instruction: string },
) {
  const cloud = isCloud(mode);
  const system = target
    ? "You are " +
      target.name +
      ". " +
      target.instruction.slice(0, cloud ? 4000 : 420)
    : cloud
      ? "You are NeuralData, a practical assistant. Respond directly and accurately. Distinguish assumptions from known facts. Do not claim external actions, browsing or access to files. Use plain text and short paragraphs."
      : "You are a helpful assistant. Give a short, direct answer to the user's question.";
  return generate(
    mode,
    [
      { role: "system", content: system },
      ...prior.slice(cloud ? -6 : -4).map((t) => ({
        ...t,
        content: t.content.slice(0, cloud ? 2400 : 500),
      })),
      { role: "user", content: question.slice(0, cloud ? 4000 : 3000) },
    ],
    target?.name || "NeuralData",
    cloud ? 4096 : 220,
  );
}
