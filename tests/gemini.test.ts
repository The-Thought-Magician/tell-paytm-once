import { afterEach, describe, expect, test, vi } from "vitest";
import { Aborted, GeminiModel, ModelError, modelName } from "../lib/engine/gemini";
import type { Content } from "../lib/engine/gemini";
import type { Json } from "../lib/engine/types";
import { ReplayModel } from "../lib/engine/replay";
import { fetchTurn } from "./scripted";

const KEY = "SECRET-KEY-VALUE-123";
const GOOD: Json = { candidates: [{ content: fetchTurn() }], usageMetadata: { promptTokenCount: 10 } };
const LEAKY: Json = { error: { message: `bad key ${KEY}`, status: "RESOURCE_EXHAUSTED" } };

interface Sent {
  url: string;
  key: string | null;
  body: { [key: string]: Json };
}

function stub(replies: [number, Json][]): { sent: Sent[] } {
  const sent: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      sent.push({ url, key: headers.get("x-goog-api-key"), body: JSON.parse(String(init.body)) });
      const [status, payload] = replies.length > 1 ? (replies.shift() ?? replies[0]) : replies[0];
      return new Response(JSON.stringify(payload), { status });
    }),
  );
  return { sent };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("GeminiModel", () => {
  test("the request shape and verbatim content", async () => {
    const { sent } = stub([[200, GOOD]]);
    const model = new GeminiModel(KEY, { model: "gemini-test" });
    const content = await model.generate([{ role: "user", parts: [{ text: "hi" }] }], "system", [{ functionDeclarations: [] }]);
    expect(content).toEqual(fetchTurn());
    expect(sent[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
    expect(sent[0].key).toBe(KEY);
    expect(sent[0].body.systemInstruction).toEqual({ parts: [{ text: "system" }] });
    expect(JSON.stringify(sent[0].body)).not.toContain(KEY);
  });

  test("it retries twice, tells the caller how long it waits, then succeeds", async () => {
    const { sent } = stub([[429, LEAKY], [503, LEAKY], [200, GOOD]]);
    const slept: number[] = [];
    const waits: number[] = [];
    await new GeminiModel(KEY, { sleep: async (s) => void slept.push(s), onWait: (s) => waits.push(s) }).generate([], "s", []);
    expect(sent).toHaveLength(3);
    expect(slept).toEqual([5, 20]);
    expect(waits).toEqual([5, 20]);
  });

  test("a dropped connection is tried again, then reported", async () => {
    const replies = [() => Promise.reject(new TypeError("fetch failed")), () => Promise.resolve(new Response(JSON.stringify(GOOD)))];
    const fetcher = vi.fn(() => (replies.shift() ?? (() => Promise.reject(new TypeError("fetch failed"))))());
    vi.stubGlobal("fetch", fetcher);
    const model = new GeminiModel(KEY, { sleep: async () => undefined });
    expect(await model.generate([], "s", [])).toEqual(fetchTurn());
    await expect(model.generate([], "s", [])).rejects.toThrow("Could not reach Gemini");
    expect(fetcher).toHaveBeenCalledTimes(6);
  });

  test("it gives up after three retries without leaking the key", async () => {
    const { sent } = stub([[500, LEAKY]]);
    const slept: number[] = [];
    const attempt = new GeminiModel(KEY, { sleep: async (s) => void slept.push(s) }).generate([], "s", []);
    await expect(attempt).rejects.toThrow("Gemini returned HTTP 500");
    await attempt.catch((err: Error) => expect(err.message).not.toContain(KEY));
    expect(sent).toHaveLength(4);
    expect(slept).toEqual([5, 20, 35]);
  });

  test("client errors are not retried", async () => {
    const { sent } = stub([[400, LEAKY]]);
    await expect(new GeminiModel(KEY).generate([], "s", [])).rejects.toBeInstanceOf(ModelError);
    expect(sent).toHaveLength(1);
  });

  test("an empty answer is an error that names only the reason code", async () => {
    stub([[200, { candidates: [{ finishReason: "SAFETY" }] }]]);
    await expect(new GeminiModel(KEY).generate([], "s", [])).rejects.toThrow("Gemini gave no answer (SAFETY)");
    stub([[200, { candidates: [{ finishReason: `leak ${KEY}` }] }]]);
    await expect(new GeminiModel(KEY).generate([], "s", [])).rejects.toThrow("Gemini gave no answer (empty reply)");
  });

  test("the default model name, and an override from the environment", () => {
    vi.stubEnv("GEMINI_MODEL", "");
    expect(modelName()).toBe("gemini-3.5-flash-lite");
    vi.stubEnv("GEMINI_MODEL", "other-model");
    expect(modelName()).toBe("other-model");
  });

  test("a caller who goes away stops the retry wait", async () => {
    stub([[429, LEAKY]]);
    const abort = new AbortController();
    const attempt = new GeminiModel(KEY, { signal: abort.signal, onWait: () => abort.abort() }).generate([], "s", []);
    await expect(attempt).rejects.toBeInstanceOf(Aborted);
  });
});

describe("ReplayModel", () => {
  test("it returns turns in order and the recorded answers", async () => {
    const a: Content = { a: 1 };
    const b: Content = { b: 2 };
    const replay = new ReplayModel({ turns: [a, b], answers: ["x"] }, { turn: 0, answer: 0 }, 0);
    expect(replay.suggestedAnswer()).toBe("x");
    expect(await replay.generate([], "", [])).toEqual(a);
    expect(replay.takeAnswer()).toBe("x");
    expect(await replay.generate([], "", [])).toEqual(b);
    await expect(replay.generate([], "", [])).rejects.toBeInstanceOf(ModelError);
    expect(replay.suggestedAnswer()).toBe("");
  });
});
