import { vi } from "vitest";
import { resetLimits } from "../lib/engine/limits";
import { sessionCookie } from "../lib/engine/session";
import type { Content } from "../lib/engine/gemini";
import type { Json, Run, StreamEvent } from "../lib/engine/types";

export const KEY = "SECRET-KEY-VALUE-123";
export const PASSWORD = "open sesame";
export const SECRET = "0123456789abcdef0123456789abcdef-secret";
export const ORIGIN = "http://localhost";

export function configure(over: { [name: string]: string } = {}): void {
  const env: { [name: string]: string } = { SITE_PASSWORD: PASSWORD, SESSION_SECRET: SECRET, GEMINI_API_KEY: KEY, REPLAY_DELAY: "0", ...over };
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  resetLimits();
}

export function cleanup(): void {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  resetLimits();
}

export function signedIn(): string {
  return sessionCookie().split(";")[0];
}

interface Options {
  cookie?: string | null;
  origin?: string | null;
  headers?: { [name: string]: string };
  raw?: string;
}

export function request(method: string, path: string, body: Json | undefined, options: Options = {}): Request {
  const headers = new Headers(options.headers);
  const cookie = options.cookie === undefined ? signedIn() : options.cookie;
  if (cookie) headers.set("cookie", cookie);
  const origin = options.origin === undefined ? ORIGIN : options.origin;
  if (origin && method === "POST") headers.set("origin", origin);
  const payload = options.raw ?? (body === undefined ? undefined : JSON.stringify(body));
  return new Request(`http://localhost${path}`, { method, headers, body: method === "GET" ? undefined : payload });
}

type Handler = (request: Request) => Promise<Response>;

export function post(handler: Handler, path: string, body: Json | undefined, options: Options = {}): Promise<Response> {
  return handler(request("POST", path, body, options));
}

export async function events(response: Response): Promise<StreamEvent[]> {
  const text = await response.text();
  return text.split("\n").filter(Boolean).map((line): StreamEvent => JSON.parse(line));
}

export async function finalRun(response: Response): Promise<{ run: Run; token: string; all: StreamEvent[] }> {
  expectOk(response);
  const all = await events(response);
  const last = all.at(-1);
  if (!last || last.type !== "run") throw new Error("The stream did not end with a run event");
  return { run: last.run, token: last.token, all };
}

function expectOk(response: Response): void {
  if (response.status !== 200) throw new Error(`Expected 200, got ${response.status}`);
}

export async function body<T = { [key: string]: Json }>(response: Response): Promise<T> {
  const data: T = await response.json();
  return data;
}

export interface Upstream {
  calls: { url: string; headers: Headers; body: { [key: string]: Json }; signal: AbortSignal | null | undefined }[];
}

export function gemini(turns: Content[], hang = false): Upstream {
  const upstream: Upstream = { calls: [] };
  const queue = [...turns];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      upstream.calls.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)), signal: init.signal });
      const next = queue.shift();
      if (next === undefined) {
        if (!hang) throw new Error("The script ran out of turns");
        return new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
      }
      return new Response(JSON.stringify({ candidates: [{ content: next }] }), { status: 200 });
    }),
  );
  return upstream;
}

export function replies(list: [number, Json][]): Upstream {
  const upstream: Upstream = { calls: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      upstream.calls.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)), signal: init.signal });
      const [status, payload] = list.length > 1 ? (list.shift() ?? list[0]) : list[0];
      return new Response(JSON.stringify(payload), { status });
    }),
  );
  return upstream;
}
