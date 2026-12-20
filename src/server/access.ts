import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { accessIssues, hosted, serviceInfo } from "./deployment";

export type Actor =
  { local: true; secure: boolean } | { local: false; secure: true; subject: string };
const loopback = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;
function matches(supplied: string | null, expected: string) {
  if (!supplied || !expected) return false;
  const a = Buffer.from(supplied),
    b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
function sign(...parts: string[]) {
  return createHmac("sha256", process.env.JBU_SESSION_SECRET!)
    .update(JSON.stringify(parts))
    .digest("base64url");
}

// A public deployment accepts a stable authenticated subject *only* from its
// own trusted reverse proxy. It must replace both incoming X-JBU-* headers.
// Browser cookies / X-Forwarded-For alone are not a paid API identity.
export function actorFor(
  request: Request,
  requireOrigin = request.method === "POST",
): Actor | null {
  const url = new URL(request.url);
  const host = (request.headers.get("host") ?? url.host).toLowerCase();
  const local = !hosted();
  const expected = local ? url.protocol + "//" + host : serviceInfo().origin;
  const source = request.headers.get("origin"),
    site = request.headers.get("sec-fetch-site");
  if (
    !expected ||
    ((source !== null || requireOrigin) && source !== expected) ||
    (site && site !== "same-origin" && site !== "none")
  )
    return null;
  if (local) {
    if (!loopback.test(host) || !loopback.test(url.host)) return null;
    return { local: true, secure: url.protocol === "https:" };
  }
  if (
    expected !== "https://" + host ||
    accessIssues().length ||
    !matches(request.headers.get("x-jbu-proxy-secret"), process.env.JBU_PROXY_SECRET!)
  )
    return null;
  const raw = request.headers.get("x-jbu-subject");
  if (!raw || !/^[A-Za-z0-9:_-]{1,128}$/.test(raw)) return null;
  return { local: false, secure: true, subject: sign("account", expected, raw) };
}
export function publicSession(subject: string, cookie: string | undefined, now: number) {
  const parts = cookie?.split(".");
  if (
    parts?.length === 3 &&
    /^\d{13}$/.test(parts[0]) &&
    /^[A-Za-z0-9_-]{32}$/.test(parts[1]) &&
    Number(parts[0]) > now &&
    Number(parts[0]) <= now + 3660000 &&
    matches(parts[2], sign("session", subject, parts[0], parts[1]))
  ) {
    return { existing: true, id: cookie!, token: sign("csrf", subject, cookie!) };
  }
  const expires = String(now + 3600000),
    nonce = randomBytes(24).toString("base64url");
  const id = [expires, nonce, sign("session", subject, expires, nonce)].join(".");
  return { existing: false, id, token: sign("csrf", subject, id) };
}
export function validCsrf(request: Request, expected: string) {
  return matches(request.headers.get("x-jbu-csrf"), expected);
}
