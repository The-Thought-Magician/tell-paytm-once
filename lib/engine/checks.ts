import { isObj, repr } from "./json";
import type { Json } from "./types";
import { find, findOrder, findPayment } from "./records";
import type { Payment, Records } from "./records";
import { inr, inrText, parseTime, plainTime, plainTimeText } from "./time";
import type { Check, Fact, Findings } from "./types";

export type Submission = Omit<Findings, "category_evidence"> & { category_evidence?: Json };

const MORE_FIELDS = /,\s*[\p{L}\p{N}_]+=/u;
const PUNCTUATION = /[।.,!?"'“”‘’]/g;
const RECORD_OVERCLAIM = /\brecords?\b[^.!?]*\b(show|confirm|indicat)\w*/i;
const NO_RECEIPT = /\b(no incoming|no credit|not received|never received|did not receive)\b/i;
const NON_DELIVERY_QUOTE = "delivered_at=null";
export const FALSE_QUOTE = "unhone paise wapas karne ka wada kiya tha";

function check(id: string, ok: boolean, label: string, detail: string): Check {
  return { id, ok, label, detail };
}

function paymentOf(records: Records, findings: Submission): Payment | null {
  const payment = findPayment(records, findings.payment_id);
  return payment && payment.customer_id === records.customer.id ? payment : null;
}

function paymentExists(findings: Submission, payment: Payment | null): Check {
  const label = "The payment is real and is yours";
  if (payment) return check("payment_exists", true, label, `${payment.id} found`);
  return check("payment_exists", false, label, `No payment ${repr(findings.payment_id)} for this customer`);
}

function fetchedCheck(findings: Submission, fetched: ReadonlySet<string>): Check {
  const label = "Every record cited was fetched";
  const cited = new Set(findings.facts.filter((f) => f.source === "record").map((f) => f.ref));
  if (findings.payment_id) cited.add(findings.payment_id);
  const missing = [...cited].filter((ref) => !fetched.has(ref)).sort();
  if (missing.length > 0) return check("fetched", false, label, `Not fetched in this case: ${missing.join(", ")}. Fetch them first.`);
  return check("fetched", true, label, `${cited.size} record(s) fetched`);
}

function amountMatches(findings: Submission, payment: Payment | null): Check {
  const label = "The amount equals the payment record";
  if (payment && findings.amount_inr === payment.amount_inr) return check("amount_matches", true, label, inr(payment.amount_inr));
  return check("amount_matches", false, label, `Finding says ${inrText(findings.amount_inr)}; the record says ${inrText(payment?.amount_inr)}`);
}

function timeMatches(findings: Submission, payment: Payment | null): Check {
  const label = "The time equals the payment record";
  const found = parseTime(findings.occurred_at);
  const actual = payment ? parseTime(payment.occurred_at) : null;
  if (found !== null && found === actual) return check("time_matches", true, label, plainTime(found));
  const said = plainTimeText(findings.occurred_at);
  return check("time_matches", false, label, `Finding says ${said}; the record says ${payment ? plainTimeText(payment.occurred_at) : "None"}`);
}

function valueText(value: Json | undefined): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  return typeof value === "string" ? value : JSON.stringify(value);
}

function normal(text: string): string {
  return text.replace(PUNCTUATION, " ").toLowerCase().split(/\s+/).filter(Boolean).join(" ");
}

function quoteProblem(fact: Fact, records: Records, transcript: string): string | null {
  if (fact.source === "record") {
    const row = find(records, fact.ref);
    const cut = fact.quote.indexOf("=");
    const field = cut < 0 ? fact.quote : fact.quote.slice(0, cut);
    const value = cut < 0 ? "" : fact.quote.slice(cut + 1);
    if (row === null) return `${fact.ref} is not a record`;
    if (MORE_FIELDS.test(value)) return `quote ${repr(fact.quote)} has more than one field: use one field per fact`;
    const fields = new Map<string, Json>(Object.entries(row));
    if (cut >= 0 && !fields.has(field)) return `${fact.ref} has no field ${field}. Its fields are ${[...fields.keys()].join(", ")}`;
    if (cut < 0) return `quote ${repr(fact.quote)} is not field=value of ${fact.ref}`;
    if (valueText(fields.get(field)) !== value.trim()) return `${fact.ref} has ${field}=${valueText(fields.get(field))}, not ${value.trim()}`;
  } else if (fact.source === "voice") {
    if (!normal(fact.quote) || !normal(transcript).includes(normal(fact.quote))) return `voice quote ${repr(fact.quote)} is not in the transcript`;
  }
  return null;
}

