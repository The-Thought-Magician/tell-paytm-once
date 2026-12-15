import { expect, test } from "vitest";
import { belief } from "../lib/desk";

test("the staff headline speaks about Meena, not to her", () => {
  expect(belief("You paid ₹9,500 on 4 January after someone claimed he sent money to your account. It never came.")).toBe("Meena Devi paid ₹9,500 on 4 January after someone claimed he sent money to her account.");
  expect(belief("You paid ₹18,000 to R K Services because a man threatened you while you were on a call.")).toBe("Meena Devi paid R K Services because a man threatened her while she was on a call.");
});
