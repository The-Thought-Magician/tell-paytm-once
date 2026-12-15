import { Failure, guard, hasUploads, readBody, route, text, uploads } from "../../../../lib/engine/api";
import { geminiKey } from "../../../../lib/engine/env";
import { takeSlot } from "../../../../lib/engine/limits";
import { inputsFor, sameFiles } from "../../../../lib/engine/runs";
import type { Inputs } from "../../../../lib/engine/cases";
import { open, runStream } from "../../../../lib/engine/serve";

export const runtime = "nodejs";
export const maxDuration = 300;

export const POST = route(async (request) => {
  guard(request, { session: true });
  const body = await readBody(request, ["token", "text", "audio_b64", "audio_mime", "image_b64", "image_mime"]);
  const state = open(body.token);
  if (state.status !== "waiting_customer") throw new Failure(409, "conflict", "The run is not waiting for an answer");
  const answer = text(body, "text", 500);
  let inputs: Inputs | null = null;
  if (state.mode === "live") {
    if (geminiKey() === null) throw new Failure(400, "live_off", "Live mode needs GEMINI_API_KEY on the server");
    if (state.source?.kind === "upload") {
      if (!hasUploads(body)) throw new Failure(400, "bad_request", "Send the same audio and image again with the answer");
      inputs = uploads(body);
    } else {
      inputs = inputsFor(state);
    }
  }
  if ((state.mode === "replay" || state.source?.kind === "case") && hasUploads(body)) {
    throw new Failure(400, "bad_request", "This run does not take files");
  }
  if (!sameFiles(state.source, inputs)) throw new Failure(409, "conflict", "The files differ from the first step. Start again.");
  const slot = state.mode === "live" ? takeSlot(false) : null;
  if (slot && !slot.ok) throw new Failure(429, "live_limit", slot.message);
  state.question = null;
  return runStream(request, state, inputs, answer, slot);
});
