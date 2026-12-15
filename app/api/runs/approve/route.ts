import { flag, guard, json, readBody, route, text } from "../../../../lib/engine/api";
import { approve, snapshot } from "../../../../lib/engine/runs";
import { conflicts, open, seal } from "../../../../lib/engine/serve";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  guard(request, { session: true });
  const body = await readBody(request, ["token", "reviewer", "ok"]);
  const state = open(body.token);
  const reviewer = text(body, "reviewer", 80);
  const ok = flag(body, "ok");
  conflicts(() => approve(state, reviewer, ok));
  return json({ run: snapshot(state), token: seal(state) });
});
