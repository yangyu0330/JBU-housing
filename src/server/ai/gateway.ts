import { randomBytes } from "node:crypto";
import type { ZodType } from "zod";
import { disabledAi, type AiErrorCode, type DraftRequest, type VisitRequest } from "@/lib/ai";
import { reply } from "../route-api";

const status = {
  INVALID_INPUT: 400,
  SESSION_REQUIRED: 401,
  FORBIDDEN: 403,
  DUPLICATE_REQUEST: 409,
  TOO_LARGE: 413,
  UNSUPPORTED_MEDIA: 415,
  REFUSED: 422,
  NO_EVIDENCE: 422,
  NEEDS_REVIEW: 422,
  MEDIA_UNSUPPORTED: 422,
  RATE_LIMITED: 429,
  BUDGET_REACHED: 429,
  UPSTREAM_INVALID: 502,
  INCOMPLETE: 502,
  NOT_CONFIGURED: 503,
  UNAVAILABLE: 503,
  UPSTREAM_TIMEOUT: 504,
} satisfies Record<AiErrorCode, number>;
export class AiFailure extends Error {
  constructor(readonly code: AiErrorCode) {
    super(code);
  }
}
function failure(code: AiErrorCode) {
  return reply(
    {
      error: {
        code,
        retryable: ["RATE_LIMITED", "UNAVAILABLE", "UPSTREAM_TIMEOUT", "INCOMPLETE"].includes(code),
      },
    },
    status[code],
  );
}
const minute = 60_000,
  hour = 60 * minute;
type Session = {
  expires: number;
  token: string;
  ids: Set<string>;
  costs: number[];
  visits: number[];
  rechecks: number;
};
type Limits = {
  sessions: Map<string, Session>;
  calls: number[];
  visits: number[];
  rechecks: number[];
};
// A bounded, single-process demo. No prompts, images, IPs or SDP are stored here.
const shared = globalThis as typeof globalThis & { __jbuAiLimits?: Limits };
function limits(): Limits {
  return (shared.__jbuAiLimits ??= { sessions: new Map(), calls: [], visits: [], rechecks: [] });
}
const random = () => randomBytes(24).toString("base64url");
function context(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host);
  const expected = local ? url.protocol + "//" + host : process.env.JBU_AI_ORIGIN?.trim();
  if (!expected || (!local && (!expected.startsWith("https://") || expected !== "https://" + host)))
    return null;
  const source = request.headers.get("origin"),
    site = request.headers.get("sec-fetch-site");
  if ((source || request.method === "POST") && source !== expected) return null;
  if (site && site !== "same-origin" && site !== "none") return null;
  const secure = expected.startsWith("https:");
  const name = secure ? "__Host-jbu-ai" : "jbu-local-ai";
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(name + "="))
    ?.slice(name.length + 1);
  const pool = limits();
  const now = Date.now();
  for (const [k, s] of pool.sessions) if (s.expires <= now) pool.sessions.delete(k);
  const session = cookie ? pool.sessions.get(cookie) : undefined;
  const key = process.env.OPENAI_API_KEY?.trim();
  const live = local ? process.env.JBU_AI_LIVE !== "off" : process.env.JBU_AI_LIVE === "on";
  return { key, live, now, name, secure, cookie, session, pool };
}
export function capabilities(request: Request) {
  const c = context(request);
  if (!c?.key) return reply(disabledAi);
  if (!c.session && c.pool.sessions.size >= 512) return failure("UNAVAILABLE");
  const id = c.session ? c.cookie! : random();
  const s = c.session ?? {
    expires: c.now + hour,
    token: random(),
    ids: new Set<string>(),
    costs: [],
    visits: [],
    rechecks: 0,
  };
  c.pool.sessions.set(id, s);
  const res = reply({
    text: true,
    image: true,
    liveVoice: c.live,
    liveCamera: c.live,
    maxVisitSeconds: c.live ? 180 : 0,
  });
  if (!c.session)
    res.headers.set(
      "Set-Cookie",
      c.name +
        "=" +
        id +
        "; Path=/; Max-Age=3600; HttpOnly; SameSite=Strict" +
        (c.secure ? "; Secure" : ""),
    );
  res.headers.set("X-JBU-CSRF", s.token);
  return res;
}

