import { findOrder, findPayee, findPayment } from "./records";
import type { Customer, Order, Payee, Payment, Records } from "./records";
import { BANK_REPLY_DAYS, compensationPrecheck, compensationWording, daysLeft, dueDay, wordingFor, routeFor } from "./rules";
import type { Precheck } from "./rules";
import { NOW, dayOf, inr, isoDay, istStamp, parseTime } from "./time";
import type { Approval, Fact, Findings, RouteName, TrackerRow } from "./types";

const SIMULATED = "SIMULATED, NOT SENT. Demo prototype on made-up data, not a Paytm product.";

interface Context {
  payment: Payment;
  payee: Payee;
  occurred: number;
  due: number;
  left: number;
  precheck: Precheck;
  customer: Customer;
}

function context(findings: Findings, records: Records): Context {
  const payment = findPayment(records, findings.payment_id);
  const payee = payment ? findPayee(records, payment.payee_id) : null;
  const occurred = payment ? parseTime(payment.occurred_at) : null;
  if (!payment || !payee || occurred === null) throw new Error("The findings cite a payment that is not in the records");
  const due = dueDay(occurred);
  return { payment, payee, occurred, due, left: daysLeft(due), precheck: compensationPrecheck(payment.amount_inr, occurred), customer: records.customer };
}

function source(fact: Fact): string {
  return fact.source === "record" ? `record ${fact.ref}, ${fact.quote}` : `${fact.source}: "${fact.quote}"`;
}

function story(findings: Findings): string[] {
  const facts = findings.facts.map((f, i) => `${i + 1}. ${f.text_en} (${source(f)})`);
  return ["What happened:", findings.summary_en, findings.summary_hi, "", "Facts the customer confirmed:", ...facts];
}

export function compensationFor(findings: Findings, records: Records): { wording: string } | null {
  if (routeFor(findings.category) !== "fraud_report") return null;
  return { wording: compensationWording(context(findings, records).precheck, findings.category) };
}

function categoryLine(findings: Findings): string {
  const evidence = findings.category_evidence;
  if (findings.category === "unclear" || !evidence) return `Category: ${findings.category}`;
  const basis = evidence.source === "voice" ? "voice note" : "screenshot";
  return `Category: ${findings.category}; basis: "${evidence.quote}" (${basis})`;
}

function transactionLines(ctx: Context): string[] {
  const { payment, payee } = ctx;
  return [
    `Transaction: ${payment.id}, ${inr(payment.amount_inr)} by ${payment.method} on ${istStamp(ctx.occurred)} IST`,
    `Paid to: ${payee.name} (${payee.id}, ${payee.upi_id})`,
  ];
}

function header(ctx: Context, to: string): string[] {
  const who = ctx.customer;
  return [SIMULATED, `To: ${to}`, `From: ${who.name} (customer ${who.id}, ${who.bank})`, `Simulated date: ${istStamp(NOW)} IST`, ""];
}

function deadline(ctx: Context): string {
  return `Reporting deadline: ${isoDay(ctx.due)} (${ctx.left} days left, five calendar days from the transaction).`;
}

function fraudBank(findings: Findings, ctx: Context): string {
  return [
    ...header(ctx, `${ctx.customer.bank}, fraud and disputes team`),
    `Subject: report of a suspected fraudulent transaction ${ctx.payment.id}`,
    ...transactionLines(ctx),
    categoryLine(findings),
    "",
    ...story(findings),
    "",
    `Position: ${wordingFor(findings.category)}`,
    deadline(ctx),
    `Compensation pre-check: ${compensationWording(ctx.precheck, findings.category)}`,
    `Please answer this complaint within ${BANK_REPLY_DAYS} calendar days of receiving it (RBI/2026-27/167).`,
  ].join("\n");
}

function fraudCyber(findings: Findings, ctx: Context): string {
  return [
    ...header(ctx, "National Cyber Crime Helpline 1930 or its portal"),
    `Subject: online financial fraud report for ${ctx.payment.id}`,
    ...transactionLines(ctx),
    `Bank: ${ctx.customer.bank}`,
    categoryLine(findings),
    "",
    ...story(findings),
    "",
    `Position: ${wordingFor(findings.category)}`,
    deadline(ctx),
    "Request: please note the payee account so the bank can act on it.",
  ].join("\n");
}

function orderOf(ctx: Context, records: Records): Order {
  const order = findOrder(records, ctx.payment.order_id);
  if (!order) throw new Error("The payment has no order");
  return order;
}

function merchant(findings: Findings, records: Records): string {
  const ctx = context(findings, records);
  const order = orderOf(ctx, records);
  return [
    ...header(ctx, order.merchant),
    `Subject: refund request for order ${order.id}`,
    `Order: ${order.item}, paid ${inr(ctx.payment.amount_inr)} on ${istStamp(ctx.occurred).slice(0, 10)} (${ctx.payment.id})`,
    `Delivery was promised by ${order.promised_by}. The order has not been marked delivered.`,
    categoryLine(findings),
    "",
    ...story(findings),
    "",
    `Position: ${wordingFor(findings.category)}`,
    "Request: please deliver the order, or refund the amount, and reply in writing.",
  ].join("\n");
}

export function buildReports(route: RouteName, findings: Findings, records: Records): { bank?: string; cyber?: string; merchant?: string } {
  if (route === "fraud_report") {
    const ctx = context(findings, records);
    return { bank: fraudBank(findings, ctx), cyber: fraudCyber(findings, ctx) };
  }
  if (route === "merchant_refund") return { merchant: merchant(findings, records) };
  return {};
}

function item(label: string, ref: string, due: string, left: number | null, state: string): TrackerRow {
  return { label, ref, due, days_left: left, state };
}

function states(approval: Approval | null): [string, string] {
  if (approval === null) return ["waiting for staff approval", "starts when the bank gets the report"];
  if (approval.ok) return ["simulated, not sent", "simulated, waiting for the bank"];
  return ["not approved, nothing sent", "not started"];
}

function reference(approval: Approval | null, kind: string): string {
  const refs = approval?.ok ? approval.references : [];
  return refs.find((r) => r.to === kind)?.ref ?? "";
}

export function buildTracker(route: RouteName, findings: Findings, records: Records, approval: Approval | null): TrackerRow[] {
  const [sent, reply] = states(approval);
  if (route === "fraud_report") {
    const ctx = context(findings, records);
    const due = isoDay(ctx.due);
    const bankDay = dayOf(NOW) + BANK_REPLY_DAYS;
    const approved = approval?.ok === true;
    return [
      item(`Report to ${ctx.customer.bank}`, reference(approval, "bank"), due, ctx.left, sent),
      item("Report to 1930 or its portal", reference(approval, "cyber"), due, ctx.left, sent),
      item("Bank answer to the complaint", "", approved ? isoDay(bankDay) : "", approved ? daysLeft(bankDay) : null, reply),
    ];
  }
  if (route === "merchant_refund") {
    const order = orderOf(context(findings, records), records);
    return [item(`Refund request to ${order.merchant}`, reference(approval, "merchant"), "", null, sent)];
  }
  return [];
}
