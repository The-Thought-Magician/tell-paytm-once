import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { sessionSecret, sitePassword } from "./env";
import type { Json } from "./types";

export type Purpose = "run" | "login" | "live";

export const RUN_TTL_MS = 2 * 60 * 60 * 1000;
export const LOGIN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const LIVE_TTL_MS = 2 * 24 * 60 * 60 * 1000;
export const SESSION_COOKIE = "tpo_session";
export const LIVE_COOKIE = "tpo_live";

const MAX_TOKEN_CHARS = 1_000_000;
const MAX_PLAIN_BYTES = 4_000_000;
const MAC_BYTES = 32;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export type Verified = { ok: true; data: Json } | { ok: false; reason: "invalid" | "expired" };

function mac(purpose: Purpose, body: string): Buffer {
  const secret = sessionSecret();
  if (secret === null) throw new Error("SESSION_SECRET is not set");
  const key = createHmac("sha256", secret).update(`tell-paytm-once:${purpose}`).digest();
  return createHmac("sha256", key).update(`${purpose}.${body}`).digest();
}

export function sign(purpose: Purpose, data: unknown, ttlMs: number, now: number = Date.now()): string {
  const plain = Buffer.from(JSON.stringify({ p: purpose, e: now + ttlMs, d: data }), "utf8");
  const body = deflateRawSync(plain).toString("base64url");
  return `${body}.${mac(purpose, body).toString("base64url")}`;
}

export function verify(purpose: Purpose, token: unknown, now: number = Date.now()): Verified {
  const bad = { ok: false, reason: "invalid" } as const;
  if (typeof token !== "string" || token.length > MAX_TOKEN_CHARS) return bad;
  const pieces = token.split(".");
  if (pieces.length !== 2 || !BASE64URL.test(pieces[0]) || !BASE64URL.test(pieces[1])) return bad;
  const given = Buffer.from(pieces[1], "base64url");
  if (given.length !== MAC_BYTES || !timingSafeEqual(given, mac(purpose, pieces[0]))) return bad;
  try {
    const plain = inflateRawSync(Buffer.from(pieces[0], "base64url"), { maxOutputLength: MAX_PLAIN_BYTES });
    const parsed: Json = JSON.parse(plain.toString("utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed) || parsed.p !== purpose || typeof parsed.e !== "number") return bad;
    if (parsed.e <= now) return { ok: false, reason: "expired" };
    return { ok: true, data: parsed.d ?? null };
  } catch {
    return bad;
  }
}

export function readCookie(header: string | null, name: string): string | null {
  for (const piece of (header ?? "").split(";")) {
    const cut = piece.indexOf("=");
    if (cut > 0 && piece.slice(0, cut).trim() === name) return piece.slice(cut + 1).trim();
  }
  return null;
}

export function signedIn(cookieHeader: string | null): boolean {
  return verify("login", readCookie(cookieHeader, SESSION_COOKIE)).ok;
}

export function cookie(name: string, value: string, maxAgeSeconds: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export function sessionCookie(): string {
  return cookie(SESSION_COOKIE, sign("login", { id: randomBytes(8).toString("hex") }, LOGIN_TTL_MS), LOGIN_TTL_MS / 1000);
}

export function clearedSessionCookie(): string {
  return cookie(SESSION_COOKIE, "", 0);
}

export function passwordMatches(candidate: string): boolean {
  const wanted = sitePassword();
  if (wanted === null) return false;
  const digest = (text: string): Buffer => createHash("sha256").update(text, "utf8").digest();
  return timingSafeEqual(digest(candidate), digest(wanted));
}
