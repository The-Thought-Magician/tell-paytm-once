import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { advance, newAgentState } from "../lib/engine/agent";
import { caseFile, caseInputs, isCaseId, pickAnswer } from "../lib/engine/cases";
import { GeminiModel, ModelError, modelName } from "../lib/engine/gemini";
import type { Content, Model } from "../lib/engine/gemini";
import { RECORDS } from "../lib/engine/records";
import type { Json } from "../lib/engine/types";

const key = (process.env.GEMINI_API_KEY ?? "").trim();
if (!key) {
  console.error("Set GEMINI_API_KEY in the environment.");
  process.exit(1);
}

const id = process.argv[2];
if (process.argv.length !== 3 || !isCaseId(id)) {
  console.error("Usage: npm run record -- <police-call|missing-mixer|wrong-transfer>");
  process.exit(1);
}

const turns: Content[] = [];
const answers: string[] = [];
const gemini = new GeminiModel(key, { onWait: (s) => console.error(`Gemini is busy, waiting ${s}s`) });
const model: Model = {
  async generate(history, system, tools: Json) {
    const content = await gemini.generate(history, system, tools);
    turns.push(content);
    return content;
  },
};

const state = newAgentState();
const customerAnswers = caseFile(id).customer_answers;
const deps = { records: RECORDS, model, emit: (kind: string, text: string) => console.log(`[${kind}] ${text}`), inputs: caseInputs(id), replay: null };
try {
  let outcome = await advance(state, deps, null);
  while (typeof outcome === "object") {
    const answer = pickAnswer(customerAnswers, outcome.ask.hi, outcome.ask.en);
    answers.push(answer);
    outcome = await advance(state, deps, answer);
  }
} catch (err) {
  if (err instanceof ModelError) {
    console.error(`Model error: ${err.message}`);
    process.exit(1);
  }
  throw err;
}

if (!state.accepted) {
  console.error("The run did not pass its checks; nothing was written.");
  process.exit(1);
}
const target = join(process.cwd(), "data", "cases", id, "replay.json");
writeFileSync(target, `${JSON.stringify({ case: id, model: modelName(), turns, answers }, null, 1)}\n`);
console.log(`Wrote ${target}`);
