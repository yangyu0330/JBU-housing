// Preloaded only by playwright.providers.config.ts. No external network access.
process.env.KAKAO_REST_API_KEY = "fixture-place-only";
process.env.ODSAY_API_KEY = "fixture-route+/=";
const localFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const { origin, pathname, searchParams: q } = new URL(request.url);
  if (origin === "http://127.0.0.1:3191") return localFetch(request);
  if (request.method !== "GET") throw new Error("Unexpected method");
  if (
    origin === "https://dapi.kakao.com" &&
    pathname === "/v2/local/search/keyword.json" &&
    request.headers.get("authorization") === "KakaoAK fixture-place-only" &&
    q.get("query") === "테스트 정류장" &&
    q.get("size") === "5"
  ) {
    return Response.json({
      documents: [{ place_name: "가상 정류장", x: "126.89", y: "37.65", extra: "omitted-fixture" }],
    });
  }
  if (
    origin === "https://api.odsay.com" &&
    pathname === "/v1/api/searchPubTransPathT" &&
    q.get("output") === "json" &&
    q.get("apiKey") === "fixture-route+/="
  ) {
    const coords = ["SX", "SY", "EX", "EY"].map((k) => q.get(k)).join(",");
    const inbound = coords === "126.89,37.65,126.8887833,37.7117333";
    if (inbound || coords === "126.8887833,37.7117333,126.89,37.65") {
      const info = inbound ? { totalTime: 32, payment: 1550 } : { totalTime: 41, payment: 1850 };
      return Response.json({
        result: { searchType: 0, path: [{ info, extra: "omitted-fixture" }] },
      });
    }
    if (coords === "126.89,37.65,126.8986236,37.6545627")
      return Response.json({ error: [{ code: "-98", message: "omitted-fixture" }] });
    if (coords === "126.8986236,37.6545627,126.89,37.65")
      return new Response("omitted-fixture", { status: 429 });
  }
  throw new Error("Unrecognized provider fixture");
};
