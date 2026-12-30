import assert from "node:assert/strict";
import {
  generate,
  askDevice,
  readStatus,
  stopGeneration,
  cloudIDs,
  isCloud,
  publicInput,
  listen,
} from "../app/device.ts";
const original = globalThis.fetch;
const snapshots = [];
const detach = listen(() => snapshots.push(readStatus()));
try {
  let calls = 0;
  globalThis.fetch = async (url, opts) => {
    calls++;
    assert.equal(url, "https://api.kilo.ai/api/gateway/v1/chat/completions");
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.referrerPolicy, "no-referrer");
    assert.equal(opts.redirect, "error");
    assert.deepEqual(Object.keys(opts.headers), ["Content-Type"]);
    const body = JSON.parse(opts.body);
    assert.equal(body.model, "kilo-auto/free");
    assert.equal(body.stream, true);
    assert.equal(body.messages.length, 8);
    assert.equal(body.messages[1].content.length, 2400);
    assert.equal(body.messages.at(-1).content, "Hello");
    assert.ok(body.messages[0].content.includes("Test role"));
    const encode = (x) => "data: " + JSON.stringify(x) + "\r\n\r\n";
    const line = (delta) => encode({ choices: [{ delta }] });
    const stream = new TextEncoder().encode(
      ": comment\n" +
        line({ reasoning: "INTERNAL" }) +
        line({ content: "Hi, " }) +
        line({ content: "🌊" }) +
        encode({
          usage: { completion_tokens: 7 },
          choices: [{ finish_reason: "stop" }],
        }) +
        "data: [DONE]\n\n",
    );
    return new Response(
      new ReadableStream({
        start(controller) {
          for (const n of stream) controller.enqueue(Uint8Array.of(n));
          controller.close();
        },
      }),
      { headers: { "x-kilo-resolved-model": cloudIDs.super } },
    );
  };
  assert.ok(!isCloud("constructor"));
  for (const value of Object.values(cloudIDs))
    assert.ok(value.endsWith(":free") || value === "kilo-auto/free");
  assert.throws(() => publicInput("api_key=" + "x".repeat(18)), /credential/);
  await assert.rejects(
    askDevice("auto", "hello", [], {
      name: "a",
      instruction: "password=" + "x".repeat(18),
    }),
    /credential/,
  );
  assert.equal(calls, 0);
  const answer = await askDevice(
    "auto",
    "Hello",
    Array.from({ length: 9 }, () => ({
      role: "user",
      content: "A".repeat(3300),
    })),
    { name: "Test", instruction: "Test role" },
  );
  assert.equal(calls, 1);
  assert.deepEqual(answer, { text: "Hi, 🌊", model: cloudIDs.super, count: 7 });
  assert.ok(snapshots.some((s) => s.text === "Hi, "));
  assert.ok(!JSON.stringify(snapshots).includes("INTERNAL"));
  const chat = () =>
    generate("super", [{ role: "user", content: "Hi" }], "Test");
  for (const [response, pattern] of [
    [
      new Response("private error", {
        status: 429,
        headers: { "Retry-After": "7" },
      }),
      /7 seconds/,
    ],
    [new Response("private error", { status: 402 }), /unavailable/],
    [new Response('data: {"error":"private error"}\n'), /stopped unexpectedly/],
    [
      new Response('data: {"choices":[{"delta":{"content":"partial"}}]}\n'),
      /interrupted/,
    ],
    [new Response("data: [DONE]\n"), /No answer/],
  ]) {
    globalThis.fetch = async () => response;
    await assert.rejects(
      chat(),
      (e) => pattern.test(e.message) && !e.message.includes("private error"),
    );
    assert.equal(readStatus().running, false);
  }
  globalThis.fetch = async (url, { signal }) =>
    new Promise((resolve, reject) =>
      signal.addEventListener("abort", () => reject(new Error("cancel"))),
    );
  const pending = chat();
  await assert.rejects(chat(), /busy/);
  stopGeneration();
  await assert.rejects(pending, /Generation stopped/);
  assert.equal(readStatus().running, false);
  console.log(
    "PASS - anonymous free-only requests, context bounds, split Unicode stream, model attribution, hidden metadata, credential guard, provider errors, concurrency and stop.",
  );
} finally {
  detach();
  globalThis.fetch = original;
}
