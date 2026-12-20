import robotsParser from "robots-parser";
import { setTimeout as delay } from "node:timers/promises";
const agent = "JBUHousing/1.0";

export class PublicResponseError extends Error {
  readonly retryAt: number;
  constructor(
    readonly status: number,
    retryAfter?: string | null,
    received = Date.now(),
  ) {
    super("public response");
    // RFC 9110 section 10.2.3. The delay is relative to receipt, not crawl start.
    const value = retryAfter?.trim() ?? "";
    const when = /^\d+$/.test(value)
      ? received + Number(value) * 1000
      : /^[a-z]{3,9}[, ]/i.test(value)
        ? Date.parse(value)
        : NaN;
    this.retryAt =
      (status === 429 || status === 503) && Number.isSafeInteger(when) && when > received
        ? when
        : 0;
  }
}

export async function readPublic(
  url: string,
  signal: AbortSignal,
  form?: URLSearchParams,
  limit = 1_500_000,
  encoding = "utf-8",
) {
  const response = await fetch(url, {
    method: form ? "POST" : "GET",
    body: form,
    headers: { "User-Agent": agent },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
  });
  if (response.status === 404 && new URL(url).pathname === "/robots.txt") return null;
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new PublicResponseError(response.status, response.headers.get("retry-after"));
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder(encoding, { fatal: true });
  let text = "",
    bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.length;
    if (bytes > limit) {
      await reader.cancel();
      throw new Error("public response size");
    }
    text += decoder.decode(value, { stream: true });
  }
}

// Only provider-specific modules build URLs. No URL from a visitor is ever fetched.
export async function publicReader(
  origin: string,
  signal: AbortSignal,
  read = readPublic,
  minGapMs = 0,
) {
  const address = origin + "/robots.txt";
  const raw = await read(address, signal, undefined, 150_000);
  if (raw !== null && !/^\s*user-agent\s*:/im.test(raw)) throw new Error("robots format");
  const robots = robotsParser(address, raw ?? "");
  const wait = Math.max(minGapMs, Math.ceil((robots.getCrawlDelay(agent) ?? 0) * 1000));
  if (wait > 55000) throw new Error("robots delay");
  let last = Date.now();
  return async (url: string, form?: URLSearchParams, limit?: number, encoding?: string) => {
    const parsed = new URL(url);
    if (
      parsed.origin !== origin ||
      parsed.username ||
      parsed.password ||
      robots.isAllowed(url, agent) === false
    )
      throw new Error("robots");
    const remaining = last + wait - Date.now();
    if (remaining > 0) await delay(remaining, undefined, { signal });
    signal.throwIfAborted();
    last = Date.now();
    const body = await read(url, signal, form, limit, encoding);
    if (body === null) throw new Error("no response");
    return body;
  };
}
