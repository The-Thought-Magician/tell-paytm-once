import { guard, json, route } from "../../../lib/engine/api";
import { listCases } from "../../../lib/engine/cases";
import { geminiKey } from "../../../lib/engine/env";
import { DAY_LIMIT } from "../../../lib/engine/limits";
import { liveUsed } from "../../../lib/engine/serve";
import { NOW_ISO } from "../../../lib/engine/time";
import type { Config } from "../../../lib/engine/types";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  guard(request, { session: true });
  const live = geminiKey() !== null;
  const config: Config = { now: NOW_ISO, live, live_left: live ? Math.max(0, DAY_LIMIT - liveUsed(request)) : 0, cases: listCases() };
  return json(config);
});
