import { Aborted } from "./gemini";
import { isObj } from "./json";
import type { Obj } from "./json";
import type { Inputs } from "./cases";
import { siteReady } from "./env";
import { signedIn } from "./session";
import type { ApiError, Json, StreamEvent } from "./types";

export const MAX_BODY = 4 * 1024 * 1024;
export const MAX_AUDIO = 3 * 1024 * 1024;
export const MAX_IMAGE = 1.5 * 1024 * 1024;
const AUDIO_MIMES = ["audio/wav", "audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg"];
const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp"];
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export class Failure extends Error {
  status: number;
  code: ApiError["code"];

  constructor(status: number, code: ApiError["code"], message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function noStore(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("Cache-Control", "no-store");
  return headers;
}

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  const out = noStore(headers);
  out.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers: out });
}

export function errorResponse(status: number, code: ApiError["code"], error: string): Response {
  const body: ApiError = { error, code };
  return json(body, status);
}

export function sameOrigin(request: Request): boolean {
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const origin = request.headers.get("origin");
  if (origin !== null) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return request.headers.get("sec-fetch-site") === "same-origin";
}

export function guard(request: Request, options: { session: boolean }): void {
  if (!siteReady()) throw new Failure(503, "failed", "This site is not set up yet.");
  if (request.method === "POST" && !sameOrigin(request)) throw new Failure(403, "bad_request", "This request did not come from this site.");
  if (options.session && !signedIn(request.headers.get("cookie"))) throw new Failure(401, "signed_out", "Please sign in first.");
}

export function route(handler: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      return await handler(request);
    } catch (err) {
      if (err instanceof Failure) return errorResponse(err.status, err.code, err.message);
      console.error("request failed:", err instanceof Error ? err.name : typeof err);
      return errorResponse(500, "failed", "Something went wrong on the server");
    }
  };
}

export async function readBody(request: Request, allowed: string[]): Promise<Obj> {
  const tooBig = new Failure(413, "bad_request", "The request body is over the 4 MB limit");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) throw tooBig;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      throw tooBig;
    }
    chunks.push(value);
  }
  let body: Json;
  try {
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new Failure(400, "bad_request", "The body must be JSON");
  }
  if (!isObj(body)) throw new Failure(400, "bad_request", "The body must be a JSON object");
  const extra = Object.keys(body).filter((k) => !allowed.includes(k));
  if (extra.length > 0) throw new Failure(400, "bad_request", "The body has fields this call does not take");
  return body;
}

export function text(body: Obj, field: string, limit: number, required = true): string {
  const value = body[field];
  if (!required && value === undefined) return "";
  if (typeof value !== "string" || (required && !value.trim()) || [...value].length > limit) {
    throw new Failure(400, "bad_request", required ? `${field} must be text of 1 to ${limit} characters` : `${field} must be text up to ${limit} characters`);
  }
  return value.trim();
}

export function flag(body: Obj, field: string): boolean {
  const value = body[field];
  if (typeof value !== "boolean") throw new Failure(400, "bad_request", `${field} must be true or false`);
  return value;
}

function oneUpload(body: Obj, kind: "audio" | "image", mimes: string[], limit: number): [string, string] {
  const data = body[`${kind}_b64`];
  const mime = body[`${kind}_mime`];
  if (typeof mime !== "string" || !mimes.includes(mime)) throw new Failure(400, "bad_request", `${kind}_mime must be one of ${mimes.join(", ")}`);
  if (typeof data !== "string" || data.length % 4 !== 0 || !BASE64.test(data)) throw new Failure(400, "bad_request", `${kind}_b64 must be non-empty base64`);
  const size = (data.length / 4) * 3 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  if (size > limit) throw new Failure(413, "bad_request", `${kind} is over the ${limit / 1024 / 1024} MB limit`);
  return [data, mime];
}

export function hasUploads(body: Obj): boolean {
  return ["audio_b64", "audio_mime", "image_b64", "image_mime"].some((k) => k in body);
}

export function uploads(body: Obj): Inputs {
  const [audio_b64, audio_mime] = oneUpload(body, "audio", AUDIO_MIMES, MAX_AUDIO);
  const [image_b64, image_mime] = oneUpload(body, "image", IMAGE_MIMES, MAX_IMAGE);
  return { audio_b64, audio_mime, image_b64, image_mime };
}

export function stream(
  request: Request,
  work: (send: (event: StreamEvent) => void, signal: AbortSignal) => Promise<void>,
  headers?: HeadersInit,
): Response {
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort(), { once: true });
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: StreamEvent): void => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        await work(send, abort.signal);
      } catch (err) {
        if (!(err instanceof Aborted)) console.error("stream failed:", err instanceof Error ? err.name : typeof err);
      }
      if (!abort.signal.aborted) controller.close();
    },
    cancel() {
      abort.abort();
    },
  });
  const out = noStore(headers);
  out.set("Content-Type", "application/x-ndjson; charset=utf-8");
  out.set("X-Accel-Buffering", "no");
  return new Response(body, { headers: out });
}
