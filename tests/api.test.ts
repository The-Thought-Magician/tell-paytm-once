import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as configRoute } from "../app/api/config/route";
import { POST as answerRoute } from "../app/api/runs/answer/route";
import { POST as approveRoute } from "../app/api/runs/approve/route";
import { POST as confirmRoute } from "../app/api/runs/confirm/route";
import { POST as runsRoute } from "../app/api/runs/route";
import { POST as testChecksRoute } from "../app/api/runs/test-checks/route";
import { KEY, body, cleanup, configure, events, finalRun, gemini, post, replies, request } from "./web";
import { fetchTurn, goodFindings, submitTurn, turn, call } from "./scripted";
import config from "../next.config";
import type { Json } from "../lib/engine/types";

beforeEach(() => configure());
afterEach(cleanup);

const UPLOAD = { mode: "live", audio_b64: "QQ==", audio_mime: "audio/wav", image_b64: "QQ==", image_mime: "image/png" };

async function recorded(id = "police-call") {
  return finalRun(await post(runsRoute, "/api/runs", { mode: "replay", case: id }));
}

async function asked() {
  gemini([turn(call("ask_customer", { question_hi: "क्या?", question_en: "What?" })), fetchTurn(), submitTurn(goodFindings())]);
  return finalRun(await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }));
}

describe("a recorded run", () => {
  test("streams to confirm, then confirm and approve work", async () => {
    const { run, token, all } = await recorded();
    expect(all.at(-1)?.type).toBe("run");
    expect(all.slice(0, -1).every((e) => e.type === "trace")).toBe(true);
    expect(run.trace.map((t) => t.n)).toEqual(run.trace.map((_, i) => i + 1));
    expect(run.status).toBe("confirm");
    expect(run.mode).toBe("replay");
    expect(run.case_id).toBe("police-call");
    expect(run.route?.route).toBe("fraud_report");
    expect(Object.keys(run.route ?? {}).sort()).toEqual(["label", "route", "wording"]);
    expect(run.checks.every((c) => c.ok)).toBe(true);
    expect(run.question).toBeNull();
    expect(run.reports).toEqual({});

    const confirmed = await body<{ run: typeof run; token: string }>(await post(confirmRoute, "/api/runs/confirm", { token, ok: true }));
    const staff = confirmed.run;
    expect(staff.status).toBe("staff");
    expect(Object.keys(staff.reports)).toEqual(["bank", "cyber"]);
    expect(staff.compensation?.wording).toBe("May qualify for up to ₹15,300. The bank decides.");
    expect(staff.tracker[0].ref).toBe("");

    const approved = await body<{ run: typeof run; token: string }>(await post(approveRoute, "/api/runs/approve", { token: confirmed.token, reviewer: "Asha", ok: true }));
    const done = approved.run;
    expect(done.status).toBe("done");
    const refs = done.tracker.map((i) => i.ref);
    expect(refs[0]).toMatch(/^DEMO-BANK-\d{4}$/);
    expect(refs[1]).toBe(refs[0]?.replace("BANK", "1930"));
    expect(refs[2]).toBe("");
    expect(done.approvals[0].references.every((r) => r.state === "simulated, not sent")).toBe(true);
    expect(done.case_hash).not.toBe(staff.case_hash);
    expect(done.case_hash).toMatch(/^[0-9a-f]{64}$/);

    const tested = await body<{ tests: { title: string; changed: string; checks: { ok: boolean }[] }[] }>(
      await post(testChecksRoute, "/api/runs/test-checks", { token: approved.token }),
    );
    expect(tested.tests).toHaveLength(3);
    for (const t of tested.tests) expect(t.checks.some((c) => !c.ok)).toBe(true);
  });

  test("the reference digits are the same for every reference of one run and come from the run id", async () => {
    const { run, token } = await recorded("missing-mixer");
    const staff = await body<{ run: typeof run; token: string }>(await post(confirmRoute, "/api/runs/confirm", { token, ok: true }));
    const done = await body<{ run: typeof run }>(await post(approveRoute, "/api/runs/approve", { token: staff.token, reviewer: "A", ok: true }));
    expect(done.run.tracker[0].ref).toBe(`DEMO-SHOP-${Number.parseInt(run.id.slice(0, 8), 16) % 10000}`.replace(/-(\d{1,3})$/, (_, n: string) => `-${n.padStart(4, "0")}`));
  });

  test("test-checks returns only the tests, so the run stays as it was, and it is refused while the run waits for an answer", async () => {
    const waiting = await asked();
    expect((await post(testChecksRoute, "/api/runs/test-checks", { token: waiting.token })).status).toBe(409);
    const { token } = await recorded();
    const first = await body(await post(testChecksRoute, "/api/runs/test-checks", { token }));
    expect(Object.keys(first)).toEqual(["tests"]);
    expect(await body(await post(testChecksRoute, "/api/runs/test-checks", { token }))).toEqual(first);
    expect((await post(confirmRoute, "/api/runs/confirm", { token, ok: true })).status).toBe(200);
  });

  test("a customer can decline to confirm", async () => {
    const { token } = await recorded();
    const staff = await body<{ run: { status: string; route: { route: string }; reports: object }; token: string }>(await post(confirmRoute, "/api/runs/confirm", { token, ok: false, note: "amount is wrong" }));
    expect([staff.run.status, staff.run.route.route, staff.run.reports]).toEqual(["staff", "staff_review", {}]);
    const done = await body<{ run: { approvals: { references: object[] }[] } }>(await post(approveRoute, "/api/runs/approve", { token: staff.token, reviewer: "Asha", ok: true }));
    expect(done.run.approvals[0].references).toEqual([]);
  });

  test("a step in the wrong state is a conflict", async () => {
    const waiting = await asked();
    expect((await post(confirmRoute, "/api/runs/confirm", { token: waiting.token, ok: true })).status).toBe(409);
    expect((await post(approveRoute, "/api/runs/approve", { token: waiting.token, reviewer: "A", ok: true })).status).toBe(409);
    const { token } = await recorded();
    const refused = await post(answerRoute, "/api/runs/answer", { token, text: "late" });
    expect(refused.status).toBe(409);
    expect(await body(refused)).toMatchObject({ code: "conflict" });
    expect((await post(approveRoute, "/api/runs/approve", { token, reviewer: "A", ok: true })).status).toBe(409);
  });

  test("every recording replays to the expected answer", async () => {
    for (const [id, category, payment] of [["police-call", "coercion", "PAY-7001"], ["missing-mixer", "merchant_dispute", "PAY-7002"], ["wrong-transfer", "deception", "PAY-7003"]]) {
      const { run } = await recorded(id);
      expect([run.accepted, run.findings?.category, run.findings?.payment_id]).toEqual([true, category, payment]);
    }
  });
});

