import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as configRoute } from "../app/api/config/route";
import { POST as loginRoute } from "../app/api/login/route";
import { POST as logoutRoute } from "../app/api/logout/route";
import { POST as answerRoute } from "../app/api/runs/answer/route";
import { POST as approveRoute } from "../app/api/runs/approve/route";
import { POST as confirmRoute } from "../app/api/runs/confirm/route";
import { POST as runsRoute } from "../app/api/runs/route";
import { POST as testChecksRoute } from "../app/api/runs/test-checks/route";
import { proxy, config as proxyConfig } from "../proxy";
import { activeLive, resetLimits, takeSlot } from "../lib/engine/limits";
import { LIVE_COOKIE, LIVE_TTL_MS, RUN_TTL_MS, SESSION_COOKIE, sessionCookie, sign, verify } from "../lib/engine/session";
import { liveCookie } from "../lib/engine/serve";
import type { Json } from "../lib/engine/types";
import { call, fetchTurn, goodFindings, submitTurn, turn } from "./scripted";
import { KEY, PASSWORD, body, cleanup, configure, finalRun, gemini, post, request, signedIn } from "./web";

beforeEach(() => configure());
afterEach(cleanup);

const UPLOAD = { mode: "live", audio_b64: "QQ==", audio_mime: "audio/wav", image_b64: "QQ==", image_mime: "image/png" };
const ASK = turn(call("ask_customer", { question_hi: "क्या?", question_en: "What?" }));

async function waitingUpload() {
  gemini([ASK, fetchTurn(), submitTurn(goodFindings())]);
  return finalRun(await post(runsRoute, "/api/runs", UPLOAD));
}

async function replayToken(): Promise<string> {
  return (await finalRun(await post(runsRoute, "/api/runs", { mode: "replay", case: "police-call" }))).token;
}

function flip(text: string, at: number): string {
  return text.slice(0, at) + (text[at] === "A" ? "B" : "A") + text.slice(at + 1);
}

