// This file is used by both Node's preflight command and Next's server runtime.
// Return only serviceInfo() to a browser. Never serialize the whole environment.
type Environment = Record<string, string | undefined>;
export type Service = "ai" | "places" | "transit" | "bus";
export type Usage = "draft" | "week" | "recheck" | "live" | "lookup";
export type Budget = {
  hour: number;
  day: number;
  reserve: Record<Usage, number>;
};
export const services: Service[] = ["ai", "places", "transit", "bus"];

function https(value: string | undefined, originOnly = false) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.hash ||
      url.search ||
      (originOnly && value !== url.origin)
    )
      return null;
    return originOnly ? url.origin : url.href;
  } catch {
    return null;
  }
}
export function hosted(env: Environment = process.env) {
  return Boolean(
    env.JBU_SERVICE_ORIGIN?.trim() ||
    env.JBU_AI_ORIGIN?.trim() ||
    env.JBU_DEPLOYMENT?.trim() ||
    env.JBU_PROXY_SECRET?.trim(),
  );
}
export function serviceInfo(env: Environment = process.env) {
  const operator = env.JBU_OPERATOR?.trim();
  const contact = env.JBU_CONTACT?.trim();
  const origin = env.JBU_SERVICE_ORIGIN?.trim();
  const legacy = env.JBU_AI_ORIGIN?.trim();
  return {
    operator: operator && operator.length <= 100 && !/\p{Cc}/u.test(operator) ? operator : null,
    contact:
      contact && contact.length <= 254 && /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(contact)
        ? contact
        : null,
    origin: origin && legacy && origin !== legacy ? null : https(origin || legacy, true),
    policy: https(env.JBU_PRIVACY_URL?.trim()),
  };
}
export function dbSettings(env: Environment = process.env) {
  try {
    const url = new URL(env.JBU_USAGE_DB?.trim() ?? "");
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !url.username ||
      !url.password ||
      !url.hostname ||
      url.hash ||
      url.search ||
      !/^\/[A-Za-z0-9_.-]+$/.test(url.pathname)
    )
      return null;
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const ca = env.JBU_USAGE_CA?.trim().replaceAll("\\n", "\n");
    return {
      host: url.hostname.replace(/^\[|\]$/g, ""),
      port: Number(url.port || 5432),
      database: url.pathname.slice(1),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      ssl: loopback ? false : { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    };
  } catch {
    return null;
  }
}
const strong = (key: string | undefined) =>
  !!key && /^[A-Za-z0-9_-]{43,128}$/.test(key) && new Set(key).size >= 10;
export function identityIssues(env: Environment = process.env) {
  const info = serviceInfo(env);
  const bad: string[] = [];
  if (env.JBU_DEPLOYMENT?.trim() !== "public") bad.push("JBU_DEPLOYMENT");
  if (!info.origin) bad.push("JBU_SERVICE_ORIGIN");
  if (!info.operator) bad.push("JBU_OPERATOR");
  if (!info.contact) bad.push("JBU_CONTACT");
  if (!info.policy) bad.push("JBU_PRIVACY_URL");
  return bad;
}
export function accessIssues(env: Environment = process.env) {
  const bad = identityIssues(env);
  if (!strong(env.JBU_PROXY_SECRET)) bad.push("JBU_PROXY_SECRET");
  if (!strong(env.JBU_SESSION_SECRET) || env.JBU_PROXY_SECRET === env.JBU_SESSION_SECRET)
    bad.push("JBU_SESSION_SECRET");
  if (!dbSettings(env)) bad.push("JBU_USAGE_DB");
  return bad;
}
function positive(raw: string | undefined) {
  return raw && /^[1-9]\d{0,11}$/.test(raw) ? Number(raw) : 0;
}
export function aiBudget(env: Environment = process.env) {
  const bad: string[] = [];
  function requireAmount(name: string) {
    const key = "JBU_AI_" + name + "_MICRO_USD";
    const n = positive(env[key]);
    if (!n) bad.push(key);
    return n;
  }
  const hour = requireAmount("HOUR"),
    day = requireAmount("DAY");
  const reserve = {
    draft: requireAmount("DRAFT"),
    week: requireAmount("WEEK"),
    recheck: requireAmount("RECHECK"),
    live: env.JBU_AI_LIVE === "on" ? requireAmount("LIVE") : 0,
    lookup: 0,
  };
  if (day && hour && day < hour) bad.push("JBU_AI_DAY_MICRO_USD");
  if (hour && Object.values(reserve).some((n) => n > hour)) bad.push("JBU_AI_HOUR_MICRO_USD");
  return { bad, budget: bad.length ? null : { hour, day, reserve } };
}