describe("a live run", () => {
  test("from the case files sends the audio and image to Gemini and streams the trace", async () => {
    const upstream = gemini([fetchTurn(), submitTurn(goodFindings())]);
    const { run, all } = await finalRun(await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }));
    expect(run.status).toBe("confirm");
    expect(run.mode).toBe("live");
    expect(all.filter((e) => e.type === "trace").length).toBe(run.trace.length);
    const first = upstream.calls[0].body.contents;
    const parts = Array.isArray(first) && typeof first[0] === "object" && first[0] !== null && !Array.isArray(first[0]) && Array.isArray(first[0].parts) ? first[0].parts : [];
    expect(parts.map((p) => (typeof p === "object" && p !== null && !Array.isArray(p) && typeof p.inlineData === "object" && p.inlineData !== null && !Array.isArray(p.inlineData) ? p.inlineData.mimeType : "text"))).toEqual(["audio/wav", "image/png", "text"]);
    expect(upstream.calls[0].headers.get("x-goog-api-key")).toBe(KEY);
  });

  test("from uploads works", async () => {
    gemini([fetchTurn(), submitTurn(goodFindings())]);
    const { run } = await finalRun(await post(runsRoute, "/api/runs", UPLOAD));
    expect([run.status, run.case_id]).toEqual(["confirm", null]);
  });

  test("a question stops the stream with a token, and the answer continues it", async () => {
    const upstream = gemini([turn(call("ask_customer", { question_hi: "क्या?", question_en: "What?" })), fetchTurn(), submitTurn(goodFindings())]);
    const waiting = await finalRun(await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }));
    expect(waiting.run.status).toBe("waiting_customer");
    expect(waiting.run.question).toEqual({ question_hi: "क्या?", question_en: "What?" });
    expect(waiting.run.trace.at(-1)?.kind).toBe("ask");
    const answered = await finalRun(await post(answerRoute, "/api/runs/answer", { token: waiting.token, text: "उसने मुझे डराया" }));
    expect(answered.run.status).toBe("confirm");
    expect(answered.run.question).toBeNull();
    expect(answered.run.trace.map((t) => t.n)).toEqual(answered.run.trace.map((_, i) => i + 1));
    expect(answered.run.trace.filter((t) => t.kind === "answer").map((t) => t.text)).toEqual(["उसने मुझे डराया"]);
    expect(answered.all.filter((e) => e.type === "trace")).toHaveLength(answered.run.trace.length - waiting.run.trace.length);
    expect(JSON.stringify(upstream.calls[1].body.contents)).toContain("उसने मुझे डराया");
    expect(JSON.stringify(upstream.calls[1].body.contents)).toContain("inlineData");
  });

  test("the token holds no audio or image bytes", async () => {
    gemini([turn(call("ask_customer", { question_hi: "क्या?", question_en: "What?" }))]);
    const waiting = await finalRun(await post(runsRoute, "/api/runs", UPLOAD));
    expect(waiting.token.length).toBeLessThan(20000);
    expect(JSON.stringify(waiting.run)).not.toContain("inlineData");
  });

  test("bad uploads are refused", async () => {
    const changes: { [key: string]: Json }[] = [
      { audio_b64: "not base64!" }, { audio_b64: "" }, { audio_b64: "QQ" }, { audio_mime: "text/html" }, { audio_mime: "audio/flac" }, { image_mime: 5 },
      { image_mime: "image/gif" }, { image_b64: null }, { case: "police-call" },
    ];
    for (const change of changes) expect((await post(runsRoute, "/api/runs", { ...UPLOAD, ...change })).status).toBe(400);
    const big = (bytes: number) => Buffer.alloc(bytes).toString("base64");
    expect((await post(runsRoute, "/api/runs", { ...UPLOAD, audio_b64: big(3 * 1024 * 1024 + 3) })).status).toBe(413);
    expect((await post(runsRoute, "/api/runs", { ...UPLOAD, image_b64: big(1.5 * 1024 * 1024 + 3) })).status).toBe(413);
  });

  test("big files that fit the 4 MB body are accepted, and the body limit bites before the 3 MB audio limit", async () => {
    gemini([fetchTurn(), submitTurn(goodFindings())]);
    const upload = { ...UPLOAD, audio_b64: Buffer.alloc(2 * 1024 * 1024).toString("base64"), image_b64: Buffer.alloc(0.8 * 1024 * 1024).toString("base64") };
    expect((await finalRun(await post(runsRoute, "/api/runs", upload))).run.status).toBe("confirm");
    const both = { ...UPLOAD, audio_b64: Buffer.alloc(3 * 1024 * 1024).toString("base64"), image_b64: Buffer.alloc(1.5 * 1024 * 1024).toString("base64") };
    expect((await post(runsRoute, "/api/runs", both)).status).toBe(413);
  });

  test("three bad submissions go to staff review and can be approved", async () => {
    gemini([
      submitTurn({ category: "nonsense", facts: "not a list" }),
      submitTurn({ category: null, facts: 5, category_evidence: "x" }),
      submitTurn({ facts: [null], summary_en: 3 }),
    ]);
    const { run, token } = await finalRun(await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }));
    expect([run.status, run.route?.route, run.accepted, run.findings]).toEqual(["staff", "staff_review", false, null]);
    expect(run.category_plain.en).toBe("We could not tell what kind of problem this is.");
    const done = await body<{ run: { status: string } }>(await post(approveRoute, "/api/runs/approve", { token, reviewer: "R", ok: true }));
    expect(done.run.status).toBe("done");
  });

  test("the key never reaches a response, the waits are announced, and a failed run says so plainly", async () => {
    replies([[429, { error: { message: `bad key ${KEY}` } }]]);
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const response = await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" });
    const reading = events(response);
    for (const seconds of [5, 20, 35]) await vi.advanceTimersByTimeAsync(seconds * 1000);
    const all = await reading;
    expect(all.flatMap((e) => (e.type === "wait" ? [e.seconds] : []))).toEqual([5, 20, 35]);
    const last = all.at(-1);
    expect(last?.type === "run" ? [last.run.status, last.run.error] : null).toEqual(["failed", "Gemini returned HTTP 429"]);
    expect(JSON.stringify(all)).not.toContain(KEY);
    expect(await (await configRoute(request("GET", "/api/config", undefined))).text()).not.toContain(KEY);
  });

  test("live needs a key", async () => {
    configure({ GEMINI_API_KEY: "" });
    const refused = await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" });
    expect(refused.status).toBe(400);
    expect(await body(refused)).toMatchObject({ code: "live_off" });
    expect((await body<{ live: boolean }>(await configRoute(request("GET", "/api/config", undefined)))).live).toBe(false);
  });

  test("the model choices from Gemini are never used as property names", async () => {
    gemini([turn(call("__proto__", { a: 1 }), call("constructor", {}), call("get_payment", { payment_id: "__proto__" })), fetchTurn(), submitTurn(goodFindings())]);
    expect((await finalRun(await post(runsRoute, "/api/runs", { mode: "live", case: "police-call" }))).run.status).toBe("confirm");
  });
});

