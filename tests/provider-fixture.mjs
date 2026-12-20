// Preloaded only by playwright.providers.config.ts. No external network access.
import { readFileSync } from "node:fs";

process.env.OPENAI_API_KEY = "fixture-ai-local";
process.env.JBU_AI_LIVE = "off";
process.env.JBU_ROOM_FEED = "off";
process.env.KAKAO_REST_API_KEY = "fixture-place-only";
process.env.ODSAY_API_KEY = "fixture-route+/=";
const localFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const { origin, pathname, searchParams: q } = new URL(request.url);
  if (origin === "http://127.0.0.1:3191") return localFetch(request);
  if (
    origin === "https://api.openai.com" &&
    pathname === "/v1/responses" &&
    request.method === "POST" &&
    request.headers.get("authorization") === "Bearer fixture-ai-local"
  ) {
    if (process.env.JBU_REPLICA_TEST === "1") console.log("JBU_FIXTURE_CHARGED");
    const body = await request.json();
    const f = body.text?.format,
      input = body.input?.[0]?.content;
    if (
      f?.strict !== true ||
      body.store !== false ||
      f?.type !== "json_schema" ||
      body.tools ||
      body.requestId ||
      !input?.length
    )
      throw new Error("Unexpected AI options");
    let example;
    if (
      f.name === "jbu_week_v1" &&
      ["gpt-6.1-terra", "gpt-6.3-astra"].includes(body.model) &&
      input.length === 2 &&
      input[1].image_url?.startsWith("data:image/jpeg;base64,")
    ) {
      example = "02-week";
    } else if (body.model === "gpt-6-luna" && input.length === 1) {
      const payload = JSON.parse(input[0].text);
      if (payload.roomId || payload.ledger || payload.requestId || payload.spans)
        throw new Error("Unexpected private state");
      if (f.name === "jbu_search_v1") example = "01-search";
      if (f.name === "jbu_ask_v1" && payload.focus === "internet") example = "03-ask";
      if (f.name === "jbu_answer_v1" && payload.focus === "internet") example = "04-correction";
    }
    if (!example) throw new Error("Unexpected AI request");
    const { expectedOpenaiSubset } = JSON.parse(
      readFileSync(
        new URL("../docs/openai/examples/" + example + ".json", import.meta.url),
        "utf8",
      ),
    );
    return Response.json({ ...expectedOpenaiSubset, privateTestData: "omitted-fixture" });
  }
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