describe("the run token", () => {
  test("an edited payload is refused", async () => {
    const token = await replayToken();
    const [data, mac] = token.split(".");
    for (const edited of [`${flip(data, 10)}.${mac}`, `${flip(data, 0)}.${mac}`, `${data}A.${mac}`, `${data.slice(0, -2)}.${mac}`]) {
      const response = await post(confirmRoute, "/api/runs/confirm", { token: edited, ok: true });
      expect(response.status).toBe(400);
      expect(await body(response)).toMatchObject({ code: "bad_request" });
    }
  });

  test("an edited signature, a truncated token and a swapped signature are refused", async () => {
    const first = await replayToken();
    const second = await replayToken();
    const [data, mac] = first.split(".");
    const tokens = [`${data}.${flip(mac, 5)}`, `${data}.${mac.slice(0, -1)}`, `${data}.`, data, `${data}.${second.split(".")[1]}`, `${second.split(".")[0]}.${mac}`, `${first}.x`];
    for (const token of tokens) expect((await post(confirmRoute, "/api/runs/confirm", { token, ok: true })).status, token.slice(-12)).toBe(400);
  });

  test("a token signed with another secret is refused", async () => {
    const token = await replayToken();
    configure({ SESSION_SECRET: "another-secret-another-secret-another-secret" });
    const response = await post(confirmRoute, "/api/runs/confirm", { token, ok: true });
    expect(response.status).toBe(400);
  });

  test("an expired token is refused with the code expired", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const token = await replayToken();
    vi.setSystemTime(Date.now() + RUN_TTL_MS - 1000);
    expect((await post(confirmRoute, "/api/runs/confirm", { token, ok: true })).status).toBe(200);
    vi.setSystemTime(Date.now() + 2000);
    const response = await post(confirmRoute, "/api/runs/confirm", { token, ok: true });
    expect(response.status).toBe(410);
    expect(await body(response)).toMatchObject({ code: "expired", error: "This run has expired. Start again." });
  });

  test("a new token is issued at each step, with a fresh two hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const token = await replayToken();
    vi.setSystemTime(Date.now() + RUN_TTL_MS - 1000);
    const step = await body<{ token: string }>(await post(confirmRoute, "/api/runs/confirm", { token, ok: true }));
    vi.setSystemTime(Date.now() + RUN_TTL_MS - 1000);
    expect((await post(approveRoute, "/api/runs/approve", { token: step.token, reviewer: "A", ok: true })).status).toBe(200);
  });

  test("a login cookie cannot be used as a run token, and a run token cannot be used as a login cookie", async () => {
    const cookie = signedIn().split("=")[1];
    expect((await post(confirmRoute, "/api/runs/confirm", { token: cookie, ok: true })).status).toBe(400);
    const token = await replayToken();
    const response = await configRoute(request("GET", "/api/config", undefined, { cookie: `${SESSION_COOKIE}=${token}` }));
    expect(response.status).toBe(401);
    const live = liveCookie(1).split(";")[0].split("=")[1];
    expect((await configRoute(request("GET", "/api/config", undefined, { cookie: `${SESSION_COOKIE}=${live}` }))).status).toBe(401);
    expect(verify("run", cookie)).toEqual({ ok: false, reason: "invalid" });
    expect(verify("login", token)).toEqual({ ok: false, reason: "invalid" });
  });

  test("a run token bound to uploaded files refuses other files", async () => {
    const waiting = await waitingUpload();
    const files = { audio_b64: "QQ==", audio_mime: "audio/wav", image_b64: "QQ==", image_mime: "image/png" };
    const answer = (extra: { [key: string]: string }) => post(answerRoute, "/api/runs/answer", { token: waiting.token, text: "ok", ...files, ...extra });
    const swaps: { [key: string]: string }[] = [{ audio_b64: "QUI=" }, { image_b64: "QUI=" }, { audio_mime: "audio/webm" }, { image_mime: "image/jpeg" }];
    for (const swap of swaps) {
      const response = await answer(swap);
      expect(response.status, JSON.stringify(swap)).toBe(409);
      expect(await body(response)).toMatchObject({ code: "conflict" });
    }
    const missing = await post(answerRoute, "/api/runs/answer", { token: waiting.token, text: "ok" });
    expect(missing.status).toBe(400);
    expect((await finalRun(await answer({}))).run.status).toBe("confirm");
  });

  test("a case run takes no files", async () => {
    gemini([ASK]);
    const waiting = await finalRun(await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }));
    const response = await post(answerRoute, "/api/runs/answer", { token: waiting.token, text: "ok", audio_b64: "QQ==", audio_mime: "audio/wav", image_b64: "QQ==", image_mime: "image/png" });
    expect(response.status).toBe(400);
  });

  test("a token that inflates past the size cap is refused even when it is signed", () => {
    const bomb = sign("run", { filler: "a".repeat(8_000_000) }, RUN_TTL_MS);
    expect(bomb.length).toBeLessThan(100_000);
    expect(verify("run", bomb)).toEqual({ ok: false, reason: "invalid" });
    expect(verify("run", sign("run", { fine: true }, RUN_TTL_MS))).toEqual({ ok: true, data: { fine: true } });
  });

  test("a signed token that is not a run state is refused", async () => {
    const response = await post(confirmRoute, "/api/runs/confirm", { token: sign("run", { id: "x" }, RUN_TTL_MS), ok: true });
    expect(response.status).toBe(400);
  });
});