function quotesMatch(findings: Submission, records: Records): Check {
  const label = "Every quote matches its source";
  const problems = findings.facts.map((f) => quoteProblem(f, records, findings.transcript)).filter((p): p is string => p !== null);
  if (problems.length > 0) return check("quotes_match", false, label, problems.join("; "));
  return check("quotes_match", true, label, `${findings.facts.length} fact(s) checked`);
}

function summaryGrounded(findings: Submission): Check {
  const label = "The summary does not credit records with more than they show";
  const text = findings.summary_en;
  const nonDelivery = findings.facts.some((f) => f.source === "record" && f.quote.replaceAll(" ", "") === NON_DELIVERY_QUOTE);
  if (RECORD_OVERCLAIM.test(text) && NO_RECEIPT.test(text) && !nonDelivery) {
    return check("summary_grounded", false, label, "Say only what your facts show, or add a fact quoting delivered_at=null");
  }
  return check("summary_grounded", true, label, "No unsupported claim about the records found");
}

function evidenceProblem(findings: Submission): string | null {
  const evidence = findings.category_evidence;
  if (!isObj(evidence) || (evidence.source !== "voice" && evidence.source !== "screenshot") || typeof evidence.quote !== "string") {
    return "Give category_evidence: the source and the quote that show the category";
  }
  const quote = evidence.quote;
  if (!quote.trim() || quote.trim().split(/\s+/).length > 20) return "The category_evidence quote must be 1 to 20 words";
  if (evidence.source === "voice" && !normal(findings.transcript).includes(normal(quote))) {
    return `The category_evidence voice quote ${repr(quote)} is not in the transcript`;
  }
  return null;
}

function categorySupported(findings: Submission, records: Records, payment: Payment | null): Check {
  const label = "The category is backed by what the customer said or showed";
  if (!findings.facts.some((f) => f.source === "voice" || f.source === "screenshot")) {
    return check("category_supported", false, label, "Add at least one fact from the voice note or screenshot");
  }
  if (findings.category === "merchant_dispute") {
    const order = payment ? findOrder(records, payment.order_id) : null;
    if (!order || !payment || order.payment_id !== payment.id) {
      return check("category_supported", false, label, "merchant_dispute needs an order linked to the payment");
    }
  }
  if (findings.category === "unclear") return check("category_supported", true, label, findings.category);
  const problem = evidenceProblem(findings);
  if (problem) return check("category_supported", false, label, problem);
  const quote = isObj(findings.category_evidence) ? findings.category_evidence.quote : "";
  return check("category_supported", true, label, `${findings.category.replaceAll("_", " ")}: "${String(quote)}"`);
}

export function runChecks(findings: Submission, records: Records, fetched: ReadonlySet<string>): Check[] {
  const payment = paymentOf(records, findings);
  const withPayment = findings.category !== "unclear" || Boolean(findings.payment_id);
  return [
    ...(withPayment ? [paymentExists(findings, payment)] : []),
    fetchedCheck(findings, fetched),
    ...(withPayment ? [amountMatches(findings, payment), timeMatches(findings, payment)] : []),
    quotesMatch(findings, records),
    summaryGrounded(findings),
    categorySupported(findings, records, payment),
  ];
}

function lookAlike(records: Records, paymentId: string): string {
  const isNew = new Map(records.payees.map((p) => [p.id, p.previous_payments_by_customer === 0]));
  const amount = findPayment(records, paymentId)?.amount_inr ?? 0;
  const rank = (p: Payment): [number, number, number] => [p.amount_inr === amount ? 0 : 1, isNew.get(p.payee_id) ? 0 : 1, Math.abs(p.amount_inr - amount)];
  const others = records.payments.filter((p) => p.id !== paymentId).sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  return others[0]?.id ?? paymentId;
}

export function falseClaims(findings: Submission, records: Records, fetched: ReadonlySet<string>): { title: string; changed: string; checks: Check[] }[] {
  const paymentId = findings.payment_id ?? "";
  const was = findings.amount_inr ?? 0;
  const other = lookAlike(records, paymentId);
  const invented: Fact = { text_en: "She was promised a refund", text_hi: "Refund ka wada", source: "voice", ref: "", quote: FALSE_QUOTE };
  const cases: [string, string, Submission][] = [
    ["A wrong amount", `Amount: ${inr(was + 10000)} instead of ${inr(was)}`, { ...findings, amount_inr: was + 10000 }],
    ["Another payment", `Payment: ${other} instead of ${paymentId}`, { ...findings, payment_id: other }],
    ["A voice quote the customer never said", `Voice quote: "${FALSE_QUOTE}"`, { ...findings, facts: [...findings.facts, invented] }],
  ];
  return cases.map(([title, changed, copy]) => ({ title, changed, checks: runChecks(copy, records, fetched) }));
}
