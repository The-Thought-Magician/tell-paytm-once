import { randomBytes } from "node:crypto";
import { advance, newAgentState } from "./agent";
import type { AgentState } from "./agent";
import { caseInputs, isCaseId, recording } from "./cases";
import type { Inputs } from "./cases";
import { falseClaims } from "./checks";
import { Aborted, GeminiModel, ModelError } from "./gemini";
import { canonical, sha256, toJson } from "./json";
import { RECORDS } from "./records";
import { buildReports, buildTracker, compensationFor } from "./reports";
import { ReplayModel, replayDelay } from "./replay";
import type { ReplayCursor } from "./replay";
import { ROUTE_LABELS, categoryPlain, routeFor, wordingFor } from "./rules";
import { NOW_ISO } from "./time";
import type { Approval, Check, FalseClaim, Findings, Mode, Run, RouteName, Status, TraceItem } from "./types";
import type { CaseId } from "./types";

const REFERENCES: Record<string, [string, string][]> = {
  fraud_report: [["bank", "DEMO-BANK"], ["cyber", "DEMO-1930"]],
  merchant_refund: [["merchant", "DEMO-SHOP"]],
};
const REPORT_ROUTES: RouteName[] = ["fraud_report", "merchant_refund"];

export class Conflict extends Error {}

export interface Source {
  kind: "case" | "upload";
  audio_mime: string;
  image_mime: string;
  audio_sha: string;
  image_sha: string;
}

export interface RunState {
  v: 1;
  id: string;
  mode: Mode;
  case_id: CaseId | null;
  status: Status;
  trace: TraceItem[];
  question: Run["question"];
  findings: Findings | null;
  accepted: boolean;
  checks: Check[];
  fetched: string[];
  route: RouteName | null;
  reports: Run["reports"];
  approvals: Approval[];
  error: string | null;
  agent: AgentState | null;
  replay: ReplayCursor | null;
  source: Source | null;
}

export interface Hooks {
  onTrace: (item: TraceItem) => void;
  onWait: (seconds: number) => void;
  signal?: AbortSignal;
  apiKey: string | null;
}

export function sourceOf(inputs: Inputs, kind: Source["kind"]): Source {
  return {
    kind,
    audio_mime: inputs.audio_mime,
    image_mime: inputs.image_mime,
    audio_sha: sha256(Buffer.from(inputs.audio_b64, "base64")),
    image_sha: sha256(Buffer.from(inputs.image_b64, "base64")),
  };
}

export function sameFiles(source: Source | null, inputs: Inputs | null): boolean {
  if (source === null || inputs === null) return source === null && inputs === null;
  const now = sourceOf(inputs, source.kind);
  return now.audio_mime === source.audio_mime && now.image_mime === source.image_mime && now.audio_sha === source.audio_sha && now.image_sha === source.image_sha;
}

export function inputsFor(state: RunState): Inputs | null {
  return state.source?.kind === "case" && state.case_id ? caseInputs(state.case_id) : null;
}

export function createRun(mode: Mode, caseId: CaseId | null, inputs: Inputs | null): RunState {
  return {
    v: 1,
    id: randomBytes(6).toString("hex"),
    mode,
    case_id: caseId,
    status: "waiting_customer",
    trace: [],
    question: null,
    findings: null,
    accepted: false,
    checks: [],
    fetched: [],
    route: null,
    reports: {},
    approvals: [],
    error: null,
    agent: newAgentState(),
    replay: mode === "replay" ? { turn: 0, answer: 0 } : null,
    source: inputs ? sourceOf(inputs, caseId ? "case" : "upload") : null,
  };
}

export function isRunState(value: unknown): value is RunState {
  if (typeof value !== "object" || value === null) return false;
  const v = new Map(Object.entries(value));
  const statuses = ["waiting_customer", "confirm", "staff", "done", "failed"];
  const reports = v.get("reports");
  return v.get("v") === 1 && /^[0-9a-f]{12}$/.test(String(v.get("id"))) && ["replay", "live"].includes(v.get("mode"))
    && (v.get("case_id") === null || isCaseId(v.get("case_id"))) && statuses.includes(v.get("status"))
    && ["trace", "checks", "fetched", "approvals"].every((k) => Array.isArray(v.get(k)))
    && typeof reports === "object" && reports !== null;
}

function push(state: RunState, kind: TraceItem["kind"], text: string, detail: TraceItem["detail"]): TraceItem {
  const item: TraceItem = { n: state.trace.length + 1, kind, text, detail };
  state.trace.push(item);
  return item;
}

