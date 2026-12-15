import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { siteReady } from "./lib/engine/env";
import { signedIn } from "./lib/engine/session";

const HEADERS = { "Cache-Control": "no-store" };

export function proxy(request: NextRequest): NextResponse {
  const path = request.nextUrl.pathname;
  const api = path.startsWith("/api/");
  if (!siteReady()) {
    if (api) return NextResponse.json({ error: "This site is not set up yet.", code: "failed" }, { status: 503, headers: HEADERS });
    return new NextResponse("This site is not set up yet.", { status: 503, headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (path === "/login" || path === "/api/login" || signedIn(request.headers.get("cookie"))) return NextResponse.next();
  if (api) return NextResponse.json({ error: "Please sign in first.", code: "signed_out" }, { status: 401, headers: HEADERS });
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  return NextResponse.redirect(login, { headers: HEADERS });
}

export const config = { matcher: ["/((?!_next/static|icon\\.svg).*)"] };