describe("login", () => {
  test("the right password sets a signed cookie that works", async () => {
    const response = await post(loginRoute, "/api/login", { password: PASSWORD }, { cookie: null });
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ ok: true });
    const set = response.headers.get("set-cookie") ?? "";
    expect(set).toMatch(/^tpo_session=[A-Za-z0-9_.-]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=604800$/);
    expect((await configRoute(request("GET", "/api/config", undefined, { cookie: set.split(";")[0] }))).status).toBe(200);
  });

  test("the cookie is Secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await post(loginRoute, "/api/login", { password: PASSWORD }, { cookie: null });
    expect(response.headers.get("set-cookie")).toMatch(/; Secure$/);
  });

  test("a wrong password gets a 401 after a short wait and no cookie", async () => {
    const started = Date.now();
    const response = await post(loginRoute, "/api/login", { password: "wrong" }, { cookie: null });
    expect(Date.now() - started).toBeGreaterThanOrEqual(350);
    expect(response.status).toBe(401);
    expect(await body(response)).toMatchObject({ code: "signed_out" });
    expect(response.headers.get("set-cookie")).toBeNull();
    expect((await post(loginRoute, "/api/login", { password: `${PASSWORD} ` }, { cookie: null })).status).toBe(401);
  });

  test("a bad body is refused", async () => {
    const payloads: Json[] = [{}, { password: 5 }, { password: "" }, { password: "x".repeat(201) }, { password: "a", extra: 1 }];
    for (const payload of payloads) {
      expect((await post(loginRoute, "/api/login", payload, { cookie: null })).status).toBe(400);
    }
  });

  test("correct sign-ins never use up the tries, so one shared address can sign many people in", async () => {
    for (let i = 0; i < 25; i += 1) expect((await post(loginRoute, "/api/login", { password: PASSWORD }, { cookie: null, headers: { "x-forwarded-for": "9.9.9.9" } })).status).toBe(200);
  });

  test("ten tries in ten minutes per address, then a wait", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const from = (ip: string) => ({ cookie: null, headers: { "x-forwarded-for": ip } });
    for (let i = 0; i < 10; i += 1) expect((await post(loginRoute, "/api/login", { password: "wrong" }, from("1.2.3.4"))).status).toBe(401);
    const blocked = await post(loginRoute, "/api/login", { password: PASSWORD }, from("1.2.3.4"));
    expect(blocked.status).toBe(429);
    expect((await post(loginRoute, "/api/login", { password: PASSWORD }, from("5.6.7.8"))).status).toBe(200);
    vi.setSystemTime(Date.now() + 10 * 60 * 1000 + 1);
    expect((await post(loginRoute, "/api/login", { password: PASSWORD }, from("1.2.3.4"))).status).toBe(200);
  });

  test("a login cookie expires on the server after seven days, whatever the browser does", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const cookie = sessionCookie().split(";")[0];
    vi.setSystemTime(Date.now() + 7 * 24 * 3600 * 1000 - 1000);
    expect((await configRoute(request("GET", "/api/config", undefined, { cookie }))).status).toBe(200);
    vi.setSystemTime(Date.now() + 2000);
    expect((await configRoute(request("GET", "/api/config", undefined, { cookie }))).status).toBe(401);
  });

  test("an edited login cookie is refused", async () => {
    const cookie = signedIn();
    expect((await configRoute(request("GET", "/api/config", undefined, { cookie: flip(cookie, 20) }))).status).toBe(401);
  });

  test("logout clears the cookie", async () => {
    const response = await post(logoutRoute, "/api/logout", {});
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toMatch(/^tpo_session=; .*Max-Age=0/);
  });
});

