import { Failure, guard, hasUploads, readBody, route, uploads } from "../../../lib/engine/api";
import { caseInputs, isCaseId } from "../../../lib/engine/cases";
import type { Inputs } from "../../../lib/engine/cases";
import { geminiKey } from "../../../lib/engine/env";
import { DAY_LIMIT, LIVE_DAY_USED, takeSlot } from "../../../lib/engine/limits";
import { createRun } from "../../../lib/engine/runs";
import { liveCookie, liveUsed, runStream } from "../../../lib/engine/serve";
import type { CaseId } from "../../../lib/engine/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const unknownCase = (): Failure => new Failure(400, "bad_request", "Unknown case");

function onlyCase(body: { [key: string]: unknown }): CaseId {
  if (Object.keys(body).some((k) => k !== "mode" && k !== "case")) throw new Failure(400, "bad_request", "The body has fields this call does not take");
  if (!isCaseId(body.case)) throw unknownCase();
  return body.case;
}

export const POST = route(async (request) => {
  guard(request, { session: true });
  const body = await readBody(request, ["mode", "case", "audio_b64", "audio_mime", "image_b64", "image_mime"]);
  if (body.mode === "replay") {
    return runStream(request, createRun("replay", onlyCase(body), null), null, null, null);
  }
  if (body.mode !== "live") throw new Failure(400, "bad_request", "mode must be replay or live");
  if (geminiKey() === null) throw new Failure(400, "live_off", "Live mode needs GEMINI_API_KEY on the server");
  let inputs: Inputs;
  let caseId: CaseId | null = null;
  if (hasUploads(body)) {
    if ("case" in body) throw new Failure(400, "bad_request", "Send a case or your own files, not both");
    inputs = uploads(body);
  } else {
    caseId = onlyCase(body);
    inputs = caseInputs(caseId);
  }
  const used = liveUsed(request);
  if (used >= DAY_LIMIT) throw new Failure(429, "live_limit", LIVE_DAY_USED);
  const slot = takeSlot(true);
  if (!slot.ok) throw new Failure(429, "live_limit", slot.message);
  return runStream(request, createRun("live", caseId, inputs), inputs, null, slot, { "Set-Cookie": liveCookie(used + 1) });
});
