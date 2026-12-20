import type { Category, RouteName } from "./types";
import { NOW, dayOf, inr, parseDay } from "./time";

export const RULES_START = parseDay("2027-01-01") ?? 0;
export const RULES_END = parseDay("2027-12-31") ?? 0;
export const REPORT_DAYS = 5;
export const BANK_REPLY_DAYS = 45;
const LOSS_LIMIT_INR = 50000;
const CAP_INR = 25000;

const FRAUD_WORDING = "Fits RBI's definition of a fraudulent transaction. The bank decides.";
const ROUTES = new Map<string, RouteName>([
  ["coercion", "fraud_report"],
  ["stolen_credentials", "fraud_report"],
  ["deception", "fraud_report"],
  ["merchant_dispute", "merchant_refund"],
  ["unclear", "staff_review"],
]);
const WORDINGS = new Map<string, string>([
  ["coercion", FRAUD_WORDING],
  ["stolen_credentials", FRAUD_WORDING],
  ["deception", "RBI's definition does not clearly cover this. Report it now; the bank decides."],
  ["merchant_dispute", "This is a refund request to the shop, not a fraud report."],
  ["unclear", "A person will read this case."],
]);
export const CATEGORIES: readonly Category[] = ["coercion", "stolen_credentials", "deception", "merchant_dispute", "unclear"];
const CATEGORY_PLAIN = new Map<string, { en: string; hi: string }>([
  ["coercion", { en: "You approved this payment because someone threatened or pressured you.", hi: "Kisi ne dhamkaya ya dabav dala, isliye aapne yeh payment kiya." }],
  ["stolen_credentials", { en: "Someone else made this payment using your details.", hi: "Kisi aur ne aapki details se yeh payment kiya." }],
  ["deception", { en: "You approved this payment yourself because you were told something false.", hi: "Aapko jhoothi baat batayi gayi, isliye aapne khud yeh payment kiya." }],
  ["merchant_dispute", { en: "You paid for something that did not arrive.", hi: "Aapne jis cheez ke paise diye, woh nahi mili." }],
  ["unclear", { en: "We could not tell what kind of problem this is.", hi: "Hum nahi bata sakte ki yeh kis tarah ki problem hai." }],
]);
export const ROUTE_LABELS: Record<RouteName, string> = {
  fraud_report: "Fraud report to the bank and 1930",
  merchant_refund: "Refund request to the shop",
  staff_review: "Staff review",
};

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && CATEGORIES.some((c) => c === value);
}

export function routeFor(category: unknown): RouteName {
  return (typeof category === "string" && ROUTES.get(category)) || "staff_review";
}

export function categoryPlain(category: unknown): { en: string; hi: string } {
  const plain = (typeof category === "string" && CATEGORY_PLAIN.get(category)) || CATEGORY_PLAIN.get("unclear");
  return { en: plain?.en ?? "", hi: plain?.hi ?? "" };
}

export function wordingFor(category: unknown): string {
  return (typeof category === "string" && WORDINGS.get(category)) || "A person will read this case.";
}

export function dueDay(occurredAt: number): number {
  return dayOf(occurredAt) + REPORT_DAYS;
}

export function daysLeft(due: number, now: number = NOW): number {
  return due - dayOf(now);
}

export interface Precheck {
  passes: boolean;
  up_to_inr: number | null;
  reasons: string[];
}

export function compensationPrecheck(amount: number, occurredAt: number, now: number = NOW): Precheck {
  const day = dayOf(occurredAt);
  const reasons: string[] = [];
  if (amount > LOSS_LIMIT_INR) reasons.push("The loss is above ₹50,000.");
  if (day < RULES_START || day > RULES_END) reasons.push("The transaction is outside 2027-01-01 to 2027-12-31.");
  if (daysLeft(dueDay(occurredAt), now) < 0) reasons.push("The five-day reporting window has passed.");
  const upTo = Math.min(Math.floor((amount * 85) / 100), CAP_INR);
  return { passes: reasons.length === 0, up_to_inr: reasons.length === 0 ? upTo : null, reasons };
}

export function compensationWording(precheck: Precheck, category: unknown): string {
  if (!precheck.passes) return `Does not pass the pre-check: ${precheck.reasons.join(" ")} The bank decides.`;
  const limit = inr(precheck.up_to_inr ?? 0);
  if (category === "deception") {
    return `RBI's definition does not clearly cover this, so compensation is uncertain. If the bank accepts it as fraud, the limit would be ${limit}. The bank decides.`;
  }
  return `May qualify for up to ${limit}. The bank decides.`;
}