function finish(state: RunState, agent: AgentState): void {
  state.findings = agent.last?.findings ?? null;
  state.checks = agent.last?.checks ?? [];
  state.fetched = [...agent.fetched].sort();
  state.accepted = agent.accepted;
  state.route = agent.accepted && state.findings ? routeFor(state.findings.category) : "staff_review";
  state.status = REPORT_ROUTES.includes(state.route) ? "confirm" : "staff";
  state.agent = null;
}

export async function drive(state: RunState, hooks: Hooks, inputs: Inputs | null, answer: string | null): Promise<void> {
  const agent = state.agent ?? newAgentState();
  const emit = (kind: TraceItem["kind"], text: string, detail: TraceItem["detail"]): void => hooks.onTrace(push(state, kind, text, detail));
  const replay = state.mode === "replay" && state.case_id && state.replay ? new ReplayModel(recording(state.case_id), state.replay, replayDelay(), hooks.signal) : null;
  try {
    const model = replay ?? new GeminiModel(hooks.apiKey ?? "", { signal: hooks.signal, onWait: hooks.onWait });
    const outcome = await advance(agent, { records: RECORDS, model, emit, inputs, replay }, answer);
    if (outcome === "done") {
      finish(state, agent);
      return;
    }
    state.agent = agent;
    state.status = "waiting_customer";
    state.question = { question_hi: outcome.ask.hi, question_en: outcome.ask.en };
    if (replay) state.question.suggested_answer = replay.suggestedAnswer();
  } catch (err) {
    if (err instanceof Aborted) throw err;
    const message = err instanceof ModelError ? err.message : "The investigation stopped unexpectedly.";
    if (!(err instanceof ModelError)) console.error("run stopped:", err instanceof Error ? err.name : typeof err);
    state.error = message;
    state.status = "failed";
    state.agent = null;
    emit("error", message, null);
  }
}

export function confirm(state: RunState, ok: boolean, note: string): void {
  if (state.status !== "confirm" || state.route === null || state.findings === null) throw new Conflict("The run is not waiting for the customer to confirm");
  if (ok) {
    state.reports = buildReports(state.route, state.findings, RECORDS);
  } else {
    state.route = "staff_review";
    push(state, "answer", `The customer did not confirm. Note: ${note || "none"}`, null);
  }
  state.status = "staff";
}

export function referenceDigits(id: string): string {
  return String(Number.parseInt(id.slice(0, 8), 16) % 10000).padStart(4, "0");
}

export function approve(state: RunState, reviewer: string, ok: boolean): void {
  if (state.status !== "staff") throw new Conflict("The run is not waiting for staff approval");
  const wanted = ok && state.route ? (REFERENCES[state.route] ?? []) : [];
  const references = wanted.map(([to, prefix]) => ({ to, ref: `${prefix}-${referenceDigits(state.id)}`, state: "simulated, not sent" }));
  state.approvals.push({ reviewer, ok, at: NOW_ISO, references });
  state.status = "done";
}

export function testChecks(state: RunState): FalseClaim[] {
  const open = ["confirm", "staff", "done"].includes(state.status);
  if (!open || !state.accepted || !state.findings || !state.checks.every((c) => c.ok)) throw new Conflict("There are no accepted findings to test");
  return falseClaims(structuredClone(state.findings), RECORDS, new Set(state.fetched));
}

export function snapshot(state: RunState): Run {
  const findings = state.findings;
  const approval = state.approvals.at(-1) ?? null;
  const route = state.route
    ? { route: state.route, label: ROUTE_LABELS[state.route], wording: wordingFor(state.route === "staff_review" ? "unclear" : findings?.category) }
    : null;
  const reportRoute = state.route !== null && REPORT_ROUTES.includes(state.route) && findings !== null;
  const hashed = toJson({ findings, checks: state.checks, reports: state.reports, approvals: state.approvals });
  return {
    id: state.id,
    mode: state.mode,
    case_id: state.case_id,
    status: state.status,
    trace: state.trace,
    question: state.question,
    findings,
    accepted: state.accepted,
    checks: state.checks,
    category_plain: categoryPlain(state.accepted && findings ? findings.category : "unclear"),
    route,
    compensation: state.route === "fraud_report" && findings ? compensationFor(findings, RECORDS) : null,
    reports: state.reports,
    approvals: state.approvals,
    tracker: reportRoute && state.route ? buildTracker(state.route, findings, RECORDS, approval) : [],
    case_hash: sha256(canonical(hashed)),
    error: state.error,
  };
}
