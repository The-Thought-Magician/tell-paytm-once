import { isObj } from "./json";
import type { Obj } from "./json";
import type { Json } from "./types";

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 60_000;
const BACKOFF_SECONDS = [5, 20, 35];
const RETRY_CODES = [429, 500, 502, 503, 504];

export type Part = Obj;
export type Content = Obj;

export interface Model {
  generate(history: Content[], system: string, tools: Json): Promise<Content>;
}

export class ModelError extends Error {}
class Unreachable extends ModelError {}
export class Aborted extends Error {}

export function modelName(): string {
  return process.env.GEMINI_MODEL || DEFAULT_MODEL;
}

export function sleep(seconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Aborted());
      return;
    }
    const stop = (): void => {
      clearTimeout(timer);
      reject(new Aborted());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, seconds * 1000);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

export interface GeminiOptions {
  model?: string;
  signal?: AbortSignal;
  onWait?: (seconds: number) => void;
  sleep?: (seconds: number, signal?: AbortSignal) => Promise<void>;
}

function reasonOf(data: Obj, first: Json | undefined): string {
  const finish = isObj(first) ? first.finishReason : undefined;
  const block = isObj(data.promptFeedback) ? data.promptFeedback.blockReason : undefined;
  const reason = finish ?? block;
  return typeof reason === "string" && /^[A-Z_]{1,40}$/.test(reason) ? reason : "empty reply";
}

export function partsOf(content: Content): Part[] {
  return Array.isArray(content.parts) ? content.parts.filter(isObj) : [];
}

export class GeminiModel implements Model {
  private key: string;
  private model: string;
  private signal: AbortSignal | undefined;
  private onWait: (seconds: number) => void;
  private pause: (seconds: number, signal?: AbortSignal) => Promise<void>;

  constructor(key: string, options: GeminiOptions = {}) {
    this.key = key;
    this.model = options.model ?? modelName();
    this.signal = options.signal;
    this.onWait = options.onWait ?? (() => undefined);
    this.pause = options.sleep ?? sleep;
  }

  private async post(body: Json): Promise<Response> {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const signal = this.signal ? AbortSignal.any([this.signal, timeout]) : timeout;
    try {
      return await fetch(`${BASE_URL}/models/${this.model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.key },
        body: JSON.stringify(body),
        signal,
      });
    } catch {
      if (this.signal?.aborted) throw new Aborted();
      if (timeout.aborted) throw new ModelError("Gemini did not answer in 60 seconds");
      throw new Unreachable("Could not reach Gemini");
    }
  }

  private async call(body: Json): Promise<Json> {
    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await this.post(body);
      } catch (err) {
        if (!(err instanceof Unreachable) || attempt >= BACKOFF_SECONDS.length) throw err;
        this.onWait(BACKOFF_SECONDS[attempt]);
        await this.pause(BACKOFF_SECONDS[attempt], this.signal);
        continue;
      }
      if (response.ok) {
        try {
          const data: Json = await response.json();
          return data;
        } catch {
          throw new ModelError("Could not reach Gemini");
        }
      }
      await response.body?.cancel();
      if (!RETRY_CODES.includes(response.status) || attempt >= BACKOFF_SECONDS.length) {
        throw new ModelError(`Gemini returned HTTP ${response.status}`);
      }
      this.onWait(BACKOFF_SECONDS[attempt]);
      await this.pause(BACKOFF_SECONDS[attempt], this.signal);
    }
  }

  async generate(history: Content[], system: string, tools: Json): Promise<Content> {
    const data = await this.call({ systemInstruction: { parts: [{ text: system }] }, contents: history, tools });
    const root = isObj(data) ? data : {};
    const first = Array.isArray(root.candidates) ? root.candidates[0] : undefined;
    const content = isObj(first) ? first.content : undefined;
    if (!isObj(content) || !Array.isArray(content.parts) || content.parts.length === 0 || !content.parts.every(isObj)) {
      throw new ModelError(`Gemini gave no answer (${reasonOf(root, first)})`);
    }
    return content;
  }
}
