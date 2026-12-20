import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CaseId } from "./types";
import type { Content } from "./gemini";
import { isObj, toJson } from "./json";
import policeCase from "../../data/cases/police-call/case.json" with { type: "json" };
import mixerCase from "../../data/cases/missing-mixer/case.json" with { type: "json" };
import wrongCase from "../../data/cases/wrong-transfer/case.json" with { type: "json" };
import policeReplay from "../../data/cases/police-call/replay.json" with { type: "json" };
import mixerReplay from "../../data/cases/missing-mixer/replay.json" with { type: "json" };
import wrongReplay from "../../data/cases/wrong-transfer/replay.json" with { type: "json" };

export interface Recording {
  turns: Content[];
  answers: string[];
}

export interface CaseFile {
  id: string;
  title: string;
  customer_answers: Record<string, string>;
  expected: { category: string; payment_id: string };
}

export const CASE_IDS: readonly CaseId[] = ["missing-mixer", "police-call", "wrong-transfer"];

const CASE_FILES: Record<CaseId, CaseFile> = {
  "missing-mixer": mixerCase,
  "police-call": policeCase,
  "wrong-transfer": wrongCase,
};
function load(file: { turns: unknown; answers: string[] }): Recording {
  const turns = toJson(file.turns);
  return { turns: Array.isArray(turns) ? turns.filter(isObj) : [], answers: file.answers };
}

const RECORDINGS: Record<CaseId, Recording> = {
  "missing-mixer": load(mixerReplay),
  "police-call": load(policeReplay),
  "wrong-transfer": load(wrongReplay),
};

export function isCaseId(value: unknown): value is CaseId {
  return typeof value === "string" && CASE_IDS.some((id) => id === value);
}

export function caseFile(id: CaseId): CaseFile {
  return CASE_FILES[id];
}

export function recording(id: CaseId): Recording {
  return RECORDINGS[id];
}

export function listCases(): { id: CaseId; title: string }[] {
  return CASE_IDS.map((id) => ({ id, title: CASE_FILES[id].title }));
}

export interface Inputs {
  audio_b64: string;
  audio_mime: string;
  image_b64: string;
  image_mime: string;
}

export function caseInputs(id: CaseId): Inputs {
  const folder = join(process.cwd(), "public", "cases", id);
  return {
    audio_b64: readFileSync(join(folder, "voice.wav")).toString("base64"),
    audio_mime: "audio/wav",
    image_b64: readFileSync(join(folder, "screenshot.png")).toString("base64"),
    image_mime: "image/png",
  };
}

function fold(text: string): string {
  return text.normalize("NFD").toLowerCase();
}

export const DEFAULT_ANSWER = "Mujhe itna hi yaad hai.";

export function pickAnswer(answers: Record<string, string>, questionHi: string, questionEn: string): string {
  const question = fold(`${questionHi} ${questionEn}`);
  for (const [topics, answer] of Object.entries(answers)) {
    if (topics.split("|").some((word) => word !== "" && question.includes(fold(word)))) return answer;
  }
  return DEFAULT_ANSWER;
}
