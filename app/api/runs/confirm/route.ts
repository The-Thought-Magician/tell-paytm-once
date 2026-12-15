import { flag, guard, json, readBody, route, text } from "../../../../lib/engine/api";
import { confirm, snapshot } from "../../../../lib/engine/runs";
import { conflicts, open, seal } from "../../../../lib/engine/serve";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  guard(request, { session: true });
  const body = await readBody(request, ["token", "ok", "note"]);
  const state = open(body.token);
  const ok = flag(body, "ok");
  const note = text(body, "note", 500, false);
  conflicts(() => confirm(state, ok, note));
  return json({ run: snapshot(state), token: seal(state) });
});
