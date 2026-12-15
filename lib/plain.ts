import type { Category, Check } from "./engine/types";
import { has, inr, stamp } from "./format";

export const CHECK_ORDER = ["payment_exists", "fetched", "amount_matches", "time_matches", "quotes_match", "summary_grounded", "category_supported"];

const LABELS: Record<string, string> = {
  schema: "The list of facts is complete",
  payment_exists: "The payment exists and is hers",
  fetched: "Every record cited was opened",
  amount_matches: "The amount matches the payment record",
  time_matches: "The time matches the payment record",
  quotes_match: "Every quote is in its source",
  summary_grounded: "The summary claims no more than the records show",
  category_supported: "The category is backed by what she said or showed",
};

const CATEGORY: Record<Category, string> = {
  coercion: "being threatened",
  stolen_credentials: "stolen details",
  deception: "being deceived",
  merchant_dispute: "a shop dispute",
  unclear: "unclear",
};

const ISO = /\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:[+-]\d\d:\d\d|Z)?/g;

export function checkLabel(c: Check): string {
  return LABELS[c.id] ?? c.label;
}

function money(s: string): string {
  return inr(Number(s));
}

function twoSides(detail: string, fix: (s: string) => string, subject: string): string | null {
  const m = /Finding says (.+?); the record says (.+?)$/.exec(detail);
  return m ? `The AI said ${fix(m[1])}. ${subject} says ${fix(m[2])}.` : null;
}

function strip(detail: string): string {
  const text = detail
    .replace(ISO, (t) => stamp(t))
    .replace(/\b([a-z]+(?:_[a-z]+)+)\b/g, (w) => CATEGORY[w as Category] ?? "");
  return /[{}]|_[a-z]/.test(text) ? "" : text.trim();
}

function quote(detail: string): string {
  const m = /^(voice|screenshot) quote '(.*)' is not in/.exec(detail);
  if (!m) return "The AI quoted words that are not in what Meena said or showed.";
  return m[1] === "voice" ? `The AI quoted words Meena never said: “${m[2]}”.` : `The AI quoted words that are not in the screenshot: “${m[2]}”.`;
}

function category(detail: string): string {
  const m = /^([a-z_]+) needs an order linked to the payment/.exec(detail);
  if (m) return `The AI called this ${CATEGORY[m[1] as Category] ?? "a different kind of case"}, but no order is linked to the payment.`;
  return "The category is not backed by anything Meena said or showed.";
}

export function plainFailure(c: Check): string {
  const d = has(c.detail) ? c.detail : "";
  switch (c.id) {
    case "schema":
      return "The list of facts was incomplete. Sent back to the AI.";
    case "payment_exists":
      return "The payment the AI named is not in Meena's records, or is not hers.";
    case "fetched": {
      const m = /Not fetched in this case: (.+?)\.(?: Fetch|$)/.exec(d);
      return m ? `The AI cited a record it never opened: ${m[1]}.` : "The AI cited a record it never opened.";
    }
    case "amount_matches":
      return twoSides(d, money, "The payment record") ?? "The amount does not match the payment record.";
    case "time_matches":
      return twoSides(d, (s) => stamp(s), "The payment record") ?? "The time does not match the payment record.";
    case "quotes_match":
      return quote(d);
    case "summary_grounded":
      return "The summary claims more than the records show.";
    case "category_supported":
      return category(d);
    default: {
      const rest = strip(d);
      return rest === "" ? `${c.label}: this check failed.` : `${c.label}: ${rest}`;
    }
  }
}
