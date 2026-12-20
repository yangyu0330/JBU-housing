import { createServer } from "node:http";
import { once } from "node:events";

// Opt-in synthetic checks use the local production bundle, never a URL from
// the caller. No external data feeds, secrets, transcripts or SDP in reports.
export async function localProduction(live, run) {
  if (!process.env.OPENAI_API_KEY?.trim()) throw Error("missing test key");
  Object.assign(process.env, {
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    JBU_DEPLOYMENT: "",
    JBU_SERVICE_ORIGIN: "",
    JBU_AI_ORIGIN: "",
    JBU_PROXY_SECRET: "",
    JBU_USAGE_DB: "",
    JBU_SESSION_SECRET: "",
    JBU_AI_LIVE: live ? "on" : "off",
    JBU_PUBLIC_FEED: "off",
    JBU_ROOM_FEED: "off",
    JBU_ROUTE_FEED: "off",
    KAKAO_REST_API_KEY: "",
    ODSAY_API_KEY: "",
    GBIS_SERVICE_KEY: "",
    NEXT_PUBLIC_KAKAO_MAP_JS_KEY: "",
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
