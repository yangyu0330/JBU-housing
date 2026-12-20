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
