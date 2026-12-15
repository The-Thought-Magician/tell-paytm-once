import { newAgentState, advance } from "../lib/engine/agent";
import type { AgentState, Emit, Outcome } from "../lib/engine/agent";
import policeCase from "../data/cases/police-call/case.json" with { type: "json" };
import type { Content, Model } from "../lib/engine/gemini";
import type { Obj } from "../lib/engine/json";
import { RECORDS } from "../lib/engine/records";
import type { Findings, Json, TraceItem } from "../lib/engine/types";
import type { Submission } from "../lib/engine/checks";

export { RECORDS };
export const TRANSCRIPT: string = policeCase.voice_text;

type Changes = { [key: string]: Json | undefined };

function base(): Obj {
  return {
    category: "coercion",
    category_evidence: {
      source: "voice",
      quote: "दो घंटे तक कॉल पर रखा",
      why_en: "Someone kept you on a call and threatened you.",
      why_hi: "किसी ने आपको कॉल पर रखा और धमकाया।",
    },
    payment_id: "PAY-7001",
    amount_inr: 18000,
    occurred_at: "2027-01-05T16:42:00+05:30",
    summary_hi: "वीडियो कॉल पर डराकर पैसे भेजवाए गए।",
    summary_en: "She approved ₹18,000 out of fear during a video call.",
    transcript: TRANSCRIPT,
    facts: [
      { text_en: "Paid ₹18,000", text_hi: "18,000 रुपये दिए", source: "record", ref: "PAY-7001", quote: "amount_inr=18000" },
      { text_en: "Paid R K Services", text_hi: "आर के सर्विसेज़ को", source: "record", ref: "PYE-310", quote: "name=R K Services" },
      { text_en: "Kept on a video call", text_hi: "वीडियो कॉल पर रखा", source: "voice", ref: "", quote: "दो घंटे तक कॉल पर रखा" },
      { text_en: "Told not to cut the call", text_hi: "कॉल न काटने को कहा", source: "screenshot", ref: "", quote: "Do not cut the call" },
    ],
  };
}

export function goodFindings(changes: Changes = {}): Obj {
  const out: Obj = JSON.parse(JSON.stringify({ ...base(), ...changes }));
  return out;
}

export function fin(changes: Changes = {}): Findings {
  const out: Findings = JSON.parse(JSON.stringify({ ...base(), ...changes }));
  return out;
}

export function sub(changes: Changes = {}): Submission {
  const out: Submission = JSON.parse(JSON.stringify({ ...base(), ...changes }));
  return out;
}

export function call(name: string, args: Obj): Obj {
  return { functionCall: { name, args, id: `id-${name}` }, thoughtSignature: `sig-${name}` };
}

export function turn(...parts: Obj[]): Content {
  return { role: "model", parts };
}

export function fetchTurn(): Content {
  return turn({ text: TRANSCRIPT }, call("get_payment", { payment_id: "PAY-7001" }), call("get_payee", { payee_id: "PYE-310" }));
}

export function submitTurn(findings: Obj): Content {
  return turn(call("submit_findings", findings));
}

export class ScriptedModel implements Model {
  turns: Content[];
  histories: Content[][] = [];

  constructor(turns: Content[]) {
    this.turns = [...turns];
  }

  async generate(history: Content[]): Promise<Content> {
    this.histories.push(structuredClone(history));
    const next = this.turns.shift();
    if (next === undefined) throw new Error("The script ran out of turns");
    return next;
  }
}

export class Recorder {
  events: [TraceItem["kind"], string, TraceItem["detail"]][] = [];
  questions: [string, string][] = [];
  answer: string;

  constructor(answer = "उसने मुझे डराया") {
    this.answer = answer;
  }

  emit: Emit = (kind, text, detail) => {
    this.events.push([kind, text, detail]);
  };

  kinds(): string[] {
    return this.events.map((e) => e[0]);
  }
}

export interface Investigation {
  outcome: Outcome;
  state: AgentState;
  recorder: Recorder;
  model: ScriptedModel;
}

export async function investigate(turns: Content[], recorder: Recorder = new Recorder(), model: Model | null = null): Promise<Investigation> {
  const scripted = new ScriptedModel(turns);
  let state = newAgentState();
  const deps = {
    records: RECORDS,
    model: model ?? scripted,
    emit: recorder.emit,
    inputs: { audio_b64: "QQ==", audio_mime: "audio/wav", image_b64: "QQ==", image_mime: "image/png" },
    replay: null,
  };
  let outcome = await advance(state, deps, null);
  while (typeof outcome === "object") {
    recorder.questions.push([outcome.ask.hi, outcome.ask.en]);
    state = JSON.parse(JSON.stringify(state));
    outcome = await advance(state, deps, recorder.answer);
  }
  return { outcome, state, recorder, model: scripted };
}

export function lastResponse(model: ScriptedModel, index: number): { [key: string]: Json } {
  const last = model.histories[index].at(-1);
  const parts = last && Array.isArray(last.parts) ? last.parts : [];
  const first = parts[0];
  if (typeof first !== "object" || first === null || Array.isArray(first) || typeof first.functionResponse !== "object" || first.functionResponse === null || Array.isArray(first.functionResponse)) {
    throw new Error("No function response");
  }
  return first.functionResponse;
}