describe("validation", () => {
  test("config", async () => {
    const response = await configRoute(request("GET", "/api/config", undefined));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      now: "2027-01-06T10:30:00+05:30",
      live: true,
      live_left: 12,
      cases: [
        { id: "missing-mixer", title: "Mixer grinder never arrived" },
        { id: "police-call", title: "Video call from a man in uniform" },
        { id: "wrong-transfer", title: "Asked to return a wrong transfer" },
      ],
    });
  });

  test("bad requests", async () => {
    const table: [Json, number][] = [
      [{ mode: "other" }, 400], [{}, 400], [{ mode: "replay" }, 400], [{ mode: "replay", case: "../data" }, 400], [{ mode: "replay", case: "nope" }, 400],
      [{ mode: "replay", case: "__proto__" }, 400], [{ mode: "live", case: "nope" }, 400], [{ mode: "replay", case: "police-call", extra: 1 }, 400],
      [{ mode: "replay", case: "police-call", audio_b64: "QQ==" }, 400],
    ];
    for (const [payload, status] of table) expect((await post(runsRoute, "/api/runs", payload)).status, JSON.stringify(payload)).toBe(status);
    for (const raw of ["not json", "[1]", '"x"', "null", "\xff"]) expect((await post(runsRoute, "/api/runs", undefined, { raw })).status, raw).toBe(400);
  });

  test("a made-up token is a bad request", async () => {
    for (const token of ["abc", "a.b", "", 5, null, "x".repeat(200)]) {
      const response = await post(answerRoute, "/api/runs/answer", { token, text: "x" });
      expect(response.status).toBe(400);
      expect(await body(response)).toMatchObject({ code: "bad_request" });
    }
    expect((await post(testChecksRoute, "/api/runs/test-checks", {})).status).toBe(400);
  });

  test("the input of every step is validated", async () => {
    const waiting = await asked();
    const done = await recorded();
    const token = waiting.token;
    const checks: [typeof answerRoute, string, Json][] = [
      [answerRoute, "/api/runs/answer", { token, text: "  " }], [answerRoute, "/api/runs/answer", { token, text: 5 }], [answerRoute, "/api/runs/answer", { token, text: "x".repeat(501) }],
      [answerRoute, "/api/runs/answer", { token }],
      [confirmRoute, "/api/runs/confirm", { token: done.token, ok: "yes" }], [confirmRoute, "/api/runs/confirm", { token: done.token, ok: true, note: 3 }],
      [confirmRoute, "/api/runs/confirm", { token: done.token, ok: true, note: "x".repeat(501) }], [confirmRoute, "/api/runs/confirm", { token: done.token, ok: true, other: 1 }],
      [approveRoute, "/api/runs/approve", { token: done.token, reviewer: "", ok: true }], [approveRoute, "/api/runs/approve", { token: done.token, reviewer: "A" }],
      [approveRoute, "/api/runs/approve", { token: done.token, reviewer: "x".repeat(81), ok: true }],
    ];
    for (const [handler, path, payload] of checks) expect((await post(handler, path, payload)).status, JSON.stringify(payload).slice(0, 80)).toBe(400);
    expect((await post(answerRoute, "/api/runs/answer", { token, text: "x".repeat(500) })).status).toBe(200);
  });

  test("the body limit is 4 MB, with or without a length header", async () => {
    const big = "x".repeat(4 * 1024 * 1024 + 1);
    expect((await post(runsRoute, "/api/runs", undefined, { raw: big, headers: { "content-length": String(big.length) } })).status).toBe(413);
    expect((await post(runsRoute, "/api/runs", undefined, { raw: big })).status).toBe(413);
  });
});

