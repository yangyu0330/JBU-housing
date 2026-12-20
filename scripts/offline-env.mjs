import { readFileSync } from "node:fs";

// Missing variables can be loaded from .env.local when Next starts. Explicit
// empty strings take precedence, including on a developer machine with keys.
export function offlineEnv() {
  const names = readFileSync(".env.example", "utf8").matchAll(/^([A-Z][A-Z0-9_]*)=/gm);
  const env = Object.fromEntries(Array.from(names, ([, name]) => [name, ""]));
  if (!Object.hasOwn(env, "OPENAI_API_KEY") || !Object.hasOwn(env, "JBU_USAGE_DB")) {
    throw new Error("검사용 환경 설정 목록을 확인하세요.");
  }
  return {
    ...env,
    JBU_AI_LIVE: "off",
    JBU_ROOM_FEED: "off",
    JBU_PUBLIC_FEED: "off",
    JBU_ROUTE_FEED: "off",
    JBU_ROUTE_SMOKE: "0",
    JBU_HOUSING_SMOKE: "0",
    NEXT_TELEMETRY_DISABLED: "1",
  };
}
