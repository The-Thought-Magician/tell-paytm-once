import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (err) {
      if (specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier)) return next(`${specifier}.ts`, context);
      throw err;
    }
  },
});

const { advance, newAgentState } = await import("../lib/engine/agent");
const { CASE_IDS, caseFile, caseInputs, isCaseId, pickAnswer } = await import("../lib/engine/cases");
const { GeminiModel, ModelError } = await import("../lib/engine/gemini");
const { RECORDS } = await import("../lib/engine/records");

const key = (process.env.GEMINI_API_KEY ?? "").trim();
if (!key) {
  console.error("Set GEMINI_API_KEY in the environment.");
  process.exit(1);
}

const args = process.argv.slice(2);
const count = args.find((a) => /^\d+$/.test(a));
const runs = count ? Number(count) : 3;
const ids = args.filter((a) => a !== count);
for (const id of ids) {
  if (!isCaseId(id)) {
    console.error(`Unknown case '${id}'`);
    process.exit(1);
  }
}

async function evaluate(id: (typeof CASE_IDS)[number], number: number): Promise<string[]> {
  const state = newAgentState();
  const answers = caseFile(id).customer_answers;
  const deps = { records: RECORDS, model: new GeminiModel(key, { onWait: (s) => console.error(`Gemini is busy, waiting ${s}s`) }), emit: () => undefined, inputs: caseInputs(id), replay: null };
  try {
    let outcome = await advance(state, deps, null);
    while (typeof outcome === "object") outcome = await advance(state, deps, pickAnswer(answers, outcome.ask.hi, outcome.ask.en));
  } catch (err) {
    if (err instanceof ModelError) return [id, String(number), "model error", err.message, "FAIL"];
    throw err;
  }
  const found = state.last?.findings;
  const expected = caseFile(id).expected;
  const same = state.accepted && found?.category === expected.category && found?.payment_id === expected.payment_id;
  return [id, String(number), String(found?.category), String(found?.payment_id), same ? "ok" : "FAIL"];
}

const rows: string[][] = [];
for (const id of ids.length > 0 ? ids.filter(isCaseId) : CASE_IDS) {
  for (let number = 1; number <= runs; number += 1) rows.push(await evaluate(id, number));
}
console.log(`${"case".padEnd(16)}${"run".padEnd(5)}${"category".padEnd(20)}${"payment".padEnd(12)}result`);
for (const row of rows) console.log(`${row[0].padEnd(16)}${row[1].padEnd(5)}${row[2].padEnd(20)}${row[3].padEnd(12)}${row[4]}`);
console.log(`${rows.filter((r) => r[4] === "ok").length} of ${rows.length} matched \`expected\``);
