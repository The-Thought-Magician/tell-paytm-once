import { runChecks } from "./checks";
import type { Submission } from "./checks";
import { partsOf } from "./gemini";
import type { Content, Model, Part } from "./gemini";
import { isObj, pyStr, truthy } from "./json";
import type { Obj } from "./json";
import { SYSTEM_INSTRUCTION, TOOL_DECLARATIONS } from "./prompt";
import { findPayee, findPayment } from "./records";
import type { Records } from "./records";
import type { Inputs } from "./cases";
import type { ReplayModel } from "./replay";
import { CATEGORIES, isCategory } from "./rules";
import { clock24, dayNameOf, dayOf, inr, parseDay, parseTime } from "./time";
import type { Check, Fact, Findings, Json, TraceItem } from "./types";

export const MAX_TURNS = 10;
export const MAX_QUESTIONS = 2;
export const MAX_REJECTIONS = 3;
const SOURCES = ["record", "voice", "screenshot"];

export type Emit = (kind: TraceItem["kind"], text: string, detail: TraceItem["detail"]) => void;

export interface Last {
  findings: Findings | null;
  checks: Check[];
}

export interface Pending {
  calls: Obj[];
  responses: Part[];
  index: number;
  asked: boolean;
}

export interface AgentState {
  history: Content[];
  turn: number;
  questions: number;
  rejections: number;
  accepted: boolean;
  fetched: string[];
  last: Last | null;
  pending: Pending | null;
}

export interface Deps {
  records: Records;
  model: Model;
  emit: Emit;
  inputs: Inputs | null;
  replay: ReplayModel | null;
}

type Ask = { ask: { hi: string; en: string } };
export type Outcome = Ask | "done";
type Step = Ask | "stop" | "next";

export function newAgentState(): AgentState {
  return { history: [], turn: 0, questions: 0, rejections: 0, accepted: false, fetched: [], last: null, pending: null };
}

interface ToolOutput {
  result: Obj;
  text: string;
  detail: Obj | null;
}

function failure(text: string): ToolOutput {
  return { result: { error: text }, text, detail: null };
}

function fetchedOk(result: Obj, text: string): ToolOutput {
  return { result, text, detail: result };
}

function hasKeys(args: Obj, keys: string[]): boolean {
  const own = Object.keys(args);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(args, k));
}

function remember(state: AgentState, id: string): void {
  if (!state.fetched.includes(id)) state.fetched.push(id);
}

function when(ms: number | null, raw: string): string {
  return ms === null ? raw : clock24(ms);
}

function listPayments(args: Obj, records: Records): ToolOutput {
  const start = parseDay(args.from_date);
  const end = parseDay(args.to_date);
  if (start === null || end === null) return failure("Dates must look like 2027-01-05");
  const names = new Map(records.payees.map((p) => [p.id, p.name]));
  const rows = records.payments
    .filter((p) => {
      const ms = parseTime(p.occurred_at);
      return ms !== null && start <= dayOf(ms) && dayOf(ms) <= end;
    })
    .map((p) => ({ id: p.id, amount_inr: p.amount_inr, occurred_at: p.occurred_at, payee_id: p.payee_id, payee_name: names.get(p.payee_id) ?? "" }));
  return { result: { payments: rows }, text: `Listed payments from ${dayNameOf(start)} to ${dayNameOf(end)}: ${rows.length} found`, detail: null };
}

function getPayment(state: AgentState, args: Obj, records: Records): ToolOutput {
  const row = findPayment(records, args.payment_id);
  if (!row) return failure(`No record ${pyStr(args.payment_id)}`);
  remember(state, row.id);
  return fetchedOk(row, `Fetched payment ${row.id}: ${inr(row.amount_inr)} on ${when(parseTime(row.occurred_at), row.occurred_at)}`);
}

function getPayee(state: AgentState, args: Obj, records: Records): ToolOutput {
  const row = findPayee(records, args.payee_id);
  if (!row) return failure(`No record ${pyStr(args.payee_id)}`);
  remember(state, row.id);
  const tail = row.previous_payments_by_customer === 0 ? "first payment to them" : `${row.previous_payments_by_customer} earlier payments to them`;
  return fetchedOk(row, `Fetched payee ${row.id}: ${row.name}, ${tail}`);
}

function getSession(state: AgentState, args: Obj, records: Records): ToolOutput {
  const row = records.app_sessions.find((r) => r.payment_id === args.payment_id);
  if (!row) return failure(`No app session is linked to ${pyStr(args.payment_id)}`);
  remember(state, row.id);
  const tail = row.call_active_during_payment ? `on a call for ${row.call_minutes_so_far} minutes while paying` : "not on a call while paying";
  return fetchedOk(row, `Fetched app session ${row.id}: ${tail}`);
}

