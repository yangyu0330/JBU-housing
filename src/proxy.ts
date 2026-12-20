import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

// Only HTML routes get a nonce. Never put the nonce on a reusable static
// document. Next reads the request CSP to mark its bootstrap scripts.
export function proxy(request: NextRequest) {
  const nonce = randomBytes(18).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "worker-src 'self' blob:",
    "frame-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval' https://dapi.kakao.com https://*.daumcdn.net${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://*.daumcdn.net",
    "img-src 'self' data: blob: https://*.daumcdn.net https://*.kakaocdn.net https://*.kakao.com https://*.daum.net",
    "font-src 'self' data:",
    "media-src 'self' blob:",
    `connect-src 'self' blob: https://*.kakao.com https://*.daumcdn.net https://*.kakaocdn.net${dev ? " ws: wss:" : ""}`,
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = { matcher: ["/", "/privacy", "/rooms"] };
