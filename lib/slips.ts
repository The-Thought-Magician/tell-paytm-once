import type { Json, TraceItem } from "./engine/types";
import { dayEn, has, inr, stamp } from "./format";

export interface Slip {
  key: string;
  title: string;
  fact: string;
  more: string;
}

type Rec = { [key: string]: Json };

function text(r: Rec, k: string): string {
  const v = r[k];
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}

function words(k: string): string {
  return k.replace(/_/g, " ");
}

function payment(r: Rec): Slip {
  const bits = [`${inr(Number(r.amount_inr))} by ${text(r, "method")}`, text(r, "status"), text(r, "authorised_with")].filter(has);
  return { key: text(r, "id"), title: `Payment ${text(r, "id")}`, fact: has(text(r, "occurred_at")) ? stamp(text(r, "occurred_at")) : "Payment", more: bits.join(", ") };
}

function payee(r: Rec): Slip {
  const first = r.previous_payments_by_customer === 0;
  return { key: text(r, "id"), title: `Payee ${text(r, "id")}`, fact: first ? "First payment to this payee" : `${text(r, "name")}`, more: [text(r, "name"), text(r, "kind"), text(r, "upi_id")].filter(has).join(", ") };
}

function session(r: Rec): Slip {
  const minutes = Number(r.call_minutes_so_far);
  const onCall = r.call_active_during_payment === true;
  const tail = [text(r, "device"), r.screen_shared === true ? "screen shared" : "screen not shared", `${text(r, "pin_attempts")} PIN attempt${r.pin_attempts === 1 ? "" : "s"}`];
  return {
    key: text(r, "id"),
    title: `App session ${text(r, "id")}`,
    fact: onCall ? `${minutes} minutes on a call while paying` : "Not on a call while paying",
    more: tail.join(", "),
  };
}

function order(r: Rec): Slip {
  const delivered = text(r, "delivered_at");
  const promised = has(text(r, "promised_by")) ? `Promised by ${dayEn(text(r, "promised_by"))}` : "";
  return {
    key: text(r, "id"),
    title: `Order ${text(r, "id")}`,
    fact: text(r, "item") || "Order",
    more: [promised, has(delivered) ? `delivered ${dayEn(delivered)}` : "not delivered"].filter(has).join(", "),
  };
}

function other(r: Rec): Slip {
  const rows = Object.entries(r)
    .filter(([k, v]) => k !== "id" && (typeof v === "string" || typeof v === "number"))
    .map(([k, v]) => `${words(k)} ${String(v)}`);
  return { key: text(r, "id") || rows.join("|"), title: text(r, "id") || "Record", fact: rows[0] ?? "Record opened", more: rows.slice(1, 4).join(", ") };
}

function plainText(item: TraceItem): Slip {
  const t = item.text;
  if (/^Listed payments/.test(t)) {
    const found = /: (\d+) found/.exec(t);
    return { key: `n${item.n}`, title: "Payment list", fact: found ? `${found[1]} payments found` : "Payments listed", more: t.replace(/: \d+ found.*/, "") };
  }
  if (/^No order/.test(t)) return { key: `n${item.n}`, title: "Orders", fact: "No order linked", more: t.replace(/^No order is linked to /, "") + " has no order" };
  return { key: `n${item.n}`, title: "Record", fact: t, more: "" };
}

export function slipFor(item: TraceItem): Slip {
  const r = item.detail;
  if (!r) return plainText(item);
  if ("payee_id" in r && "amount_inr" in r) return payment(r);
  if ("upi_id" in r) return payee(r);
  if ("call_minutes_so_far" in r) return session(r);
  if ("promised_by" in r || "item" in r) return order(r);
  return other(r);
}

export function slipsOf(trace: TraceItem[]): Slip[] {
  return trace.filter((t) => t.kind === "fetch").map(slipFor);
}
