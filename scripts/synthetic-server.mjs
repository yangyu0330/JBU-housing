import { randomUUID } from "node:crypto";
import { offlineEnv } from "./offline-env.mjs";
import { createServer } from "node:http";
import { once } from "node:events";

// Opt-in synthetic checks use the local production bundle, never a URL from
// the caller. No external data feeds, secrets, transcripts or SDP in reports.
export async function localProduction(live, run) {
  if (!process.env.OPENAI_API_KEY?.trim()) throw Error("missing test key");
  Object.assign(process.env, {
    ...offlineEnv(),
    NODE_ENV: "production",
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    JBU_AI_LIVE: live ? "on" : "off",
  });
  const { default: next } = await import("next");
  const hostname = "127.0.0.1";
  const app = next({ dev: false, hostname });
  await app.prepare();
  const handler = app.getRequestHandler();
  const server = createServer((req, res) => handler(req, res));
  try {
    server.listen(0, hostname);
    await once(server, "listening");
    const origin = "http://" + hostname + ":" + server.address().port;
    await run(origin);
  } finally {
    server.close();
    server.closeAllConnections();
    await app.close();
  }
}

export async function draftClient(origin) {
  const flags = await fetch(origin + "/api/ai/capabilities", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  const cookie = flags.headers.get("set-cookie")?.split(";")[0];
  const csrf = flags.headers.get("x-jbu-csrf");
  if (!flags.ok || !cookie || !csrf || !(await flags.json()).text) throw Error("disabled");
  return async (data) => {
    const request = { ...data, requestId: randomUUID() };
    const start = Date.now();
    const response = await fetch(origin + "/api/ai/drafts", {
      method: "POST",
      headers: { origin, cookie, "x-jbu-csrf": csrf, "content-type": "application/json" },
      body: JSON.stringify(request),
      redirect: "error",
      signal: AbortSignal.timeout(36500),
    });
    const result = await response.json();
    const code = /^[A-Z_]{2,40}$/.test(result.error?.code) ? result.error.code : undefined;
    const identity =
      result.requestId === request.requestId &&
      result.task === request.task &&
      result.status === "review";
    return {
      status: response.status,
      elapsedMs: Date.now() - start,
      code,
      identity,
      draft: result.draft,
    };
  };
}
