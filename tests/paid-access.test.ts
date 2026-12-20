import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, it, expect, vi, describe } from "vitest";
import { actorFor, publicSession } from "@/server/access";
import {
  feedMode,
  releaseIssues,
  accessIssues,
  dbSettings,
  aiBudget,
  serviceInfo,
} from "@/server/deployment";
import { GET } from "@/app/api/ai/capabilities/route";
import { POST as places } from "@/app/api/places/route";
import { GET as login } from "@/app/api/auth/kakao/route";
import { GET as callback } from "@/app/api/auth/kakao/callback/route";
import { POST as logout, GET as status } from "@/app/api/auth/session/route";
import { account, issueAccount, loginCookie, stateCookie } from "@/server/access";
const host = "https://housing.example.invalid";
const proxy = randomBytes(32).toString("base64url");
const headers = { "x-jbu-proxy-secret": proxy, "x-jbu-subject": "test_1" };
function setup() {
  for (const [name, value] of Object.entries({
    JBU_DEPLOYMENT: "public",
    JBU_APPROVED_SOURCES: "reference,openai",
    JBU_OPERATOR: "예시",
    JBU_CONTACT: "help@example.invalid",
    JBU_PRIVACY_URL: host + "/privacy",
    JBU_SERVICE_ORIGIN: host,
    JBU_AI_ORIGIN: "",
    JBU_USAGE_DB: "postgresql://example:fake@db.example.invalid:5432/jbu",
    JBU_PROXY_SECRET: proxy,
    JBU_SESSION_SECRET: randomBytes(32).toString("base64url"),
    JBU_AI_HOUR_MICRO_USD: "100",
    JBU_AI_DAY_MICRO_USD: "150",
    JBU_AI_DRAFT_MICRO_USD: "1",
    JBU_AI_WEEK_MICRO_USD: "3",
    JBU_AI_RECHECK_MICRO_USD: "4",
    JBU_AI_LIVE: "off",
    OPENAI_API_KEY: "not-a-key",
  }))
    vi.stubEnv(name, value);
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, "__jbuLookups");
});
describe("카카오 로그인", () => {
  const hostname = new URL(host).host;
  beforeEach(() => {
    setup();
    vi.stubEnv("KAKAO_LOGIN_APP_ID", "123");
    vi.stubEnv("KAKAO_CLIENT_SECRET", "example-secret");
    vi.stubEnv("KAKAO_REST_API_KEY", "example");
  });
  function req(cookie = "", path = "/") {
    return new Request(host + path, { headers: { host: hostname, cookie } });
  }
  it("인가 요청에 회원 정보 범위를 추가하지 않고 상태값을 해당 브라우저에 연결한다", () => {
    const res = login(req());
    const url = new URL(res.headers.get("location")!);
    expect(url.origin).toBe("https://kauth.kakao.com");
    expect(url.searchParams.has("scope")).toBe(false);
    expect(url.searchParams.get("redirect_uri")).toBe(host + "/api/auth/kakao/callback");
    expect(res.headers.get("set-cookie")).toContain(
      stateCookie + "=" + url.searchParams.get("state"),
    );
    expect(res.headers.get("set-cookie")).toMatch(/Secure.*HttpOnly.*SameSite=lax/i);
  });
  it("요청 상태가 일치할 때만 토큰을 교환하며 다른 앱의 응답을 거부한다", async () => {
    const state = "x".repeat(43);
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: "fake" }))
      .mockResolvedValueOnce(Response.json({ id: 12345, app_id: 456, expires_in: 3600 }));
    vi.stubGlobal("fetch", mock);
    const url = "/?code=example&state=" + state;
    expect((await callback(req("", url))).headers.get("location")).toContain("status=error");
    expect(mock).not.toHaveBeenCalled();
    const result = await callback(req(stateCookie + "=" + state, url));
    expect(mock).toHaveBeenCalledTimes(2);
    expect(result.headers.get("location")).toContain("status=error");
  });
  it("정상 인증 후 사용량을 같은 회원에 연결하고 로그인 만료와 로그아웃을 처리한다", async () => {
    const state = "y".repeat(43);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: "fake" }))
        .mockResolvedValueOnce(Response.json({ id: 923456789, app_id: 123, expires_in: 3600 })),
    );
    const result = await callback(req(stateCookie + "=" + state, "/?code=example&state=" + state));
    const token = result.headers.get("set-cookie")?.match(/__Host-jbu-account=([^;]+)/)?.[1];
    expect(token).toBeTruthy();
    const cookie = loginCookie + "=" + token;
    const actor = actorFor(req(cookie));
    expect(actor?.local).toBe(false);
    expect(actorFor(req(loginCookie + "=" + issueAccount("923456789")))).toEqual(actor);
    expect(actorFor(req(cookie + "x"))).toBeNull();
    expect(account(req(cookie), Date.now() + 3600001)).toBeNull();
    const info = await status(req(cookie)).json();
    expect(info.expires).toBeGreaterThan(Date.now());
    expect(Object.keys(info).sort()).toEqual(["enabled", "expires"]);
    expect(logout(req(cookie)).status).toBe(403);
    const out = logout(
      new Request(host, {
        method: "POST",
        headers: { host: hostname, origin: host, cookie, "x-jbu-action": "logout" },
      }),
    );
    expect(out.status).toBe(204);
    expect(out.headers.get("set-cookie")).toContain(loginCookie + "=;");
  });
});
describe("외부 운영 설정", () => {
  beforeEach(setup);
  it("운영자 정보와 키를 분리하고 모호한 호스트·TLS·예산 설정을 거절한다", () => {
    expect(accessIssues()).toEqual([]);
    expect(serviceInfo()).toEqual({
      origin: host,
      operator: "예시",
      contact: "help@example.invalid",
      policy: host + "/privacy",
    });
    expect(dbSettings()?.ssl).toMatchObject({ rejectUnauthorized: true });
    expect(dbSettings({ JBU_USAGE_DB: process.env.JBU_USAGE_DB + "?sslmode=disable" })).toBeNull();
    expect(aiBudget().bad).toEqual([]);
    vi.stubEnv("JBU_AI_ORIGIN", "https://other.invalid");
    vi.stubEnv("JBU_SESSION_SECRET", proxy);
    vi.stubEnv("JBU_AI_LIVE", "on");
    vi.stubEnv("JBU_AI_RECHECK_MICRO_USD", "1.5");
    expect(accessIssues()).toEqual(["JBU_SERVICE_ORIGIN", "JBU_SESSION_SECRET"]);
    expect(aiBudget().bad).toEqual(["JBU_AI_RECHECK_MICRO_USD", "JBU_AI_LIVE_MICRO_USD"]);
  });
  it("자료별 사용 권한과 외부 수집 방식을 분리하고 서버가 승인한 출처만 활성화한다", async () => {
    vi.stubEnv("JBU_ROOM_FEED", "continuous");
    vi.stubEnv("JBU_PUBLIC_FEED", "");
    vi.stubEnv("JBU_ROUTE_FEED", "on-demand");
    expect(feedMode("room")).toBe("off");
    expect(feedMode("public")).toBe("off");
    expect(feedMode("route")).toBe("off");
    expect(releaseIssues()).toEqual([
      "JBU_APPROVED_SOURCES (room)",
      "JBU_APPROVED_SOURCES (route)",
    ]);
    vi.stubEnv("JBU_APPROVED_SOURCES", "room,reference,route");
    expect(feedMode("room")).toBe("continuous");
    expect(feedMode("public")).toBe("off");
    expect(feedMode("route")).toBe("on-demand");
    expect((await GET(new Request(host, { headers })).json()).text).toBe(false);
    vi.stubEnv("JBU_APPROVED_SOURCES", "room,public,route,openai,reference");
    expect(releaseIssues()).toEqual([]);
    vi.stubEnv("JBU_ROUTE_FEED", "typo");
    expect(feedMode("route")).toBe("off");
    expect(releaseIssues()).toEqual(["JBU_ROUTE_FEED"]);
  });
  it("프록시 인증 없는 외부 요청에는 쿠키를 발급하지 않고 로컬 Host도 허용하지 않는다", async () => {
    for (const r of [
      new Request(host),
      new Request(host, { headers: { ...headers, "x-jbu-proxy-secret": "bad" } }),
      new Request(host, { headers: { ...headers, "x-jbu-subject": "" } }),
      new Request("http://localhost", { headers }),
      new Request(host, { headers: { ...headers, origin: "https://different.invalid" } }),
    ]) {
      expect(actorFor(r)).toBeNull();
      const res = GET(r);
      expect(res.headers.has("set-cookie")).toBe(false);
      expect((await res.json()).text).toBe(false);
    }
    const flags = GET(new Request(host, { headers }));
    expect(flags.headers.get("set-cookie")).toMatch(
      /^__Host-jbu-ai=.+HttpOnly; SameSite=Strict; Secure$/,
    );
    expect(await flags.json()).toMatchObject({ text: true, liveVoice: false });
    vi.stubEnv("JBU_AI_LIVE", "on");
    vi.stubEnv("JBU_AI_LIVE_MICRO_USD", "20");
    expect(await GET(new Request(host, { headers })).json()).toMatchObject({
      liveVoice: true,
      maxVisitSeconds: 180,
    });
  });
  it("서명된 쿠키는 발급 대상과 만료 시각에 묶이고 서버 메모리에 의존하지 않는다", () => {
    const now = Date.now();
    const first = publicSession("a", undefined, now);
    const next = publicSession("a", first.id, now + 1);
    expect(next).toEqual({ ...first, existing: true });
    expect(publicSession("b", first.id, now).existing).toBe(false);
    expect(publicSession("a", first.id + "x", now).existing).toBe(false);
    expect(publicSession("a", first.id, now + 3600000).existing).toBe(false);
  });
});
it("장소 검색은 요청 출처와 로컬 호출량을 제한하며 한도 뒤에는 외부 호출이 없다", async () => {
  vi.stubEnv("KAKAO_REST_API_KEY", "test-only");
  const call = vi.fn(async () => Response.json({ documents: [] }));
  vi.stubGlobal("fetch", call);
  const run = (origin: string) =>
    places(
      new Request("http://localhost/api/places", {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ query: "예시" }),
      }),
    );
  expect((await run("https://different.invalid")).status).toBe(403);
  for (let n = 0; n < 30; n++) expect((await run("http://localhost")).status).toBe(200);
  expect((await run("http://localhost")).status).toBe(429);
  expect(call).toHaveBeenCalledTimes(30);
});
