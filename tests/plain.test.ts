import { expect, test } from "vitest";
import { falseClaims } from "../lib/engine/checks";
import { RECORDS } from "../lib/engine/records";
import type { Findings } from "../lib/engine/types";
import { plainFailure } from "../lib/plain";
import police from "./fixtures/police-call.json";

test("the screen words the engine's real failures without raw values", () => {
  const findings = police.confirm.findings as Findings;
  const claims = falseClaims(structuredClone(findings), RECORDS, new Set(["PAY-7001", "PYE-310", "SES-9001"]));
  const lines = claims.flatMap((c) => c.checks.filter((k) => !k.ok).map(plainFailure));
  expect(lines).toContain("The AI said ₹28,000. The payment record says ₹18,000.");
  expect(lines).toContain("The AI said 5 January 2027, 4:42 pm. The payment record says 3 January 2027, 12:10 pm.");
  expect(lines.join(" ")).not.toMatch(/NaN|undefined|[{}]|_[a-z]/);
});

test("a name taken from the wrong record is explained as that", () => {
  const detail = "PAY-7001 has no field payee_name. Its fields are id, customer_id";
  expect(plainFailure({ id: "quotes_match", ok: false, label: "", detail })).toBe("The AI took the payee's name from the wrong record. PAY-7001 does not hold it.");
});

test("a long voice quote is cut short", () => {
  const detail = "voice quote 'a b c d e f g h i j k l' is not in the transcript";
  expect(plainFailure({ id: "quotes_match", ok: false, label: "", detail })).toBe("This quote is not word for word in Meena's voice note: “a b c d e f g h…”.");
});
