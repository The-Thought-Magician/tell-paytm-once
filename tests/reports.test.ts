import { describe, expect, test } from "vitest";
import { buildReports, buildTracker, compensationFor } from "../lib/engine/reports";
import type { Approval } from "../lib/engine/types";
import { RECORDS, fin } from "./scripted";

const MIXER = fin({
  category: "merchant_dispute",
  payment_id: "PAY-7002",
  occurred_at: "2027-01-03T12:10:00+05:30",
  summary_en: "The mixer never came.",
  summary_hi: "मिक्सर नहीं आया।",
  facts: [{ text_en: "Not delivered", text_hi: "नहीं आया", source: "screenshot", ref: "", quote: "delivery 5 January" }],
});
const APPROVED: Approval = {
  reviewer: "A",
  ok: true,
  at: "2027-01-06T10:30:00+05:30",
  references: [
    { to: "bank", ref: "DEMO-BANK-0001", state: "simulated, not sent" },
    { to: "cyber", ref: "DEMO-1930-0001", state: "simulated, not sent" },
  ],
};

describe("reports", () => {
  test("the fraud reports", () => {
    const built = buildReports("fraud_report", fin(), RECORDS);
    expect(Object.keys(built)).toEqual(["bank", "cyber"]);
    expect(built.bank).toContain("Fits RBI's definition of a fraudulent transaction. The bank decides.");
    expect(built.bank).toContain("2027-01-10 (4 days left");
    expect(built.bank).toContain("up to ₹15,300");
    expect(built.bank).toContain("45 calendar days");
    expect(built.bank).toContain("Transaction: PAY-7001, ₹18,000 by UPI on 2027-01-05 16:42 IST");
    expect(built.bank).toContain("Simulated date: 2027-01-06 10:30 IST");
    expect(built.cyber).toContain("SIMULATED, NOT SENT");
    expect(built.cyber).toContain("1930");
  });

  test("the merchant report has no 1930 wording", () => {
    const built = buildReports("merchant_refund", MIXER, RECORDS);
    expect(Object.keys(built)).toEqual(["merchant"]);
    expect(built.merchant).not.toContain("1930");
    expect(built.merchant).toContain("This is a refund request to the shop, not a fraud report.");
    expect(built.merchant).toContain("Shree Home Store");
    expect(built.merchant).toContain("paid ₹18,000 on 2027-01-03 (PAY-7002)");
    expect(compensationFor(MIXER, RECORDS)).toBeNull();
    expect(built.merchant).not.toContain("ompensation");
  });

  test("the category line names the basis", () => {
    expect(buildReports("fraud_report", fin(), RECORDS).bank).toContain('Category: coercion; basis: "दो घंटे तक कॉल पर रखा" (voice note)');
  });

  test("staff review has no reports", () => {
    expect(buildReports("staff_review", fin(), RECORDS)).toEqual({});
    expect(buildTracker("staff_review", fin(), RECORDS, null)).toEqual([]);
  });

  test("the compensation wording", () => {
    expect(compensationFor(fin(), RECORDS)).toEqual({ wording: "May qualify for up to ₹15,300. The bank decides." });
  });

  test("a deception report does not promise", () => {
    const findings = fin({ category: "deception", payment_id: "PAY-7003", amount_inr: 9500, occurred_at: "2027-01-04T19:05:00+05:30" });
    const bank = buildReports("fraud_report", findings, RECORDS).bank ?? "";
    expect(bank).toContain("compensation is uncertain");
    expect(bank).not.toContain("May qualify");
  });

  test("the tracker before and after approval", () => {
    const before = buildTracker("fraud_report", fin(), RECORDS, null);
    expect(before.map((i) => i.due)).toEqual(["2027-01-10", "2027-01-10", ""]);
    expect(before[0].days_left).toBe(4);
    expect(before[2].days_left).toBeNull();
    expect(before[0].ref).toBe("");
    const after = buildTracker("fraud_report", fin(), RECORDS, APPROVED);
    expect(after.map((i) => i.ref)).toEqual(["DEMO-BANK-0001", "DEMO-1930-0001", ""]);
    expect(after[0].state).toBe("simulated, not sent");
    expect([after[2].due, after[2].days_left]).toEqual(["2027-02-20", 45]);
  });

  test("the merchant tracker", () => {
    const item = buildTracker("merchant_refund", MIXER, RECORDS, null)[0];
    expect(item.label).toBe("Refund request to Shree Home Store");
    expect([item.due, item.days_left]).toEqual(["", null]);
  });
});
