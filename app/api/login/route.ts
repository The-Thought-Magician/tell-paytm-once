import { Failure, guard, json, readBody, route } from "../../../lib/engine/api";
import { sleep } from "../../../lib/engine/gemini";
import { loginAllowed, loginFailed } from "../../../lib/engine/limits";
import { passwordMatches, sessionCookie } from "../../../lib/engine/session";

export const runtime = "nodejs";

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export const POST = route(async (request) => {
  guard(request, { session: false });
  const body = await readBody(request, ["password"]);
  const password = body.password;
  if (typeof password !== "string" || password.length < 1 || password.length > 200) {
    throw new Failure(400, "bad_request", "password must be text of 1 to 200 characters");
  }
  const ip = clientIp(request);
  if (!loginAllowed(ip)) throw new Failure(429, "bad_request", "Too many tries. Wait a few minutes and try again.");
  if (!passwordMatches(password)) {
    loginFailed(ip);
    await sleep(0.4);
    throw new Failure(401, "signed_out", "That password is not right.");
  }
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie() });
});
