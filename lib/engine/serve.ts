import { Failure, stream } from "./api";
import type { Inputs } from "./cases";
import { geminiKey } from "./env";
import { today } from "./limits";
import type { Slot } from "./limits";
import { Conflict, drive, isRunState, snapshot } from "./runs";
import type { RunState } from "./runs";
import { LIVE_COOKIE, LIVE_TTL_MS, RUN_TTL_MS, cookie, readCookie, sign, verify } from "./session";
import type { TraceItem } from "./types";

export function seal(state: RunState): string {
  return sign("run", state, RUN_TTL_MS);
}

export function open(token: unknown): RunState {
  const checked = verify("run", token);
  if (!checked.ok) {
    if (checked.reason === "expired") throw new Failure(410, "expired", "This run has expired. Start again.");
    throw new Failure(400, "bad_request", "This step is not valid. Start again.");
  }
  if (!isRunState(checked.data)) throw new Failure(400, "bad_request", "This step is not valid. Start again.");
  return checked.data;
}

export function runStream(
  request: Request,
  state: RunState,
  inputs: Inputs | null,
  answer: string | null,
  slot: Extract<Slot, { ok: true }> | null,
  headers?: HeadersInit,
): Response {
  return stream(
    request,
    async (send, signal) => {
      try {
        const hooks = {
          onTrace: (item: TraceItem): void => send({ type: "trace", item }),
          onWait: (seconds: number): void => send({ type: "wait", seconds }),
          signal,
          apiKey: geminiKey(),
        };
        await drive(state, hooks, inputs, answer);
        send({ type: "run", run: snapshot(state), token: seal(state) });
      } finally {
        slot?.release();
      }
    },
    headers,
  );
}

export function conflicts<T>(action: () => T): T {
  try {
    return action();
  } catch (err) {
    if (err instanceof Conflict) throw new Failure(409, "conflict", err.message);
    throw err;
  }
}

export function liveUsed(request: Request): number {
  const checked = verify("live", readCookie(request.headers.get("cookie"), LIVE_COOKIE));
  const data = checked.ok ? checked.data : null;
  if (typeof data !== "object" || data === null || Array.isArray(data)) return 0;
  return data.d === today() && typeof data.n === "number" ? data.n : 0;
}

export function liveCookie(count: number): string {
  return cookie(LIVE_COOKIE, sign("live", { d: today(), n: count }, LIVE_TTL_MS), LIVE_TTL_MS / 1000);
}
