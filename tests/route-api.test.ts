import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as places } from "@/app/api/places/route";
import { POST as transit } from "@/app/api/transit/route";
import { GET as capabilities } from "@/app/api/capabilities/route";

const from = { lat: 37.65, lng: 126.89 };
const to = { lat: 37.72, lng: 126.9 };
const od = { from, to };
const request = (body: unknown, type = "application/json; charset=utf-8") =>
  new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "Content-Type": type },
    body: JSON.stringify(body),
  });
const upstream = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("KAKAO_REST_API_KEY", "test-only-place");
  vi.stubEnv("ODSAY_API_KEY", "test+/=key");
  vi.stubGlobal("fetch", upstream);
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "__jbuLookups");
  upstream.mockReset();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function assertFailure(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({
    error: { code, retryable: status === 502 || status === 504 },
  });
}
describe("P01 · 사용자 요청으로만 조회", () => {
  it("한 분에 경로 6회 이후에는 제공자 호출 없이 제한한다", async () => {
    for (let n = 0; n < 6; n++) {
      upstream.mockResolvedValueOnce(Response.json({ result: { searchType: 0, path: [] } }));
      expect((await transit(request(od))).status).toBe(200);
    }
    await assertFailure(await transit(request(od)), 429, "RATE_LIMITED");
    expect(upstream).toHaveBeenCalledTimes(6);
  });
  it("키 유무만 알리고 미설정 제공자에 요청하지 않는다", async () => {
    expect(await capabilities().json()).toEqual({ places: true, transit: true });
    vi.stubEnv("KAKAO_REST_API_KEY", "  ");
    expect(await capabilities().json()).toEqual({ places: false, transit: true });
    vi.stubEnv("ODSAY_API_KEY", undefined);
    await assertFailure(await places(request({ query: "중부대" })), 503, "NOT_CONFIGURED");
    await assertFailure(await transit(request(od)), 503, "NOT_CONFIGURED");
    expect(upstream).not.toHaveBeenCalled();
  });
  it("공백, 길이 초과, JSON 외 형식, 유효하지 않은 좌표를 전송하지 않는다", async () => {
    for (const body of [
      { query: " " },
      { query: "가".repeat(81) },
      { query: "예시역", kind: "all" },
      null,
    ])
      await assertFailure(await places(request(body)), 400, "INVALID_INPUT");
    for (const coords of [
      { lat: 91, lng: 0 },
      { lat: 0, lng: -181 },
      { lat: "37", lng: 126 },
      { lat: NaN, lng: 0 },
      { lat: 0, lng: Infinity },
    ])
      await assertFailure(await transit(request({ from: coords, to })), 400, "INVALID_INPUT");
    await assertFailure(await transit(request(od, "text/plain")), 400, "INVALID_INPUT");
    await assertFailure(
      await places(
        new Request("http://localhost/", {
          method: "POST",
          body: "{",
          headers: { "Content-Type": "application/json" },
        }),
      ),
      400,
      "INVALID_INPUT",
    );
    expect(upstream).not.toHaveBeenCalled();
  });
  it("카카오는 좌표를 숫자로 변환하고 상위 5개 표시명만 반환한다", async () => {
    upstream.mockResolvedValueOnce(
      Response.json({
        documents: Array.from({ length: 6 }, (_, i) => ({
          place_name: "역" + i,
          x: "126.89",
          y: "37.65",
          phone: "unknown",
        })),
      }),
    );
    const res = await places(request({ query: " 예시역 & 1 " }));
    const [url, init] = upstream.mock.calls[0];
    expect(String(url)).toBe(
      "https://dapi.kakao.com/v2/local/search/keyword.json?query=%EC%98%88%EC%8B%9C%EC%97%AD+%26+1&size=5",
    );
    expect(init).toMatchObject({
      cache: "no-store",
      headers: { Authorization: "KakaoAK test-only-place" },
      redirect: "error",
    });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      items: Array.from({ length: 5 }, (_, i) => ({ label: "역" + i, ...from })),
    });
    upstream.mockResolvedValueOnce(
      Response.json({ documents: [{ address_name: "도로명", x: "126.89", y: "37.65" }] }),
    );
    expect(await (await places(request({ query: "도로명", kind: "address" }))).json()).toEqual({
      items: [{ label: "도로명", ...from }],
    });
    expect(String(upstream.mock.calls[1][0])).toContain("/address.json");
  });
  it("편도 순서와 총액을 지키며 도보와 환승은 내역으로만 표시한다", async () => {
    const info = { payment: 1600, totalTime: 35 };
    const subPath = [
      { trafficType: 3, sectionTime: 8 },
      { trafficType: 2, sectionTime: 10, payment: 1500 },
      { trafficType: 1, sectionTime: 14, payment: 1500 },
      { trafficType: 3, sectionTime: 3 },
    ];
    upstream.mockResolvedValueOnce(
      Response.json({ result: { searchType: 0, path: [{ info }, { info, subPath }] } }),
    );
    const res = await transit(request({ from: to, to: from }));
    const item = { fareKrw: 1600, durationMin: 35, source: "odsay" };
    expect(await res.json()).toEqual({ items: [item, { ...item, walkMin: 11, transfers: 1 }] });
    const url = new URL(String(upstream.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe("https://api.odsay.com/v1/api/searchPubTransPathT");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      SX: "126.9",
      SY: "37.72",
      EX: "126.89",
      EY: "37.65",
      output: "json",
      apiKey: "test+/=key",
    });
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("일치하는 항목이 없으면 빈 배열, 미지원은 422를 돌려준다", async () => {
    upstream.mockResolvedValueOnce(Response.json({ documents: [] }));
    expect(await (await places(request({ query: "역" }))).json()).toEqual({ items: [] });
    for (const data of [
      { result: { searchType: 0, path: [] } },
      { error: [{ code: "-99" }] },
      { error: [{ code: 4 }] },
    ]) {
      upstream.mockResolvedValueOnce(Response.json(data));
      const response = await transit(request(od));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ items: [] });
    }
    for (const data of [{ result: { searchType: 1 } }, { error: [{ code: -98 }] }]) {
      upstream.mockResolvedValueOnce(Response.json(data));
      await assertFailure(await transit(request(od)), 422, "UNSUPPORTED_ROUTE");
    }
  });
  it("비정상 응답과 예외의 원문을 노출하거나 한도 오류를 재시도하지 않는다", async () => {
    upstream.mockResolvedValueOnce(
      Response.json({ documents: [{ x: "", y: "0", place_name: "역" }] }),
    );
    await assertFailure(await places(request({ query: "서울" })), 502, "UPSTREAM_INVALID");
    for (const data of [
      { result: { searchType: 0 } },
      { result: { searchType: 0, path: [{ info: { totalTime: 35, payment: -3 } }] } },
      { error: [{ code: 500, message: "secret" }] },
    ]) {
      upstream.mockResolvedValueOnce(Response.json(data));
      await assertFailure(await transit(request(od)), 502, "UPSTREAM_INVALID");
    }
    upstream.mockRejectedValueOnce(new Error("secret"));
    await assertFailure(await transit(request(od)), 502, "UPSTREAM_INVALID");
    upstream.mockResolvedValueOnce(new Response("secret", { status: 429 }));
    await assertFailure(await transit(request(od)), 429, "RATE_LIMITED");
    expect(upstream).toHaveBeenCalledTimes(6);
  });
  it("5초가 지나면 외부 요청을 중단한다", async () => {
    vi.useFakeTimers();
    upstream.mockImplementationOnce(
      (_, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("secret")));
        }),
    );
    const pending = transit(request(od));
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(4999);
    expect(upstream.mock.calls[0][1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await assertFailure(await pending, 504, "UPSTREAM_TIMEOUT");
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});
