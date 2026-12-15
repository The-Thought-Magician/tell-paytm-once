import { describe, expect, test } from "vitest";
import { falseClaims, runChecks } from "../lib/engine/checks";
import type { Submission } from "../lib/engine/checks";
import type { Check, Fact } from "../lib/engine/types";
import { RECORDS, goodFindings, sub } from "./scripted";

const FETCHED = new Set(["PAY-7001", "PYE-310"]);

function run(findings: Submission, fetched: ReadonlySet<string> = FETCHED): { [id: string]: Check } {
  return Object.fromEntries(runChecks(findings, RECORDS, fetched).map((c) => [c.id, c]));
}

type FactData = { text_en: string; text_hi: string; source: Fact["source"]; ref: string; quote: string };

function fact(source: Fact["source"], ref: string, quote: string): FactData {
  return { text_en: "x", text_hi: "x", source, ref, quote };
}

describe("checks", () => {
  test("good findings pass every check", () => {
    const result = run(sub());
    expect(Object.keys(result)).toEqual(["payment_exists", "fetched", "amount_matches", "time_matches", "quotes_match", "summary_grounded", "category_supported"]);
    expect(Object.values(result).every((c) => c.ok)).toBe(true);
    expect(Object.values(result).every((c) => Object.keys(c).sort().join() === "detail,id,label,ok")).toBe(true);
  });

  test("the passing details read plainly", () => {
    const result = run(sub());
    expect(result.amount_matches.detail).toBe("₹18,000");
    expect(result.time_matches.detail).toBe("5 January 2027, 4:42 pm");
  });

  test("payment_exists fails for an unknown payment", () => {
    const result = run(sub({ payment_id: "PAY-9999" })).payment_exists;
    expect(result.ok).toBe(false);
    expect(result.detail).toBe("No payment 'PAY-9999' for this customer");
  });

  test("payment_exists fails for another customer", () => {
    const other = { ...RECORDS, customer: { ...RECORDS.customer, id: "CUS-0001" } };
    const result = runChecks(sub(), other, FETCHED).find((c) => c.id === "payment_exists");
    expect(result?.ok).toBe(false);
  });

  test("fetched fails when a cited record was not fetched", () => {
    const result = run(sub(), new Set(["PAY-7001"])).fetched;
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("PYE-310");
  });

  test("fetched fails when the payment itself was not fetched", () => {
    expect(run(sub(), new Set(["PYE-310"])).fetched.ok).toBe(false);
  });

  test("amount_matches fails on a wrong amount and writes rupees", () => {
    const result = run(sub({ amount_inr: 10000 })).amount_matches;
    expect(result.ok).toBe(false);
    expect(result.detail).toBe("Finding says ₹10,000; the record says ₹18,000");
  });

  test("time_matches accepts another offset and fails on another time", () => {
    expect(run(sub({ occurred_at: "2027-01-05T11:12:00+00:00" })).time_matches.ok).toBe(true);
    const wrong = run(sub({ occurred_at: "2027-01-05T17:42:00+05:30" })).time_matches;
    expect(wrong.ok).toBe(false);
    expect(wrong.detail).toBe("Finding says 5 January 2027, 5:42 pm; the record says 5 January 2027, 4:42 pm");
    const words = run(sub({ occurred_at: "yesterday" })).time_matches;
    expect(words.ok).toBe(false);
    expect(words.detail).toBe("Finding says yesterday; the record says 5 January 2027, 4:42 pm");
  });

  test("a record quote must equal the record", () => {
    const findings = sub();
    findings.facts[0].quote = "amount_inr=10000";
    expect(run(findings).quotes_match.ok).toBe(false);
  });

  test("a record quote needs a field and a value", () => {
    const findings = sub();
    findings.facts[0].quote = "eighteen thousand";
    expect(run(findings).quotes_match.ok).toBe(false);
  });

  test("two fields in one quote are refused with a hint", () => {
    const findings = sub();
    findings.facts[0].quote = "amount_inr=18000, method=UPI";
    const result = run(findings).quotes_match;
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("use one field per fact");
  });

  test("a quote naming a missing field lists the record fields", () => {
    const findings = sub();
    findings.facts[1].quote = "payee_name=R K Services";
    expect(run(findings).quotes_match.detail).toContain("PYE-310 has no field payee_name. Its fields are id, name, upi_id");
  });

  test("a quote cannot reach prototype properties", () => {
    for (const quote of ["__proto__=x", "constructor=x", "toString=x", "hasOwnProperty=x"]) {
      const findings = sub();
      findings.facts[0].quote = quote;
      expect(run(findings).quotes_match.detail).toContain("has no field");
    }
    const findings = sub();
    findings.facts[0].ref = "__proto__";
    expect(run(findings).quotes_match.detail).toContain("is not a record");
  });

  test("a summary claiming records show a missing receipt fails", () => {
    expect(run(sub({ summary_en: "The records show no incoming credit for her." })).summary_grounded.ok).toBe(false);
  });

  test("a summary claiming non-receipt passes with a null delivery fact", () => {
    const findings = sub({ summary_en: "The records confirm the order was never received." });
    findings.facts.push(fact("record", "ORD-5501", "delivered_at=null"));
    expect(run(findings, new Set([...FETCHED, "ORD-5501"])).summary_grounded.ok).toBe(true);
  });

  test("a customer-only summary about non-receipt passes", () => {
    expect(run(sub({ summary_en: "You told us that the item was never received." })).summary_grounded.ok).toBe(true);
  });

  test("the category needs evidence", () => {
    const findings = sub({ category_evidence: undefined });
    const result = run(findings).category_supported;
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("category_evidence");
  });

  test("the evidence voice quote must be in the transcript", () => {
    const findings = sub({ category_evidence: { source: "voice", quote: "मुझे कुछ नहीं पता", why_en: "x", why_hi: "x" } });
    expect(run(findings).category_supported.ok).toBe(false);
  });

  test("the evidence quote is at most twenty words", () => {
    const evidence = (words: number) => ({ source: "screenshot", quote: Array(words).fill("word").join(" "), why_en: "x", why_hi: "x" });
    expect(run(sub({ category_evidence: evidence(21) })).category_supported.ok).toBe(false);
    expect(run(sub({ category_evidence: evidence(20) })).category_supported.ok).toBe(true);
  });

  test("the passing detail names the category and the quote", () => {
    expect(run(sub()).category_supported.detail).toBe('coercion: "दो घंटे तक कॉल पर रखा"');
  });

  test("unclear needs no evidence", () => {
    const findings = sub({ category: "unclear", payment_id: undefined, amount_inr: undefined, occurred_at: undefined, category_evidence: undefined });
    expect(run(findings).category_supported.ok).toBe(true);
  });

  test("the false claims are all rejected", () => {
    const tests = falseClaims(sub(), RECORDS, FETCHED);
    expect(tests).toHaveLength(3);
    for (const test of tests) {
      expect(test.title).not.toBe("");
      expect(test.changed).not.toBe("");
      expect(test.checks.some((c) => !c.ok)).toBe(true);
    }
    expect(tests[0].changed).toContain("₹28,000");
    expect(tests[1].changed).toContain("PAY-7002");
    expect(tests[2].checks.find((c) => c.id === "quotes_match")?.ok).toBe(false);
  });

  test("the false claims do not change the findings", () => {
    const findings = sub();
    falseClaims(findings, RECORDS, FETCHED);
    expect(findings).toEqual(sub());
  });

  test("a voice quote must be in the transcript", () => {
    const findings = sub();
    findings.facts[2].quote = "मुझे कुछ नहीं पता";
    expect(run(findings).quotes_match.ok).toBe(false);
  });

  test("the category needs a voice or screenshot fact", () => {
    const findings = sub();
    findings.facts = findings.facts.slice(0, 2);
    expect(run(findings).category_supported.ok).toBe(false);
  });

  test("merchant_dispute needs a linked order", () => {
    expect(run(sub({ category: "merchant_dispute" })).category_supported.ok).toBe(false);
    const mixer = sub({
      category: "merchant_dispute",
      payment_id: "PAY-7002",
      occurred_at: "2027-01-03T12:10:00+05:30",
      facts: [fact("record", "PAY-7002", "amount_inr=18000"), fact("screenshot", "", "delivery 5 January")],
    });
    expect(run(mixer, new Set(["PAY-7002"])).category_supported.ok).toBe(true);
  });

  test("unclear without a payment skips the payment checks", () => {
    const findings = sub({
      category: "unclear",
      payment_id: undefined,
      amount_inr: undefined,
      occurred_at: undefined,
      facts: [fact("voice", "", "दो घंटे तक कॉल पर रखा")],
    });
    const result = run(findings);
    expect(Object.keys(result)).toEqual(["fetched", "quotes_match", "summary_grounded", "category_supported"]);
    expect(Object.values(result).every((c) => c.ok)).toBe(true);
  });
});

test("goodFindings is plain data", () => {
  expect(goodFindings().payment_id).toBe("PAY-7001");
});
