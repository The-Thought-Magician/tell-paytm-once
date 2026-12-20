import type { CaseId } from "./engine/types";

export type Choice = CaseId | "own";

export interface SampleLabel {
  hi: string;
  en: string;
}

export const SAMPLES: Record<CaseId, SampleLabel> = {
  "police-call": { hi: "Phone par arrest ki dhamki", en: "A call threatened arrest" },
  "missing-mixer": { hi: "Shop se saaman nahi aaya", en: "The shop never delivered" },
  "wrong-transfer": { hi: "Galat transfer, paise wapas maange", en: "Asked to return a \"mistaken\" transfer" },
};

export const OWN: SampleLabel = { hi: "Apni awaaz mein bataiye", en: "Tell it in your own voice" };

export const ORDER: CaseId[] = ["police-call", "missing-mixer", "wrong-transfer"];
