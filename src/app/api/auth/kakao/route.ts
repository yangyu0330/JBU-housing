import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { loginConfig, stateCookie } from "@/server/access";

export function GET(request: Request) {
  const config = loginConfig();
  const site = request.headers.get("sec-fetch-site");
  if (
    !config ||
    "https://" + request.headers.get("host") !== config.origin ||
    (site && site !== "same-origin" && site !== "none")
  )
    return new Response(null, { status: 403 });
  const state = randomBytes(32).toString("base64url");
  const url = new URL("https://kauth.kakao.com/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: config.key,
    redirect_uri: config.callback,
    response_type: "code",
    state,
  }).toString();
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set(stateCookie, state, {
    secure: true,
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    maxAge: 600,
  });
  return response;
}