function getOrder(state: AgentState, args: Obj, records: Records): ToolOutput {
  const row = records.orders.find((r) => r.payment_id === args.payment_id);
  if (!row) return failure(`No order is linked to ${pyStr(args.payment_id)}`);
  remember(state, row.id);
  const promised = parseDay(row.promised_by);
  const delivered = row.delivered_at === null ? null : parseTime(row.delivered_at);
  const status = row.delivered_at === null ? "not delivered" : `delivered on ${when(delivered, row.delivered_at)}`;
  return fetchedOk(row, `Fetched order ${row.id}: ${row.item}, promised by ${promised === null ? row.promised_by : dayNameOf(promised)}, ${status}`);
}

export function readTool(state: AgentState, name: string, args: Obj, records: Records): ToolOutput {
  const wrong = failure(`Wrong arguments for ${name}`);
  switch (name) {
    case "list_payments":
      return hasKeys(args, ["from_date", "to_date"]) ? listPayments(args, records) : wrong;
    case "get_payment":
      return hasKeys(args, ["payment_id"]) ? getPayment(state, args, records) : wrong;
    case "get_payee":
      return hasKeys(args, ["payee_id"]) ? getPayee(state, args, records) : wrong;
    case "get_app_session":
      return hasKeys(args, ["payment_id"]) ? getSession(state, args, records) : wrong;
    case "get_order":
      return hasKeys(args, ["payment_id"]) ? getOrder(state, args, records) : wrong;
    default:
      return failure(`Unknown tool ${name}`);
  }
}

function validFact(fact: Json | undefined): fact is Obj & Fact {
  if (!isObj(fact)) return false;
  const text = ["text_en", "text_hi", "source", "ref", "quote"].every((k) => typeof fact[k] === "string");
  return text && SOURCES.includes(String(fact.source));
}

function evidenceOf(value: Json | undefined): Findings["category_evidence"] {
  if (!isObj(value)) return undefined;
  const { source, quote, why_en, why_hi } = value;
  if ((source !== "voice" && source !== "screenshot") || typeof quote !== "string") return undefined;
  return { source, quote, why_en: typeof why_en === "string" ? why_en : "", why_hi: typeof why_hi === "string" ? why_hi : "" };
}

export function validateFindings(args: Obj): { error: string } | { findings: Findings; raw: Submission } {
  const { category, summary_hi, summary_en, transcript, facts } = args;
  if (!isCategory(category)) {
    return { error: `category must be one of ${CATEGORIES.join(", ")}` };
  }
  if (typeof summary_hi !== "string" || typeof summary_en !== "string" || typeof transcript !== "string") {
    return { error: "summary_hi, summary_en and transcript must be text" };
  }
  if (!Array.isArray(facts) || !facts.every(validFact)) {
    return { error: "facts must be a list of {text_en, text_hi, source, ref, quote}, source one of record, voice, screenshot" };
  }
  if (category !== "unclear" || truthy(args.payment_id)) {
    if (typeof args.payment_id !== "string") return { error: "payment_id is missing. Add it as text, for example PAY-1234" };
    if (typeof args.occurred_at !== "string") return { error: "occurred_at is missing. Add it at the top level, next to payment_id, copied from the payment record" };
    if (typeof args.amount_inr !== "number") return { error: "amount_inr must be a number" };
  }
  const findings: Findings = {
    category,
    summary_hi,
    summary_en,
    transcript,
    facts,
  };
  if (typeof args.payment_id === "string") findings.payment_id = args.payment_id;
  if (typeof args.amount_inr === "number") findings.amount_inr = args.amount_inr;
  if (typeof args.occurred_at === "string") findings.occurred_at = args.occurred_at;
  const evidence = evidenceOf(args.category_evidence);
  if (evidence) findings.category_evidence = evidence;
  return { findings, raw: { ...findings, category_evidence: args.category_evidence } };
}

function proposal(args: Obj): string {
  const raw = args.category === undefined ? "unclear" : pyStr(args.category).replaceAll("_", " ");
  const category = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  return truthy(args.payment_id) ? `${category}, ${pyStr(args.payment_id)}` : category;
}

function submit(state: AgentState, args: Obj, deps: Deps): Obj {
  const parsed = validateFindings(args);
  const checks: Check[] =
    "error" in parsed
      ? [{ id: "schema", ok: false, label: "The findings are complete", detail: parsed.error }]
      : runChecks(parsed.raw, deps.records, new Set(state.fetched));
  state.last = { findings: "error" in parsed ? null : parsed.findings, checks };
  const failed = checks.filter((c) => !c.ok);
  deps.emit("submit", proposal(args), null);
  if (failed.length === 0) {
    state.accepted = true;
    deps.emit("accept", `All ${checks.length} checks passed`, { checks: checks.map((c) => ({ ...c })) });
    return { result: "accepted" };
  }
  state.rejections += 1;
  const reasons = failed.map((c) => `${c.label}: ${c.detail}`).join("; ");
  deps.emit("reject", `${failed.length} of ${checks.length} checks failed`, { checks: failed.map((c) => ({ ...c })) });
  return { error: `Rejected. ${reasons}. Fix this and submit again.` };
}

