import recordsJson from "../../data/records.json" with { type: "json" };

export type Customer = { id: string; name: string; occupation: string; bank: string };
export type Payment = {
  id: string;
  customer_id: string;
  amount_inr: number;
  method: string;
  occurred_at: string;
  payee_id: string;
  status: string;
  authorised_with: string;
  order_id: string | null;
};
export type Payee = { id: string; name: string; upi_id: string; kind: string; previous_payments_by_customer: number };
export type AppSession = {
  id: string;
  payment_id: string;
  device: string;
  call_active_during_payment: boolean;
  call_minutes_so_far: number;
  screen_shared: boolean;
  pin_attempts: number;
};
export type Order = {
  id: string;
  payment_id: string;
  merchant: string;
  item: string;
  ordered_at: string;
  promised_by: string;
  delivered_at: string | null;
};
export type AnyRecord = Payment | Payee | AppSession | Order;
export type Records = { customer: Customer; payments: Payment[]; payees: Payee[]; app_sessions: AppSession[]; orders: Order[] };

export const RECORDS: Records = recordsJson;

export function findPayment(records: Records, ref: unknown): Payment | null {
  return typeof ref === "string" && ref.startsWith("PAY-") ? (records.payments.find((r) => r.id === ref) ?? null) : null;
}

export function findPayee(records: Records, ref: unknown): Payee | null {
  return typeof ref === "string" && ref.startsWith("PYE-") ? (records.payees.find((r) => r.id === ref) ?? null) : null;
}

export function findOrder(records: Records, ref: unknown): Order | null {
  return typeof ref === "string" && ref.startsWith("ORD-") ? (records.orders.find((r) => r.id === ref) ?? null) : null;
}

export function find(records: Records, ref: unknown): AnyRecord | null {
  if (typeof ref !== "string") return null;
  if (ref.startsWith("SES-")) return records.app_sessions.find((r) => r.id === ref) ?? null;
  return findPayment(records, ref) ?? findPayee(records, ref) ?? findOrder(records, ref);
}
