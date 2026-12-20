import { NextResponse } from "next/server";
import { account, loginConfig, loginCookie, stateCookie } from "@/server/access";
export function GET(req: Request) {
  const config = loginConfig();
  const enabled = !!config && config.origin === "https://" + req.headers.get("host");
  return NextResponse.json(
    { enabled, expires: enabled ? (account(req)?.expires ?? 0) : 0 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export function POST(req: Request) {
  const config = loginConfig();
  if (
    !config ||
    req.headers.get("origin") !== config.origin ||
    "https://" + req.headers.get("host") !== config.origin ||
    req.headers.get("x-jbu-action") !== "logout"
  )
    return new Response(null, { status: 403 });
  const res = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  for (const name of [loginCookie, stateCookie, "__Host-jbu-ai"])
    res.cookies.set(name, "", {
      httpOnly: true,
      path: "/",
      secure: true,
      sameSite: "lax",
      maxAge: 0,
    });
  return res;
}