function reserve(s: Session, pool: Limits, now: number, req: DraftRequest | VisitRequest) {
  const { requestId: id } = req;
  const live = "offerSdp" in req;
  const check =
    !live &&
    req.task === "week" &&
    req.source.kind === "image" &&
    req.source.check === "independent";
  if (s.ids.has(id)) throw new AiFailure("DUPLICATE_REQUEST");
  pool.calls = pool.calls.filter((t) => now - t < hour);
  pool.rechecks = pool.rechecks.filter((t) => now - t < hour);
  pool.visits = pool.visits.filter((t) => now - t < hour);
  s.costs = s.costs.filter((t) => now - t < minute);
  if (
    s.costs.length >= 12 ||
    s.ids.size >= 80 ||
    (check && s.rechecks >= 4) ||
    (live && s.visits.filter((t) => now - t < 10 * minute).length >= 3)
  )
    throw new AiFailure("RATE_LIMITED");
  if (
    pool.calls.length >= 240 ||
    (check && pool.rechecks.length >= 24) ||
    (live && pool.visits.length >= 12)
  )
    throw new AiFailure("BUDGET_REACHED");
  s.ids.add(id);
  s.costs.push(now);
  pool.calls.push(now);
  if (check) {
    s.rechecks++;
    pool.rechecks.push(now);
  }
  if (live) {
    s.visits.push(now);
    pool.visits.push(now);
  }
}

async function readBody(req: Request, max: number) {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    throw new AiFailure("UNSUPPORTED_MEDIA");
  if (Number(req.headers.get("content-length")) > max) throw new AiFailure("TOO_LARGE");
  const reader = req.body?.getReader();
  if (!reader) throw new AiFailure("INVALID_INPUT");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        void reader.cancel().catch(() => {});
        throw new AiFailure("TOO_LARGE");
      }
      chunks.push(value);
    }
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    ) as unknown;
  } catch (e) {
    throw e instanceof AiFailure ? e : new AiFailure("INVALID_INPUT");
  } finally {
    reader.releaseLock();
  }
}
export type ProviderContext = { key: string; signal: AbortSignal };
export async function handle<T extends DraftRequest | VisitRequest>(
  request: Request,
  schema: ZodType<T>,
  run: (data: T, context: ProviderContext) => Promise<unknown>,
  live = false,
) {
  const c = context(request);
  if (!c) return failure("FORBIDDEN");
  if (!c.key || (live && !c.live)) return failure("NOT_CONFIGURED");
  if (!c.session) return failure("SESSION_REQUIRED");
  if (c.session.token !== request.headers.get("x-jbu-csrf")) return failure("FORBIDDEN");
  const timer = AbortSignal.timeout(live ? 20000 : 32000);
  const signal = AbortSignal.any([request.signal, timer]);
  try {
    const input = schema.safeParse(await readBody(request, live ? 90_000 : 1_405_000));
    if (!input.success) throw new AiFailure("INVALID_INPUT");
    signal.throwIfAborted();
    reserve(c.session, c.pool, Date.now(), input.data);
    return reply(await run(input.data, { key: c.key, signal }), live ? 201 : 200);
  } catch (e) {
    if (signal.aborted) return failure("UPSTREAM_TIMEOUT");
    return failure(e instanceof AiFailure ? e.code : "UNAVAILABLE");
  }
}
export async function openai(
  path: "responses" | "live/sessions",
  body: unknown,
  { key, signal }: ProviderContext,
) {
  const res = await fetch("https://api.openai.com/v1/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify(body),
    signal,
    cache: "no-store",
    redirect: "error",
  });
  if (res.status === 429) throw new AiFailure("RATE_LIMITED");
  if (res.status === 401 || res.status === 403 || res.status >= 500)
    throw new AiFailure("UNAVAILABLE");
  if (!res.ok) throw new AiFailure("UPSTREAM_INVALID");
  return res.json().catch(() => {
    throw new AiFailure("UPSTREAM_INVALID");
  }) as Promise<unknown>;
}
