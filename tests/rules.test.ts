import { afterEach, describe, expect, test } from "vitest";
import { categoryPlain, compensationPrecheck, compensationWording, daysLeft, dueDay, routeFor, wordingFor, CATEGORIES } from "../lib/engine/rules";
import { NOW, dayOf, isoDay, parseDay, parseTime, plainTime } from "../lib/engine/time";

function at(stamp: string): number {
  const ms = parseTime(stamp);
  if (ms === null) throw new Error(`bad time ${stamp}`);
  return ms;
}

function day(text: string): number {
  const value = parseDay(text);
  if (value === null) throw new Error(`bad day ${text}`);
  return value;
}

const precheck = (amount: number, stamp: string) => compensationPrecheck(amount, at(stamp));

describe("rules", () => {
  test("the due date is five days later", () => {
    expect(isoDay(dueDay(at("2027-01-05T16:42:00+05:30")))).toBe("2027-01-10");
  });

  test("days left count from the simulated today", () => {
    expect(daysLeft(day("2027-01-10"))).toBe(4);
    expect(daysLeft(day("2027-01-05"))).toBe(-1);
  });

  test("routes and wording", () => {
    expect(routeFor("coercion")).toBe("fraud_report");
    expect(routeFor("deception")).toBe("fraud_report");
    expect(routeFor("merchant_dispute")).toBe("merchant_refund");
    expect(routeFor("unclear")).toBe("staff_review");
    expect(routeFor("invented")).toBe("staff_review");
    expect(routeFor("__proto__")).toBe("staff_review");
    expect(routeFor("constructor")).toBe("staff_review");
    expect(wordingFor("deception")).toContain("does not clearly cover");
    expect(wordingFor("toString")).toBe("A person will read this case.");
  });

  test("the start boundary", () => {
    expect(precheck(1000, "2026-12-31T23:59:00+05:30").passes).toBe(false);
    expect(precheck(1000, "2027-01-01T00:00:00+05:30").passes).toBe(true);
  });

  test("the end boundary", () => {
    expect(precheck(1000, "2027-12-31T23:59:00+05:30").passes).toBe(true);
    expect(precheck(1000, "2028-01-01T00:00:00+05:30").passes).toBe(false);
  });

  test("the loss limit", () => {
    expect(precheck(50000, "2027-01-05T10:00:00+05:30").passes).toBe(true);
    expect(precheck(50001, "2027-01-05T10:00:00+05:30").passes).toBe(false);
  });

  test("a late report fails", () => {
    const later = NOW + 2 * 86_400_000;
    const result = compensationPrecheck(1000, at("2027-01-01T10:00:00+05:30"), later);
    expect(result.passes).toBe(false);
    expect(result.reasons[0]).toContain("five-day");
  });

  test("the figure is 85 percent", () => {
    expect(precheck(18000, "2027-01-05T16:42:00+05:30").up_to_inr).toBe(15300);
    expect(precheck(9500, "2027-01-04T19:05:00+05:30").up_to_inr).toBe(8075);
  });

  test("the figure is capped at 25000", () => {
    expect(precheck(30000, "2027-01-05T10:00:00+05:30").up_to_inr).toBe(25000);
    expect(precheck(50000, "2027-01-05T10:00:00+05:30").up_to_inr).toBe(25000);
  });

  test("the wording never promises", () => {
    expect(compensationWording(precheck(18000, "2027-01-05T16:42:00+05:30"), "coercion")).toBe("May qualify for up to ₹15,300. The bank decides.");
  });

  test("the deception wording is not a promise", () => {
    expect(compensationWording(precheck(9500, "2027-01-04T19:05:00+05:30"), "deception")).toBe(
      "RBI's definition does not clearly cover this, so compensation is uncertain. If the bank accepts it as fraud, the limit would be ₹8,075. The bank decides.",
    );
  });

  test("every category has plain words in English and Hindi", () => {
    for (const category of CATEGORIES) {
      const plain = categoryPlain(category);
      expect(plain.en).not.toBe("");
      expect(plain.hi).not.toBe("");
    }
    expect(categoryPlain("coercion").en).toBe("You approved this payment because someone threatened or pressured you.");
    expect(categoryPlain("__proto__").en).toBe("We could not tell what kind of problem this is.");
  });
});

describe("IST maths does not depend on the server time zone", () => {
  const original = process.env.TZ;
  afterEach(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  test.each(["America/Los_Angeles", "Asia/Tokyo", "UTC"])("in %s", (zone) => {
    process.env.TZ = zone;
    const late = at("2027-01-05T23:30:00+05:30");
    expect(isoDay(dayOf(late))).toBe("2027-01-05");
    expect(isoDay(dueDay(late))).toBe("2027-01-10");
    expect(plainTime(at("2027-01-05T16:42:00+05:30"))).toBe("5 January 2027, 4:42 pm");
    expect(plainTime(at("2027-01-05T11:12:00+00:00"))).toBe("5 January 2027, 4:42 pm");
    expect(plainTime(at("2027-01-05T00:05:00+05:30"))).toBe("5 January 2027, 12:05 am");
    expect(plainTime(at("2027-01-05T12:05:00+05:30"))).toBe("5 January 2027, 12:05 pm");
    expect(precheck(1000, "2027-01-01T00:00:00+05:30").passes).toBe(true);
  });

  test("a time without an offset means IST", () => {
    expect(at("2027-01-05T16:42:00")).toBe(at("2027-01-05T16:42:00+05:30"));
    expect(at("2027-01-05")).toBe(at("2027-01-05T00:00:00+05:30"));
    expect(parseTime("2027-02-30T10:00:00")).toBeNull();
    expect(parseTime("yesterday")).toBeNull();
  });
});
