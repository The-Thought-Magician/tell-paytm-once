import { guard, json, readBody, route } from "../../../../lib/engine/api";
import { testChecks } from "../../../../lib/engine/runs";
import { conflicts, open } from "../../../../lib/engine/serve";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  guard(request, { session: true });
  const body = await readBody(request, ["token"]);
  const state = open(body.token);
  return json({ tests: conflicts(() => testChecks(state)) });
});
