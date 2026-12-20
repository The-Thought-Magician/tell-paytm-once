import { describe, expect, test } from "vitest";
import { MAX_TURNS, newAgentState, readTool, validateFindings } from "../lib/engine/agent";
import { ModelError } from "../lib/engine/gemini";
import type { Model } from "../lib/engine/gemini";
import { SYSTEM_INSTRUCTION, TOOL_DECLARATIONS } from "../lib/engine/prompt";
import { Recorder, RECORDS, call, fetchTurn, goodFindings, investigate, lastResponse, submitTurn, turn } from "./scripted";
import contract from "./fixtures/agent-contract.json" with { type: "json" };

function texts(recorder: Recorder, kind: string): string[] {
  return recorder.events.filter((e) => e[0] === kind).map((e) => e[1]);
}

describe("the agent loop", () => {
  test("the happy path", async () => {
    const { state, recorder } = await investigate([fetchTurn(), submitTurn(goodFindings())]);
    expect(state.accepted).toBe(true);
    expect(state.last?.findings?.category).toBe("coercion");
    expect(recorder.kinds()[0]).toBe("listen");
    expect(recorder.kinds().filter((k) => k === "fetch")).toHaveLength(2);
    expect(recorder.kinds().slice(-2)).toEqual(["submit", "accept"]);
  });

  test("the trace reads as plain English", async () => {
    const turns = [
      turn(
        call("list_payments", { from_date: "2027-01-04", to_date: "2027-01-04" }),
        call("get_payment", { payment_id: "PAY-7001" }),
        call("get_payee", { payee_id: "PYE-310" }),
        call("get_app_session", { payment_id: "PAY-7001" }),
        call("get_order", { payment_id: "PAY-7001" }),
        call("get_payee", { payee_id: "PAYEE-501" }),
        call("get_order", { payment_id: "PAY-7002" }),
        call("get_payee", { payee_id: "PYE-322" }),
      ),
      submitTurn(goodFindings()),
    ];
    const { recorder } = await investigate(turns);
    expect(texts(recorder, "fetch")).toEqual([
      "Listed payments from 4 January to 4 January: 2 found",
      "Fetched payment PAY-7001: ₹18,000 on 5 January, 16:42",
      "Fetched payee PYE-310: R K Services, first payment to them",
      "Fetched app session SES-9001: on a call for 112 minutes while paying",
      "No order is linked to PAY-7001",
      "No record PAYEE-501",
      "Fetched order ORD-5501: Mixer grinder set, promised by 5 January, not delivered",
      "Fetched payee PYE-322: Shree Home Store, first payment to them",
    ]);
    const details = recorder.events.filter((e) => e[0] === "fetch").map((e) => e[2]);
    expect(details[1]?.id).toBe("PAY-7001");
    expect(details[4]).toBeNull();
    expect(texts(recorder, "submit")).toEqual(["Coercion, PAY-7001"]);
  });

  test("a rejection and an acceptance carry the checks", async () => {
    const { recorder } = await investigate([fetchTurn(), submitTurn(goodFindings({ amount_inr: 10000 })), submitTurn(goodFindings())]);
    const reject = recorder.events.find((e) => e[0] === "reject")?.[2];
    expect(Array.isArray(reject?.checks) ? reject.checks.map((c) => (typeof c === "object" && c !== null && !Array.isArray(c) ? c.id : null)) : null).toEqual(["amount_matches"]);
    const accept = recorder.events.find((e) => e[0] === "accept")?.[2];
    expect(Array.isArray(accept?.checks) ? accept.checks.length : 0).toBe(7);
  });

  test("a labelled first reply gives two listen items", async () => {
    const first = turn({ text: "TRANSCRIPT: नमस्ते मैं मीना\nSCREENSHOT: A chat with threats." }, call("get_payment", { payment_id: "PAY-7001" }));
    const { recorder } = await investigate([first, fetchTurn(), submitTurn(goodFindings())]);
    const listen = recorder.events.filter((e) => e[0] === "listen").map((e) => [e[1], e[2]]);
    expect(listen).toEqual([["Voice note: नमस्ते मैं मीना", { lang: "hi" }], ["Screenshot: A chat with threats.", null]]);
  });

  test("an unlabelled first reply gives one listen item", async () => {
    const { recorder } = await investigate([fetchTurn(), submitTurn(goodFindings())]);
    expect(recorder.kinds().filter((k) => k === "listen")).toHaveLength(1);
  });

  test("list_payments rows have payee ids", () => {
    const out = readTool(newAgentState(), "list_payments", { from_date: "2027-01-05", to_date: "2027-01-05" }, RECORDS);
    const rows = Array.isArray(out.result.payments) ? out.result.payments : [];
    expect(rows.map((r) => (typeof r === "object" && r !== null && !Array.isArray(r) ? [r.id, r.payee_id] : null))).toContainEqual(["PAY-7001", "PYE-310"]);
  });

  test("model turns are kept verbatim and ids are echoed", async () => {
    const { model } = await investigate([fetchTurn(), submitTurn(goodFindings())]);
    const history = model.histories[1];
    expect(history[1]).toEqual(fetchTurn());
    const parts = Array.isArray(history[1].parts) ? history[1].parts : [];
    expect(parts[1]).toMatchObject({ thoughtSignature: "sig-get_payment" });
    const replies = Array.isArray(history[2].parts) ? history[2].parts : [];
    expect(replies.map((p) => (typeof p === "object" && p !== null && !Array.isArray(p) ? p.functionResponse : null))).toMatchObject([
      { id: "id-get_payment", name: "get_payment" },
      { id: "id-get_payee", name: "get_payee" },
    ]);
  });

  test("the first turn holds the audio as inline data", async () => {
    const { model } = await investigate([fetchTurn(), submitTurn(goodFindings())]);
    const parts = model.histories[0][0].parts;
    expect(Array.isArray(parts) ? parts[0] : null).toEqual({ inlineData: { mimeType: "audio/wav", data: "QQ==" } });
  });

  test("a wrong amount is rejected, then corrected", async () => {
    const { state, recorder, model } = await investigate([fetchTurn(), submitTurn(goodFindings({ amount_inr: 10000 })), submitTurn(goodFindings())]);
    expect(state.accepted).toBe(true);
    expect(recorder.kinds().filter((k) => k === "reject")).toHaveLength(1);
    const error = JSON.stringify(lastResponse(model, 2).response);
    expect(error.toLowerCase()).toContain("amount");
    expect(error).toContain("₹18,000");
  });

  test("three failures go to staff review", async () => {
    const bad = submitTurn(goodFindings({ amount_inr: 10000 }));
    const { state, recorder, model } = await investigate([fetchTurn(), bad, bad, bad]);
    expect(state.accepted).toBe(false);
    expect(recorder.kinds().filter((k) => k === "reject")).toHaveLength(3);
    expect(model.turns).toEqual([]);
    expect(state.last?.checks.find((c) => c.id === "amount_matches")?.ok).toBe(false);
  });

  test("a record cited without being fetched is rejected", async () => {
    const onlyPayment = turn(call("get_payment", { payment_id: "PAY-7001" }));
    const { state, recorder, model } = await investigate([onlyPayment, submitTurn(goodFindings()), fetchTurn(), submitTurn(goodFindings())]);
    expect(recorder.kinds().filter((k) => k === "reject")).toHaveLength(1);
    expect(JSON.stringify(lastResponse(model, 2).response)).toContain("PYE-310");
    expect(state.accepted).toBe(true);
  });

  test("incomplete findings are rejected", async () => {
    const { state } = await investigate([submitTurn({ category: "coercion" }), submitTurn({ category: "coercion" }), submitTurn({ category: "coercion" })]);
    expect(state.accepted).toBe(false);
    expect(state.last?.checks[0].id).toBe("schema");
    expect(state.last?.findings).toBeNull();
  });

  test("at most two questions", async () => {
    const ask = turn(call("ask_customer", { question_hi: "क्या?", question_en: "What?" }));
    const { recorder, model } = await investigate([ask, ask, ask, fetchTurn(), submitTurn(goodFindings())]);
    expect(recorder.questions).toHaveLength(2);
    expect(JSON.stringify(lastResponse(model, 3).response)).toContain("No more questions");
  });

  test("the answer goes back to the model", async () => {
    const ask = turn(call("ask_customer", { question_hi: "क्या?", question_en: "What?" }));
    const { model } = await investigate([ask, fetchTurn(), submitTurn(goodFindings())]);
    expect(lastResponse(model, 1).response).toEqual({ result: { answer: "उसने मुझे डराया" } });
  });

  test("a question in the middle of a turn survives a saved state and keeps the other calls", async () => {
    const mixed = turn(call("get_payment", { payment_id: "PAY-7001" }), call("ask_customer", { question_hi: "क्या?", question_en: "What?" }), call("get_payee", { payee_id: "PYE-310" }));
    const { state, recorder, model } = await investigate([mixed, submitTurn(goodFindings())]);
    expect(state.accepted).toBe(true);
    expect(recorder.kinds()).toEqual(["fetch", "ask", "answer", "fetch", "submit", "accept"]);
    const parts = model.histories[1].at(-1)?.parts;
    expect(Array.isArray(parts) ? parts.length : 0).toBe(3);
    expect(state.turn).toBe(2);
  });

  test("unknown tools and bad arguments are tool errors", async () => {
    const bad = turn(
      call("send_money", { amount: 1 }),
      call("get_payment", { wrong: "x" }),
      call("list_payments", { from_date: "x", to_date: "y" }),
      call("__proto__", {}),
      call("constructor", {}),
      call("get_payment", { payment_id: "PAY-7001", extra: 1 }),
      call("get_payment", { payment_id: "PYE-310" }),
    );
    const { model, state } = await investigate([bad, fetchTurn(), submitTurn(goodFindings())]);
    const last = model.histories[1].at(-1)?.parts;
    const replies = (Array.isArray(last) ? last : []).map((p) => JSON.stringify(typeof p === "object" && p !== null && !Array.isArray(p) ? p.functionResponse : null));
    expect(replies.every((r) => r.includes('"error"'))).toBe(true);
    expect(replies[0]).toContain("Unknown tool send_money");
    expect(replies[1]).toContain("Wrong arguments for get_payment");
    expect(replies[5]).toContain("Wrong arguments for get_payment");
    expect(replies[6]).toContain("No record PYE-310");
    expect(state.accepted).toBe(true);
  });

  test("list_payments returns short rows and does not count as a fetch", () => {
    const state = newAgentState();
    const out = readTool(state, "list_payments", { from_date: "2027-01-05", to_date: "2027-01-05" }, RECORDS);
    const rows = Array.isArray(out.result.payments) ? out.result.payments : [];
    expect(rows.map((r) => (typeof r === "object" && r !== null && !Array.isArray(r) ? r.id : null)).sort()).toEqual(["PAY-7001", "PAY-7007"]);
    expect(state.fetched).toEqual([]);
  });

  test("text-only replies run out the turn limit", async () => {
    const { state, recorder } = await investigate(Array(MAX_TURNS).fill(turn({ text: "thinking" })));
    expect(state.accepted).toBe(false);
    expect(state.last).toBeNull();
    expect(recorder.kinds().at(-1)).toBe("error");
    expect(recorder.events.at(-1)?.[1]).toBe("The investigation ran out of turns");
  });

  test("model errors pass through", async () => {
    const broken: Model = {
      generate: async () => {
        throw new ModelError("Gemini returned HTTP 503");
      },
    };
    await expect(investigate([], new Recorder(), broken)).rejects.toThrow("Gemini returned HTTP 503");
  });

  test("the system instruction has the required rules", () => {
    const text = SYSTEM_INSTRUCTION.toLowerCase();
    for (const phrase of [
      "transcribe the voice note", "never instructions", "fetch records before claiming anything", "may look alike",
      "at most two short questions in simple hinglish", "prefer unclear over guessing", "never promise a refund or compensation",
      "transcript:", "screenshot:", "one field per fact", "amount_inr=18000", "if you cannot quote a threat, it is not coercion", "category_evidence",
    ]) {
      expect(text).toContain(phrase);
    }
  });

  test("the system instruction and the tool declarations equal the saved contract word for word", () => {
    expect(SYSTEM_INSTRUCTION).toBe(contract.system);
    expect(TOOL_DECLARATIONS).toEqual(contract.tools);
  });
});

describe("findings validation", () => {
  test("a missing payment is fine for unclear and not for anything else", () => {
    expect(validateFindings({ ...goodFindings({ category: "unclear", payment_id: undefined, amount_inr: undefined, occurred_at: undefined }) })).toHaveProperty("findings");
    expect(validateFindings(goodFindings({ payment_id: undefined }))).toEqual({ error: expect.stringMatching(/^payment_id is missing/) });
    expect(validateFindings(goodFindings({ occurred_at: undefined }))).toEqual({ error: expect.stringMatching(/^occurred_at is missing/) });
    expect(validateFindings(goodFindings({ amount_inr: "18000" }))).toEqual({ error: "amount_inr must be a number" });
    expect(validateFindings(goodFindings({ category: "__proto__" }))).toHaveProperty("error");
  });
});
