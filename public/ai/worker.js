// Dedicated model worker. Prompts and generations stay in this worker and its page.
import { pipeline, env, TextStreamer } from "./transformers.min.js";
env.backends.onnx.wasm.wasmPaths = new URL("./", self.location.href).href;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;
env.localModelPath = "/ai/";
const fetchAsset = self.fetch.bind(self);
const weights =
  "ecc1a19eece6494e2963cf74f78ace35916e8d0b803168ddd41db00979f18e39";
const size = 137147981;
const status = (label, percent) =>
  self.postMessage({ type: "phase", label, percent });
async function loadWeights() {
  const bytes = new Uint8Array(size);
  let done = 0,
    cursor = 0;
  const cache = self.caches
    ? await caches.open("nd-smol-" + weights).catch(() => null)
    : null;
  async function part() {
    while (cursor < 14) {
      const n = cursor++;
      const url = new URL(
        "./smol/chunk-" + String(n).padStart(2, "0"),
        self.location.href,
      ).href;
      const saved = await cache?.match(url);
      let response = saved || (await fetchAsset(url));
      const expected = Math.min(10000000, size - n * 10000000);
      const item = new Uint8Array(await response.arrayBuffer());
      if (!response.ok || item.length !== expected)
        throw Error("Model part unavailable. Check your connection and retry.");
      bytes.set(item, n * 10000000);
      done += item.length;
      status(
        saved ? "Reading model" : "Loading model",
        Math.round((done * 100) / size),
      );
      if (cache && !saved)
        await cache.put(url, new Response(item)).catch(() => {});
    }
  }
  const source = await (
    await fetchAsset(new URL("./source.json", self.location.href))
  ).json();
  const cacheKey = new URL("./smol/verified-weights", self.location.href).href;
  let downloaded = false;
  if (source.weights === "hub") {
    const saved = await cache?.match(cacheKey);
    const res =
      saved ||
      (await fetchAsset(
        "https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/resolve/main/onnx/model_quantized.onnx",
        { credentials: "omit", referrerPolicy: "no-referrer" },
      ));
    if (!res.ok || !res.body)
      throw Error("Cannot download weights. Use launch.py in the offline ZIP.");
    const reader = res.body.getReader();
    let pct = -1;
    while (true) {
      const piece = await reader.read();
      if (piece.done) break;
      bytes.set(piece.value, done);
      done += piece.value.length;
      const progress = Math.round((done * 100) / size);
      if (progress !== pct) {
        pct = progress;
        status(saved ? "Reading model" : "Loading model", pct);
      }
    }
    downloaded = !saved;
  } else await Promise.all([part(), part(), part()]);
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  if (digest !== weights) {
    if (cache) await caches.delete("nd-smol-" + weights);
    throw Error("Model check failed. Retry the download.");
  }
  status("Starting inference");
  if (cache && downloaded)
    await cache.put(cacheKey, new Response(bytes)).catch(() => {});
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(size),
    },
  });
}
// Reassemble the quantized model only for the exact local ONNX resource.
self.fetch = (resource, options) => {
  const url = new URL(
    resource instanceof Request ? resource.url : resource,
    self.location.href,
  );
  return url.origin === location.origin &&
    url.pathname === "/ai/smol/onnx/model_quantized.onnx"
    ? loadWeights()
    : fetchAsset(resource, options);
};
let generator;
self.onmessage = async ({ data: { messages, mode, limit } }) => {
  try {
    if (!generator) {
      const small = mode === "smol";
      env.allowRemoteModels = !small;
      env.allowLocalModels = small;
      env.useBrowserCache = !small;
      status("Opening model");
      generator = await pipeline(
        "text-generation",
        small ? "smol" : "onnx-community/Qwen2.5-0.5B-Instruct",
        {
          device: "wasm",
          dtype: "q8",
          progress_callback: small
            ? undefined
            : (e) => {
                if (e.status === "progress" && e.file.endsWith(".onnx"))
                  status(
                    "Loading Qwen",
                    Math.min(100, Math.round((100 * e.loaded) / 512096557)),
                  );
              },
        },
      );
    }
    status("Generating");
    let count = 0,
      text = "";
    const streamer = new TextStreamer(generator.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      token_callback_function: () => {
        count++;
      },
      callback_function: (piece) => {
        text += piece;
        self.postMessage({ type: "text", text, count });
      },
    });
    const out = await generator(messages, {
      streamer,
      max_new_tokens: limit,
      do_sample: false,
      repetition_penalty: 1.12,
      no_repeat_ngram_size: 4,
    });
    const reply = (
      text.trim() ||
      out[0]?.generated_text?.at(-1)?.content ||
      ""
    ).trim();
    if (!reply) throw Error("Empty response");
    self.postMessage({ type: "done", text: reply, count });
  } catch (e) {
    const reason = String(e?.message || "")
      .slice(0, 220)
      .replace(/https?:\/\/\S+/g, "model file");
    self.postMessage({ type: "error", reason });
  }
};
