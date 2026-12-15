import { guard, json, readBody, route } from "../../../lib/engine/api";
import { clearedSessionCookie } from "../../../lib/engine/session";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  guard(request, { session: true });
  await readBody(request, []);
  return json({ ok: true }, 200, { "Set-Cookie": clearedSessionCookie() });
});
