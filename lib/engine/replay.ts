import { ModelError, sleep } from "./gemini";
import type { Content, Model } from "./gemini";
import type { Json } from "./types";
import type { Recording } from "./cases";

export interface ReplayCursor {
  turn: number;
  answer: number;
}

export function replayDelay(): number {
  const value = process.env.REPLAY_DELAY;
  return value === undefined || value === "" || Number.isNaN(Number(value)) ? 1.2 : Number(value);
}

export class ReplayModel implements Model {
  private recording: Recording;
  private cursor: ReplayCursor;
  private delay: number;
  private signal: AbortSignal | undefined;

  constructor(recording: Recording, cursor: ReplayCursor, delay: number = replayDelay(), signal?: AbortSignal) {
    this.recording = recording;
    this.cursor = cursor;
    this.delay = delay;
    this.signal = signal;
  }

  async generate(_history: Content[], _system: string, _tools: Json): Promise<Content> {
    await sleep(this.delay, this.signal);
    const content = this.recording.turns[this.cursor.turn];
    if (content === undefined) throw new ModelError("The recording ended before the case finished");
    this.cursor.turn += 1;
    return content;
  }

  suggestedAnswer(): string {
    return this.recording.answers[this.cursor.answer] ?? "";
  }

  takeAnswer(): string {
    const answer = this.suggestedAnswer();
    this.cursor.answer += 1;
    return answer;
  }
}
