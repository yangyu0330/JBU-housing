import { NextResponse } from "next/server";
import {
  cookieValue,
  loginConfig,
  stateCookie,
  issueAccount,
  loginCookie,
  loginSeconds,
} from "@/server/access";

export async function GET(request: Request) {
  const config = loginConfig();
  if (!config || "https://" + request.headers.get("host") !== config.origin)
    return new Response(null, { status: 403 });
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const state = cookieValue(request, stateCookie);
  const finish = (status: "ok" | "cancel" | "error", session?: string) => {
    const res = NextResponse.redirect(config.origin + "/api/auth/result?status=" + status, 303);
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    const opts = { secure: true, httpOnly: true, path: "/", sameSite: "lax" as const };
    res.cookies.set(stateCookie, "", { ...opts, maxAge: 0 });
    if (session) res.cookies.set(loginCookie, session, { ...opts, maxAge: loginSeconds });
    return res;
  };
  if (
    !state ||
    !/^[\w-]{43}$/.test(state) ||
    params.getAll("state").length !== 1 ||
    params.get("state") !== state
  )
    return finish("error");
  if (params.has("error"))
    return finish(params.get("error") === "access_denied" ? "cancel" : "error");
  if (!code || code.length > 2048 || params.getAll("code").length !== 1) return finish("error");
  try {
    const options = {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    } as const;
    const token = await fetch("https://kauth.kakao.com/oauth/token", {
      ...options,
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: config.key,
        client_secret: config.secret,
        redirect_uri: config.callback,
        code,
      }),
    });
    if (!token.ok) return finish("error");
    const { access_token: access } = await token.json();
    if (typeof access !== "string" || !access) return finish("error");
    const info = await fetch("https://kapi.kakao.com/v1/user/access_token_info", {
      ...options,
      headers: { Authorization: "Bearer " + access },
    });
    if (!info.ok) return finish("error");
    const { app_id, id, expires_in } = await info.json();
    if (String(app_id) !== config.app || !Number.isSafeInteger(id) || id <= 0 || !(expires_in > 0))
      return finish("error");
    return finish("ok", issueAccount(String(id)));
  } catch {
    return finish("error");
  }
}
