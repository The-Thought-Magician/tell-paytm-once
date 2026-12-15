import { clock, dayShortEn, inr } from "./format";
import raw from "./police-call.json";

export const run = raw;

export const CHECK_LABELS: Record<string, string> = {
  payment_exists: "The payment exists and is hers",
  fetched: "Every record cited was opened",
  amount_matches: "The amount matches the payment record",
  time_matches: "The time matches the payment record",
  quotes_match: "Every quote is in its source",
  summary_grounded: "The summary claims no more than the records show",
  category_supported: "The category is backed by what she said or showed",
};

export const REJECT_REASON = "The list of facts was incomplete. Sent back to the AI.";

export const firstReject = run.confirm.trace.flatMap((t) => (t.kind === "reject" ? [t] : []))[0];

export interface Slip {
  id: string;
  title: string;
  fact: string;
  more: string;
}

export function buildSlips(): Slip[] {
  const details = run.confirm.trace.flatMap((t) => (t.detail ? [t.detail] : []));
  const pay = details.flatMap((d) => ("payee_id" in d ? [d] : []))[0];
  const payee = details.flatMap((d) => ("upi_id" in d ? [d] : []))[0];
  const session = details.flatMap((d) => ("call_minutes_so_far" in d ? [d] : []))[0];
  return [
    {
      id: String(pay.id),
      title: `Payment ${pay.id}`,
      fact: `${dayShortEn(String(pay.occurred_at))}, ${clock(String(pay.occurred_at))}`,
      more: `${inr(Number(pay.amount_inr))} by ${pay.method}, ${pay.status}, ${pay.authorised_with}`,
    },
    {
      id: String(payee.id),
      title: `Payee ${payee.id}`,
      fact: payee.previous_payments_by_customer === 0 ? "First payment to this payee" : "",
      more: `${payee.name}, ${payee.kind}, ${payee.upi_id}`,
    },
    {
      id: String(session.id),
      title: `App session ${session.id}`,
      fact: `${session.call_minutes_so_far} minutes on a call while paying`,
      more: `${session.device}, screen not shared, ${session.pin_attempts} PIN attempt`,
    },
    {
      id: "no-order",
      title: "Orders",
      fact: pay.order_id === null ? "No order linked" : "",
      more: `${pay.id} has no order id`,
    },
  ];
}

const rejectDetail = firstReject.detail;
export const rejectCheck = rejectDetail && "checks" in rejectDetail ? (rejectDetail.checks?.[0] ?? null) : null;