describe("signed-out access", () => {
  const routes: [string, () => Promise<Response>][] = [
    ["config", () => configRoute(request("GET", "/api/config", undefined, { cookie: null }))],
    ["runs", () => post(runsRoute, "/api/runs", { mode: "replay", case: "police-call" }, { cookie: null })],
    ["answer", () => post(answerRoute, "/api/runs/answer", { token: "x", text: "x" }, { cookie: null })],
    ["confirm", () => post(confirmRoute, "/api/runs/confirm", { token: "x", ok: true }, { cookie: null })],
    ["test-checks", () => post(testChecksRoute, "/api/runs/test-checks", { token: "x" }, { cookie: null })],
    ["approve", () => post(approveRoute, "/api/runs/approve", { token: "x", reviewer: "A", ok: true }, { cookie: null })],
    ["logout", () => post(logoutRoute, "/api/logout", {}, { cookie: null })],
  ];

  test.each(routes)("the %s route checks the cookie itself", async (_, send) => {
    const response = await send();
    expect(response.status).toBe(401);
    expect(await body(response)).toEqual({ error: "Please sign in first.", code: "signed_out" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  test("a signed-out page redirects to the fixed login path and nothing else", () => {
    for (const path of ["/", "/anything?next=https://evil.example", "//evil.example", "/cases/police-call/voice.wav", "/_next/image?url=%2Fcases%2Fpolice-call%2Fscreenshot.png&w=64&q=75"]) {
      const response = proxy(new NextRequest(`http://localhost${path}`));
      expect(response.status, path).toBe(307);
      expect(response.headers.get("location")).toBe("http://localhost/login");
    }
  });

  test("signed-out API calls through the proxy get 401", async () => {
    for (const path of ["/api/config", "/api/runs", "/api/other"]) {
      const response = proxy(new NextRequest(`http://localhost${path}`));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Please sign in first.", code: "signed_out" });
    }
  });

  test("the login page and the login call stay open, and signed-in visitors pass", () => {
    for (const path of ["/login", "/api/login"]) expect(proxy(new NextRequest(`http://localhost${path}`)).headers.get("x-middleware-next")).toBe("1");
    for (const path of ["/", "/cases/police-call/voice.wav", "/api/config"]) {
      const response = proxy(new NextRequest(`http://localhost${path}`, { headers: { cookie: signedIn() } }));
      expect(response.headers.get("x-middleware-next"), path).toBe("1");
    }
  });

  test("the matcher leaves only Next's static build files and the icon out", () => {
    const [source] = proxyConfig.matcher;
    const covered = new RegExp(`^${source}$`);
    for (const path of ["/", "/login", "/api/config", "/cases/police-call/voice.wav", "/_next/image", "/_next/data/x.json", "/favicon.ico"]) expect(covered.test(path), path).toBe(true);
    for (const path of ["/_next/static/chunks/main.js", "/icon.svg"]) expect(covered.test(path), path).toBe(false);
  });
});

describe("missing configuration", () => {
  const broken: [string, { [name: string]: string }][] = [
    ["no password", { SITE_PASSWORD: "" }],
    ["no secret", { SESSION_SECRET: "" }],
    ["a secret under 32 characters", { SESSION_SECRET: "x".repeat(31) }],
  ];

  test.each(broken)("with %s the API refuses everyone", async (_, over) => {
    const cookie = signedIn();
    configure(over);
    const responses = [
      await post(loginRoute, "/api/login", { password: PASSWORD }, { cookie: null }),
      await configRoute(request("GET", "/api/config", undefined, { cookie })),
      await post(runsRoute, "/api/runs", { mode: "replay", case: "police-call" }, { cookie }),
      await post(confirmRoute, "/api/runs/confirm", { token: "x", ok: true }, { cookie }),
    ];
    for (const response of responses) {
      expect(response.status).toBe(503);
      expect(await body(response)).toEqual({ error: "This site is not set up yet.", code: "failed" });
    }
  });

  test.each(broken)("with %s the proxy refuses pages, the login page and the API", async (_, over) => {
    const cookie = signedIn();
    configure(over);
    for (const path of ["/", "/login", "/cases/police-call/voice.wav"]) {
      const response = proxy(new NextRequest(`http://localhost${path}`, { headers: { cookie } }));
      expect(response.status, path).toBe(503);
      expect(await response.text()).toBe("This site is not set up yet.");
    }
    for (const path of ["/api/login", "/api/config"]) {
      const response = proxy(new NextRequest(`http://localhost${path}`, { headers: { cookie } }));
      expect(response.status, path).toBe(503);
      expect(await response.json()).toEqual({ error: "This site is not set up yet.", code: "failed" });
    }
  });

  test("a missing Gemini key only switches live runs off", async () => {
    configure({ GEMINI_API_KEY: "" });
    expect((await post(runsRoute, "/api/runs", { mode: "replay", case: "police-call" })).status).toBe(200);
  });
});

describe("live limits", () => {
  const withCount = (count: number) => `${signedIn()}; ${liveCookie(count).split(";")[0]}`;

  test("twelve live runs per visitor per day, counted in a signed cookie", async () => {
    gemini([fetchTurn(), submitTurn(goodFindings())]);
    const response = await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }, { cookie: withCount(11) });
    expect(response.status).toBe(200);
    const set = response.headers.get("set-cookie") ?? "";
    expect(set).toMatch(/^tpo_live=.*HttpOnly; SameSite=Lax/);
    await response.text();
    const cookie = `${signedIn()}; ${set.split(";")[0]}`;
    const refused = await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }, { cookie });
    expect(refused.status).toBe(429);
    const failure = await body<{ error: string; code: string }>(refused);
    expect(failure.code).toBe("live_limit");
    expect(failure.error).toContain("recorded case");
    expect((await body<{ live_left: number }>(await configRoute(request("GET", "/api/config", undefined, { cookie })))).live_left).toBe(0);
    expect((await body<{ live_left: number }>(await configRoute(request("GET", "/api/config", undefined, { cookie: withCount(5) })))).live_left).toBe(7);
  });

  test("a recorded run does not count, and the count starts again the next day", async () => {
    expect((await post(runsRoute, "/api/runs", { mode: "replay", case: "police-call" }, { cookie: withCount(12) })).status).toBe(200);
    vi.useFakeTimers({ toFake: ["Date"] });
    const cookie = withCount(12);
    vi.setSystemTime(Date.now() + 24 * 3600 * 1000);
    expect((await body<{ live_left: number }>(await configRoute(request("GET", "/api/config", undefined, { cookie })))).live_left).toBe(12);
  });

  test("a live cookie from another purpose or another secret counts for nothing", async () => {
    const forged = `${LIVE_COOKIE}=${sign("login", { d: "2027-01-01", n: 12 }, LIVE_TTL_MS)}`;
    const cookie = `${signedIn()}; ${forged}`;
    expect((await body<{ live_left: number }>(await configRoute(request("GET", "/api/config", undefined, { cookie })))).live_left).toBe(12);
  });

  test("two live runs at once, and the third is turned away with a plain message", async () => {
    const upstream = gemini([], true);
    const first = await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" });
    const second = await post(runsRoute, "/api/runs", { mode: "live", case: "missing-mixer" });
    await vi.waitFor(() => expect(upstream.calls).toHaveLength(2));
    expect(activeLive()).toBe(2);
    const third = await post(runsRoute, "/api/runs", { mode: "live", case: "wrong-transfer" });
    expect(third.status).toBe(429);
    const failure = await body<{ error: string; code: string }>(third);
    expect(failure).toMatchObject({ code: "live_limit" });
    expect(failure.error).toContain("recorded case");
    expect((await post(runsRoute, "/api/runs", { mode: "replay", case: "police-call" })).status).toBe(200);
    await first.body?.cancel();
    await vi.waitFor(() => expect(activeLive()).toBe(1));
    await second.body?.cancel();
    await vi.waitFor(() => expect(activeLive()).toBe(0));
  });

  test("an answer that resumes Gemini needs a free slot too", async () => {
    gemini([ASK]);
    const waiting = await finalRun(await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }));
    expect(activeLive()).toBe(0);
    const a = takeSlot(true);
    const b = takeSlot(true);
    expect(a.ok && b.ok).toBe(true);
    const refused = await post(answerRoute, "/api/runs/answer", { token: waiting.token, text: "ok" });
    expect(refused.status).toBe(429);
    expect(await body(refused)).toMatchObject({ code: "live_limit" });
  });

  test("thirty live runs an hour per server instance", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = Date.now();
    for (let i = 0; i < 30; i += 1) {
      const slot = takeSlot(true, start + i * 1000);
      expect(slot.ok).toBe(true);
      if (slot.ok) slot.release();
    }
    const blocked = takeSlot(true, start + 31_000);
    expect(blocked.ok).toBe(false);
    expect(takeSlot(false, start + 31_000).ok).toBe(true);
    resetLimits();
    expect(takeSlot(true, start + 3_700_000).ok).toBe(true);
  });

  test("a slot is released once, even if released twice", () => {
    const slot = takeSlot(true);
    if (!slot.ok) throw new Error("no slot");
    slot.release();
    slot.release();
    expect(activeLive()).toBe(0);
  });
});

