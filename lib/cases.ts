import type { CaseId } from "./engine/types";

export type Choice = CaseId | "own";

export interface SampleLabel {
  hi: string;
  en: string;
}

export const SAMPLES: Record<CaseId, SampleLabel> = {
  "police-call": { hi: "फ़ोन पर गिरफ़्तारी की धमकी", en: "A call threatened arrest" },
  "missing-mixer": { hi: "दुकान से सामान नहीं आया", en: "The shop never delivered" },
  "wrong-transfer": { hi: "ग़लत ट्रांसफ़र, पैसे वापस माँगे", en: "Asked to return a \"mistaken\" transfer" },
};

export const OWN: SampleLabel = { hi: "अपनी आवाज़ में बताइए", en: "Tell it in your own voice" };

export const ORDER: CaseId[] = ["police-call", "missing-mixer", "wrong-transfer"];
