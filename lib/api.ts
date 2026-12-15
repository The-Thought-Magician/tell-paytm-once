import type { ApiError, Config, FalseClaim, Run, StreamEvent } from "./engine/types";

export class ApiFailure extends Error {
  constructor(
    message: string,
    readonly code: ApiError["code"],
  ) {
    super(message);
  }
}

async function failure(res: Response): Promise<ApiFailure> {
  let body: Partial<ApiError> = {};
  try {
    body = (await res.json()) as Partial<ApiError>;
  } catch {
    body = {};
  }
  const code = body.code ?? (res.status === 401 ? "signed_out" : "failed");
  return new ApiFailure(body.error ?? "Something went wrong on the server.", code);
}

async function send(path: string, body?: unknown): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiFailure("Could not reach the server. Check the connection and try again.", "failed");
  }
  if (!res.ok) throw await failure(res);
  return res;
}

export async function getConfig(): Promise<Config> {
  return (await send("/api/config")).json() as Promise<Config>;
}

export async function stream(path: string, body: unknown, onEvent: (e: StreamEvent) => void): Promise<void> {
  const res = await send(path, body);
  if (!res.body) throw new ApiFailure("The server sent an empty answer.", "failed");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) if (line.trim() !== "") onEvent(JSON.parse(line) as StreamEvent);
    if (done) break;
  }
  if (buffer.trim() !== "") onEvent(JSON.parse(buffer) as StreamEvent);
}

export interface RunReply {
  run: Run;
  token: string;
}

export async function confirm(token: string, ok: boolean, note?: string): Promise<RunReply> {
  return (await send("/api/runs/confirm", { token, ok, note })).json() as Promise<RunReply>;
}

export async function approve(token: string, reviewer: string, ok: boolean): Promise<RunReply> {
  return (await send("/api/runs/approve", { token, reviewer, ok })).json() as Promise<RunReply>;
}

export async function testChecks(token: string): Promise<FalseClaim[]> {
  const out = (await (await send("/api/runs/test-checks", { token })).json()) as { tests: FalseClaim[] };
  return out.tests;
}
