import { beforeEach, describe, expect, test, vi } from "vitest";
import { isObj, canonical, sha256 } from "../lib/engine/json";
import type { Obj } from "../lib/engine/json";
import { approve, confirm, createRun, drive, snapshot, testChecks } from "../lib/engine/runs";
import type { RunState } from "../lib/engine/runs";
import { CASE_IDS } from "../lib/engine/cases";
import { inr, plainTimeText } from "../lib/engine/time";
import type { CaseId, Json } from "../lib/engine/types";
import police from "./fixtures/police-call.json" with { type: "json" };
import mixer from "./fixtures/missing-mixer.json" with { type: "json" };
import wrong from "./fixtures/wrong-transfer.json" with { type: "json" };
import { toJson } from "../lib/engine/json";

const FIXTURES: Record<CaseId, Json> = { "police-call": toJson(police), "missing-mixer": toJson(mixer), "wrong-transfer": toJson(wrong) };
const ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}/g;

function wording(value: Json): Json {
  if (Array.isArray(value)) return value.map(wording);
  if (!isObj(value)) return value;
  const out: Obj = {};
  for (const [key, inner] of Object.entries(value)) out[key] = wording(inner);
  if (typeof out.detail === "string" && out.id === "amount_matches") {
    out.detail = out.detail.replace(/^₹(\d+)$/, (_, n: string) => inr(Number(n))).replace(/^Finding says (\d+); the record says (\d+)$/, (_, a: string, b: string) => `Finding says ${inr(Number(a))}; the record says ${inr(Number(b))}`);
  }
  if (typeof out.detail === "string" && out.id === "time_matches") {
    out.detail = out.detail.replace(ISO, (stamp) => plainTimeText(stamp));
  }
  return out;
}

function plainRefs(value: Json): Json {
  return JSON.parse(JSON.stringify(value).replace(/DEMO-(BANK|1930|SHOP)-\d{4}/g, "DEMO-$1-0000"));
}

beforeEach(() => {
  vi.stubEnv("REPLAY_DELAY", "0");
});

const KEYS = ["status", "mode", "trace", "question", "findings", "checks", "category_plain", "route", "compensation", "reports", "approvals", "tracker", "error"];

function pick(run: Json): Json {
  const body = isObj(run) ? run : {};
  return Object.fromEntries(KEYS.map((k) => [k, body[k]]));
}

async function started(id: CaseId): Promise<RunState> {
  const state = createRun("replay", id, null);
  await drive(state, { onTrace: () => undefined, onWait: () => undefined, apiKey: null }, null, null);
  return state;
}

function expected(id: CaseId, key: string): Json {
  const all = FIXTURES[id];
  return isObj(all) ? all[key] : null;
}

describe.each(CASE_IDS)("the TypeScript engine matches the Python output for %s", (id) => {
  test("confirm, staff and done screens", async () => {
    const state = await started(id);
    const same = (key: string): void => expect(plainRefs(toJson(pick(toJson(snapshot(state)))))).toEqual(plainRefs(pick(wording(expected(id, key)))));
    expect(state.status).toBe("confirm");
    same("confirm");
    confirm(state, true, "");
    same("staff");
    approve(state, "Demo reviewer", true);
    same("done");
  });

  test("a customer who does not confirm goes to staff review", async () => {
    const state = await started(id);
    confirm(state, false, "Wrong payment");
    expect(plainRefs(toJson(pick(toJson(snapshot(state)))))).toEqual(plainRefs(pick(wording(expected(id, "wrong")))));
  });

  test("the false-claim tests", async () => {
    const state = await started(id);
    expect(toJson({ tests: testChecks(state) })).toEqual(wording(expected(id, "tests")));
  });

  test("the case hash is the hash of the canonical JSON of findings, checks, reports and approvals", async () => {
    for (const key of ["confirm", "staff", "done", "wrong"]) {
      const run = expected(id, key);
      const body = isObj(run) ? run : {};
      const hashed = { findings: body.findings, checks: body.checks, reports: body.reports, approvals: body.approvals };
      expect(sha256(canonical(hashed))).toBe(body.case_hash);
    }
    const state = await started(id);
    const run = snapshot(state);
    expect(run.case_hash).toBe(sha256(canonical(toJson({ findings: run.findings, checks: run.checks, reports: run.reports, approvals: run.approvals }))));
  });
});
