export type Category = "coercion" | "stolen_credentials" | "deception" | "merchant_dispute" | "unclear";
export type RouteName = "fraud_report" | "merchant_refund" | "staff_review";
export type Status = "waiting_customer" | "confirm" | "staff" | "done" | "failed";
export type Mode = "replay" | "live";
export type CaseId = "police-call" | "missing-mixer" | "wrong-transfer";
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export interface Check {
  id: string;
  ok: boolean;
  label: string;
  detail: string;
}

export interface TraceItem {
  n: number;
  kind: "listen" | "fetch" | "ask" | "answer" | "submit" | "reject" | "accept" | "error";
  text: string;
  detail: { [key: string]: Json } | null;
}

export interface Fact {
  text_en: string;
  text_hi: string;
  source: "record" | "voice" | "screenshot";
  ref: string;
  quote: string;
}

export interface Findings {
  category: Category;
  payment_id?: string;
  amount_inr?: number;
  occurred_at?: string;
  summary_hi: string;
  summary_en: string;
  transcript: string;
  facts: Fact[];
  category_evidence?: { source: "voice" | "screenshot"; quote: string; why_en: string; why_hi: string };
}

export interface Approval {
  reviewer: string;
  ok: boolean;
  at: string;
  references: { to: string; ref: string; state: string }[];
}

export interface TrackerRow {
  label: string;
  ref: string | null;
  due: string | null;
  days_left: number | null;
  state: string;
}

export interface Run {
  id: string;
  mode: Mode;
  case_id: CaseId | null;
  status: Status;
  trace: TraceItem[];
  question: { question_hi: string; question_en: string; suggested_answer?: string } | null;
  findings: Findings | null;
  accepted: boolean;
  checks: Check[];
  category_plain: { en: string; hi: string };
  route: { route: RouteName; label: string; wording: string } | null;
  compensation: { wording: string } | null;
  reports: { bank?: string; cyber?: string; merchant?: string };
  approvals: Approval[];
  tracker: TrackerRow[];
  case_hash: string;
  error: string | null;
}

export interface FalseClaim {
  title: string;
  changed: string;
  checks: Check[];
}

export type StreamEvent =
  | { type: "trace"; item: TraceItem }
  | { type: "wait"; seconds: number }
  | { type: "run"; run: Run; token: string };

export interface ApiError {
  error: string;
  code: "bad_request" | "signed_out" | "live_limit" | "live_off" | "conflict" | "expired" | "failed";
}

export interface Config {
  now: string;
  live: boolean;
  live_left: number;
  cases: { id: CaseId; title: string }[];
}