function responsePart(call: Obj, result: Obj): Part {
  const response: Obj = { name: typeof call.name === "string" ? call.name : "", response: Object.hasOwn(result, "error") ? result : { result } };
  if (Object.hasOwn(call, "id")) response.id = call.id;
  return { functionResponse: response };
}

function firstTurn(inputs: Inputs | null): Content {
  const parts: Part[] = [];
  if (inputs) {
    parts.push({ inlineData: { mimeType: inputs.audio_mime, data: inputs.audio_b64 } });
    parts.push({ inlineData: { mimeType: inputs.image_mime, data: inputs.image_b64 } });
  }
  parts.push({ text: "Here are the customer's voice note and screenshot. Investigate and report." });
  return { role: "user", parts };
}

const LABELS = /^[ \t]*(TRANSCRIPT|SCREENSHOT)[ \t]*:[ \t]*/gim;

function labelled(text: string): Map<string, string> {
  const marks = [...text.matchAll(LABELS)];
  const found = new Map<string, string>();
  marks.forEach((mark, i) => {
    const end = i + 1 < marks.length ? (marks[i + 1].index ?? text.length) : text.length;
    const body = text.slice((mark.index ?? 0) + mark[0].length, end).trim();
    if (body) found.set(mark[1].toUpperCase(), body);
  });
  return found;
}

function emitText(emit: Emit, parts: Part[], turn: number): void {
  const text = parts
    .filter((p) => typeof p.text === "string" && p.text !== "" && !truthy(p.thought))
    .map((p) => String(p.text))
    .join("\n")
    .trim();
  if (!text || turn !== 1) return;
  const found = labelled(text);
  if (found.size === 0) {
    emit("listen", text, null);
    return;
  }
  const voice = found.get("TRANSCRIPT");
  const screen = found.get("SCREENSHOT");
  if (voice) emit("listen", `Voice note: ${voice}`, { lang: "hi" });
  if (screen) emit("listen", `Screenshot: ${screen}`, null);
}

async function processCalls(state: AgentState, deps: Deps, pending: Pending, answer: string | null): Promise<Step> {
  while (pending.index < pending.calls.length) {
    const call = pending.calls[pending.index];
    const name = typeof call.name === "string" ? call.name : "";
    const args = isObj(call.args) ? call.args : {};
    let result: Obj;
    if (name === "ask_customer") {
      if (pending.asked) {
        const text = deps.replay ? deps.replay.takeAnswer() : (answer ?? "");
        deps.emit("answer", text, null);
        pending.asked = false;
        result = { answer: text };
      } else if (state.questions >= MAX_QUESTIONS) {
        result = { error: "No more questions allowed. Submit your findings; use unclear if you cannot tell." };
      } else if (typeof args.question_hi !== "string" || typeof args.question_en !== "string") {
        result = { error: "question_hi and question_en must be text" };
      } else {
        state.questions += 1;
        pending.asked = true;
        deps.emit("ask", args.question_en, { question_hi: args.question_hi });
        return { ask: { hi: args.question_hi, en: args.question_en } };
      }
    } else if (name === "submit_findings") {
      result = submit(state, args, deps);
    } else {
      const out = readTool(state, name, args, deps.records);
      deps.emit("fetch", out.text, out.detail);
      result = out.result;
    }
    pending.responses.push(responsePart(call, result));
    pending.index += 1;
  }
  state.pending = null;
  if (state.accepted || state.rejections >= MAX_REJECTIONS) return "stop";
  state.history.push({ role: "user", parts: pending.responses });
  return "next";
}

export async function advance(state: AgentState, deps: Deps, answer: string | null): Promise<Outcome> {
  let step: Step = state.pending ? await processCalls(state, deps, state.pending, answer) : "next";
  while (step === "next" && state.turn < MAX_TURNS) {
    state.turn += 1;
    const content = await deps.model.generate([firstTurn(deps.inputs), ...state.history], SYSTEM_INSTRUCTION, TOOL_DECLARATIONS);
    state.history.push(content);
    const parts = partsOf(content);
    emitText(deps.emit, parts, state.turn);
    const calls = parts.map((p) => p.functionCall).filter(isObj);
    if (calls.length === 0) {
      state.history.push({ role: "user", parts: [{ text: "Use the tools, and finish with submit_findings." }] });
      continue;
    }
    state.pending = { calls, responses: [], index: 0, asked: false };
    step = await processCalls(state, deps, state.pending, null);
  }
  if (typeof step === "object") return step;
  if (step === "next") deps.emit("error", "The investigation ran out of turns", null);
  return "done";
}
