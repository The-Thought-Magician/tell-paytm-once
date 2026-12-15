import { dayOf, isoDay } from "./time";

export const DAY_LIMIT = 12;
export const HOUR_LIMIT = 30;
export const CONCURRENT_LIMIT = 2;
const HOUR_MS = 3_600_000;
const LOGIN_WINDOW_MS = 600_000;
const LOGIN_TRIES = 10;
export const LIVE_BUSY = "Live runs are busy right now. Try the recorded case instead.";
export const LIVE_DAY_USED = "You have used today's live runs. Try the recorded case instead.";

// These counters live in this server instance's memory, so another instance counts for itself.
let active = 0;
let started: number[] = [];
let logins = new Map<string, number[]>();

export function resetLimits(): void {
  active = 0;
  started = [];
  logins = new Map();
}

export function activeLive(): number {
  return active;
}

export function today(now: number = Date.now()): string {
  return isoDay(dayOf(now));
}

export type Slot = { ok: true; release: () => void } | { ok: false; message: string };

export function takeSlot(newRun: boolean, now: number = Date.now()): Slot {
  started = started.filter((t) => now - t < HOUR_MS);
  if (active >= CONCURRENT_LIMIT || (newRun && started.length >= HOUR_LIMIT)) return { ok: false, message: LIVE_BUSY };
  active += 1;
  if (newRun) started.push(now);
  let released = false;
  return {
    ok: true,
    release: () => {
      if (!released) active -= 1;
      released = true;
    },
  };
}

const recentFails = (ip: string, now: number): number[] => (logins.get(ip) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS);

export function loginAllowed(ip: string, now: number = Date.now()): boolean {
  return recentFails(ip, now).length < LOGIN_TRIES;
}

// Only wrong passwords count, so many people behind one Wi-Fi address can all sign in.
export function loginFailed(ip: string, now: number = Date.now()): void {
  if (logins.size > 5000) logins = new Map([...logins].filter(([key]) => recentFails(key, now).length > 0));
  logins.set(ip, [...recentFails(ip, now), now]);
}
