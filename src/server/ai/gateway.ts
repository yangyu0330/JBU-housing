import { actorFor, publicSession, validCsrf } from "../access";
import { providerAllowed, aiBudget, type Usage } from "../deployment";
import type { VisitOwner } from "./live-control";
import { requestDigest, reserveShared } from "../usage";
import { randomBytes } from "node:crypto";
import type { ZodType } from "zod";
import { disabledAi, type AiErrorCode, type DraftRequest, type VisitRequest } from "@/lib/ai";
import { BodyFailure, discard, jsonMedia, readJson } from "../limited-json";
import { reply } from "../route-api";

const status = {
  INVALID_INPUT: 400,
  REQUEST_TIMEOUT: 408,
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
        retryable: [
          "REQUEST_TIMEOUT",
          "RATE_LIMITED",
          "UNAVAILABLE",
          "UPSTREAM_TIMEOUT",
          "INCOMPLETE",
        ].includes(code),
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
  const actor = actorFor(request);
  if (!actor) return null;
  const name = actor.secure ? "__Host-jbu-ai" : "jbu-local-ai";
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(name + "="))
    ?.slice(name.length + 1);
  const now = Date.now();
  const key =
    actor.local || (providerAllowed("ai") && aiBudget().budget)
      ? process.env.OPENAI_API_KEY?.trim()
      : undefined;
  const shared = { name, key, secure: actor.secure };
  if (!actor.local) {
    const session = publicSession(actor.subject, cookie, now);
    return {
      ...shared,
      ...session,
      subject: actor.subject,
      live: process.env.JBU_AI_LIVE === "on",
    };
  }
  const pool = limits();
  for (const [k, s] of pool.sessions) if (s.expires <= now) pool.sessions.delete(k);
  const session = cookie ? pool.sessions.get(cookie) : undefined;
  const id = session ? cookie! : random();
  return {
    ...shared,
    pool,
    session,
    id,
    now,
    existing: !!session,
    token: session?.token ?? random(),
    live: process.env.JBU_AI_LIVE !== "off",
  };
}
export function capabilities(request: Request) {
  const c = context(request);
  if (!c?.key) return reply(disabledAi);
  if ("pool" in c && !c.existing) {
    if (c.pool.sessions.size >= 512) return failure("UNAVAILABLE");
    c.pool.sessions.set(c.id, {
      expires: c.now + hour,
      token: c.token,
      ids: new Set<string>(),
      costs: [],
      visits: [],
      rechecks: 0,
    });
  }
  const res = reply({
    text: true,
    image: true,
    liveVoice: c.live,
    liveCamera: c.live,
    maxVisitSeconds: c.live ? 180 : 0,
  });
  if (!c.existing)
    res.headers.set(
      "Set-Cookie",
      c.name +
        "=" +
        c.id +
        "; Path=/; Max-Age=3600; HttpOnly; SameSite=Strict" +
        (c.secure ? "; Secure" : ""),
    );
  res.headers.set("X-JBU-CSRF", c.token);
  return res;
}
function usage(req: DraftRequest | VisitRequest): Usage {
  if ("offerSdp" in req) return "live";
  if (req.task !== "week") return "draft";
  return req.source.kind === "image" && req.source.check === "independent" ? "recheck" : "week";
}

function reserve(s: Session, pool: Limits, now: number, req: DraftRequest | VisitRequest) {
  const { requestId: id } = req;
  const kind = usage(req);
  const live = kind === "live",
    check = kind === "recheck";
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

function visitOwner(c: NonNullable<ReturnType<typeof context>>): VisitOwner {
  return "subject" in c
    ? { shared: true, subject: c.subject }
    : { shared: false, subject: requestDigest(c.id) };
}
// Closing a visit is never billed. It stays available when new calls are
// paused or the spending cap was reached. Only stop the caller's own request.
export async function stopRequest(
  request: Request,
  schema: ZodType<{ requestId: string }>,
  stop: (owner: VisitOwner, requestId: string) => Promise<void>,
) {
  const c = context(request);
  if (!c) return failure("FORBIDDEN");
  if (!c.existing) return failure("SESSION_REQUIRED");
  if (!validCsrf(request, c.token)) return failure("FORBIDDEN");
  if (!jsonMedia(request)) return failure("UNSUPPORTED_MEDIA");
  try {
    const data = schema.safeParse(await readJson(request, 512, request.signal, 2500));
    if (!data.success) return failure("INVALID_INPUT");
    await stop(visitOwner(c), data.data.requestId);
    return reply({ requested: true }, 202);
  } catch (e) {
    return failure(e instanceof BodyFailure ? e.code : "UNAVAILABLE");
  }
}
export type ProviderContext = { key: string; signal: AbortSignal; owner?: VisitOwner };
export async function handle<T extends DraftRequest | VisitRequest>(
  request: Request,
  schema: ZodType<T>,
  run: (data: T, context: ProviderContext) => Promise<unknown>,
  live = false,
) {
  const c = context(request);
  if (!c) return failure("FORBIDDEN");
  if (!c.key || (live && !c.live)) return failure("NOT_CONFIGURED");
  if (!c.existing) return failure("SESSION_REQUIRED");
  if (!validCsrf(request, c.token)) return failure("FORBIDDEN");
  const timer = AbortSignal.timeout(live ? 20000 : 32000);
  const signal = AbortSignal.any([request.signal, timer]);
  try {
    if (!jsonMedia(request)) throw new AiFailure("UNSUPPORTED_MEDIA");
    const input = schema.safeParse(
      await readJson(request, live ? 90_000 : 1_405_000, signal, 10000),
    );
    if (!input.success) throw new AiFailure("INVALID_INPUT");
    signal.throwIfAborted();
    if ("subject" in c) {
      const denial = await reserveShared("ai", c.subject, usage(input.data), input.data.requestId);
      if (denial) throw new AiFailure(denial);
      signal.throwIfAborted();
    } else if (c.session) reserve(c.session, c.pool, Date.now(), input.data);
    else return failure("SESSION_REQUIRED");
    return reply(
      await run(input.data, { key: c.key, signal, owner: visitOwner(c) }),
      live ? 201 : 200,
    );
  } catch (e) {
    if (signal.aborted) return failure("UPSTREAM_TIMEOUT");
    return failure(e instanceof AiFailure || e instanceof BodyFailure ? e.code : "UNAVAILABLE");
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
  if (!res.ok) discard(res);
  if (res.status === 429) throw new AiFailure("RATE_LIMITED");
  if (res.status === 401 || res.status === 403 || res.status >= 500)
    throw new AiFailure("UNAVAILABLE");
  if (!res.ok) throw new AiFailure("UPSTREAM_INVALID");
  return readJson(res, 1_048_576, signal, 8000).catch(() => {
    throw new AiFailure("UPSTREAM_INVALID");
  });
}
