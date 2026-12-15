import { describe, expect, test } from "vitest";
import police from "../data/cases/police-call/case.json" with { type: "json" };
import mixer from "../data/cases/missing-mixer/case.json" with { type: "json" };
import wrong from "../data/cases/wrong-transfer/case.json" with { type: "json" };
import { RECORDS } from "../lib/engine/records";

describe("the shipped data", () => {
  test.each([
    ["police-call", police],
    ["missing-mixer", mixer],
    ["wrong-transfer", wrong],
  ])("the case file of %s follows the contract", (id, file) => {
    expect(file.id).toBe(id);
    const words = file.voice_text.split(/\s+/).length;
    expect(words).toBeGreaterThanOrEqual(45);
    expect(words).toBeLessThanOrEqual(70);
    expect(file.screenshot_lines.length).toBeGreaterThanOrEqual(5);
    expect(file.screenshot_lines.length).toBeLessThan(8);
    for (const line of file.screenshot_lines) {
      expect(Object.keys(line).sort()).toEqual(["from", "text", "time"]);
      expect(["them", "me"]).toContain(line.from);
    }
    expect(Object.keys(file.expected).sort()).toEqual(["category", "payment_id"]);
    expect(file.voice_text).toMatch(/[ऀ-ॿ]/);
  });

  test("the records", () => {
    const ids = RECORDS.payments.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(["PAY-7001", "PAY-7002", "PAY-7003"]));
    expect(RECORDS.customer.id).toBe("CUS-2041");
  });
});