describe("a client that goes away", () => {
  test("stops the Gemini work and frees the slot", async () => {
    const upstream = gemini([fetchTurn()], true);
    const response = await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" });
    const reader = response.body?.getReader();
    if (!reader) throw new Error("no stream");
    const first = await reader.read();
    expect(first.done).toBe(false);
    await vi.waitFor(() => expect(upstream.calls).toHaveLength(2));
    expect(upstream.calls[1].signal?.aborted).toBe(false);
    expect(activeLive()).toBe(1);
    await reader.cancel();
    expect(upstream.calls[1].signal?.aborted).toBe(true);
    await vi.waitFor(() => expect(activeLive()).toBe(0));
    expect(upstream.calls).toHaveLength(2);
  });

  test("the request signal stops it too", async () => {
    const upstream = gemini([], true);
    const abort = new AbortController();
    const response = await runsRoute(new Request("http://localhost/api/runs", {
      method: "POST",
      headers: { origin: "http://localhost", cookie: signedIn() },
      body: JSON.stringify({ mode: "live", case: "police-call" }),
      signal: abort.signal,
    }));
    await vi.waitFor(() => expect(upstream.calls).toHaveLength(1));
    abort.abort();
    await vi.waitFor(() => expect(activeLive()).toBe(0));
    expect(upstream.calls[0].signal?.aborted).toBe(true);
    await response.body?.cancel();
  });
});

describe("unexpected errors", () => {
  test("return a plain message, never a stack, a key or an upstream body", async () => {
    const logged: unknown[][] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void logged.push(args));
    class Broken extends Request {
      override get headers(): Headers {
        throw new TypeError(`boom ${KEY} at /home/secret/file.ts:1`);
      }
    }
    const response = await runsRoute(new Broken("http://localhost/api/runs", { method: "POST", body: "{}" }));
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ error: "Something went wrong on the server", code: "failed" });
    expect(JSON.stringify(logged)).not.toContain(KEY);
    expect(logged).toEqual([["request failed:", "TypeError"]]);
  });

  test("a model that fails in an odd way ends the run as failed, with a plain message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ functionCall: { name: "submit_findings", args: null } }] } }] }), { status: 200 })));
    const { run } = await finalRun(await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }));
    expect(run.status).not.toBe("confirm");
    expect(JSON.stringify(run)).not.toContain(KEY);
  });
});
