import { randomBytes } from "node:crypto";
import { account } from "@/server/access";

export function GET(req: Request) {
  const status = new URL(req.url).searchParams.get("status");
  const ok = status === "ok" && !!account(req);
  const message = ok
    ? "집부대에 로그인했어요"
    : status === "cancel"
      ? "로그인을 취소했어요"
      : "로그인을 완료하지 못했어요";
  const nonce = randomBytes(16).toString("base64");
  return new Response(
    `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>집부대 로그인</title>
 <style nonce="${nonce}">body{font-family:system-ui;color:#173449;background:#f5faf9;margin:18vh auto;padding:20px;text-align:center}h1{font-size:22px}a{color:#06685f;display:inline-block;padding:16px}</style>
 <h1>${message}</h1><p>${ok ? "이 창을 닫고 원래 화면으로 돌아가세요." : "이 창을 닫고 집부대에서 다시 시도해 주세요."}</p><a href="/">집부대 홈으로</a>
 ${ok ? `<script nonce="${nonce}">try{new BroadcastChannel("jbu-auth").postMessage("refresh")}catch{}window.close()</script>` : ""}</html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy": `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'`,
      },
    },
  );
}