export type Feed = "room" | "public" | "route";
type Mode = "off" | "on-demand" | "continuous";
export function approvals(env: Environment = process.env) {
  return new Set(
    (env.JBU_APPROVED_SOURCES ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}
export function feedMode(feed: Feed, env: Environment = process.env): Mode {
  const raw = env["JBU_" + feed.toUpperCase() + "_FEED"]?.trim();
  if (hosted(env)) {
    if (identityIssues(env).length || !dbSettings(env) || !approvals(env).has(feed)) return "off";
    return raw === "continuous" || raw === "on-demand" ? raw : "off";
  }
  if (feed === "route") return raw === "continuous" || raw === "on-demand" ? raw : "off";
  const selected = raw || (feed === "public" ? env.JBU_ROOM_FEED : undefined);
  if (!selected)
    return env.NODE_ENV === "production" && env.npm_lifecycle_event === "start"
      ? "continuous"
      : "on-demand";
  return selected === "continuous" || selected === "on-demand" ? selected : "off";
}
export function releaseIssues(env: Environment = process.env) {
  const providers = enabledProviders(env),
    used = Object.values(providers).some(Boolean);
  const bad = used ? accessIssues(env) : identityIssues(env);
  if (providers.ai) bad.push(...aiBudget(env).bad);
  if (env.JBU_AI_LIVE && !["on", "off"].includes(env.JBU_AI_LIVE)) bad.push("JBU_AI_LIVE");
  if (env.JBU_AI_LIVE === "on" && !providers.ai) bad.push("OPENAI_API_KEY");
  const approved = approvals(env);
  const requireSource = (source: string) => {
    if (!approved.has(source)) bad.push("JBU_APPROVED_SOURCES (" + source + ")");
  };
  requireSource("reference");
  if (env.KAKAO_LOGIN_APP_ID || env.KAKAO_CLIENT_SECRET) {
    if (!/^\d+$/.test(env.KAKAO_LOGIN_APP_ID ?? "")) bad.push("KAKAO_LOGIN_APP_ID");
    if (!env.KAKAO_CLIENT_SECRET?.trim()) bad.push("KAKAO_CLIENT_SECRET");
    if (!providers.places) bad.push("KAKAO_REST_API_KEY");
  }
  for (const feed of ["room", "public", "route"] as const) {
    const key = "JBU_" + feed.toUpperCase() + "_FEED";
    const value = env[key]?.trim();
    if (!value || value === "off") continue;
    if (value !== "on-demand" && value !== "continuous") bad.push(key);
    requireSource(feed);
    if (!dbSettings(env)) bad.push("JBU_USAGE_DB");
  }
  if (env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY?.trim() || providers.places) requireSource("kakao");
  if (providers.transit) requireSource("odsay");
  if (providers.bus) requireSource("gbis");
  if (providers.ai) requireSource("openai");
  return [...new Set(bad)];
}

export function providerAllowed(service: Service, env: Environment = process.env) {
  const source = { ai: "openai", places: "kakao", transit: "odsay", bus: "gbis" }[service];
  return !hosted(env) || approvals(env).has(source);
}
export function enabledProviders(env: Environment = process.env) {
  return {
    ai: !!env.OPENAI_API_KEY?.trim(),
    places: !!env.KAKAO_REST_API_KEY?.trim(),
    transit: !!env.ODSAY_API_KEY?.trim(),
    bus: !!env.GBIS_SERVICE_KEY?.trim(),
  };
}