describe("origin", () => {
  test("the own page is allowed by Origin or by Sec-Fetch-Site", async () => {
    expect((await post(runsRoute, "/api/runs", {})).status).toBe(400);
    expect((await post(runsRoute, "/api/runs", {}, { origin: null, headers: { "sec-fetch-site": "same-origin" } })).status).toBe(400);
  });

  test("another origin or none is refused", async () => {
    for (const options of [{ origin: "http://evil.example" }, { origin: "null" }, { origin: null }, { origin: null, headers: { "sec-fetch-site": "cross-site" } }, { origin: "http://evil.example", headers: { "sec-fetch-site": "same-origin" } }]) {
      const response = await post(runsRoute, "/api/runs", { mode: "replay", case: "police-call" }, options);
      expect(response.status).toBe(403);
    }
  });

  test("every page carries the security headers", async () => {
    const rules = await config.headers?.();
    const headers = Object.fromEntries((rules?.[0].headers ?? []).map((h) => [h.key, h.value]));
    expect(rules?.[0].source).toBe("/:path*");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("no-referrer");
    expect(headers["Permissions-Policy"]).toBe("microphone=(self)");
    expect(headers["X-Robots-Tag"]).toBe("noindex");
    expect(headers["Content-Security-Policy"]).toBe(
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    );
  });

  test("API responses are never cached", async () => {
    expect((await post(runsRoute, "/api/runs", {})).headers.get("cache-control")).toBe("no-store");
    expect((await post(runsRoute, "/api/runs", { mode: "replay", case: "police-call" })).headers.get("cache-control")).toBe("no-store");
  });
});
