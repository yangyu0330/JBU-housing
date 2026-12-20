import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, describe, it, expect, vi } from "vitest";
import { POST } from "@/app/api/ai/drafts/route";
import { GET } from "@/app/api/ai/capabilities/route";
import { GET as mobility } from "@/app/api/capabilities/route";
import { makeDraft, providerBody, readPreview } from "@/server/ai/drafts";
import { liveBody } from "@/server/ai/live";
import {
  hasPrivateText,
  draftRequest,
  aiPreview,
  disabledAi,
  type DraftRequest,
  type VisitRequest,
} from "@/lib/ai";
import { capabilities as mobilityFlags } from "@/lib/route-api";
import { diffRows, normalTimes } from "@/features/assist/second-read";
import { costPatch } from "@/features/assist/visit-math";

const origin = "http://127.0.0.1:3000";
const ctx = { key: "local-test-only", signal: new AbortController().signal };
const read = (name: string) =>
  JSON.parse(readFileSync(join(process.cwd(), "docs/openai/examples", name + ".json"), "utf8"));
const examples = ["01-search", "02-week", "03-ask", "04-correction", "05-extra", "06-desk"].map(
  read,
);
const [search, week, ask, correction, extra, desk] = examples;
const envelope = (data: unknown) => ({
  status: "completed",
  output: [
    {
      type: "message",
      role: "assistant",
      content: [{ type: "output_text", text: JSON.stringify(data) }],
    },
  ],
});
function preview(ex: (typeof examples)[number], partial: Record<string, unknown>) {
  return readPreview(ex.browserRequest, envelope({ ...ex.expectedPreview.draft, ...partial }));
}
function serve(body: object, status = 200) {
  const endpoint = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", endpoint);
  return endpoint;
}
function session(o = origin) {
  const response = GET(new Request(o + "/api/ai/capabilities"));
  return {
    response,
    headers: {
      "Content-Type": "application/json",
      origin: o,
      cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
      "X-JBU-CSRF": response.headers.get("x-jbu-csrf") ?? "",
    },
  };
}
function post(body: unknown, h: Record<string, string>, signal?: AbortSignal) {
  return POST(
    new Request(origin + "/api/ai/drafts", {
      method: "POST",
      body: JSON.stringify(body),
      headers: h,
      signal,
    }),
  );
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, "__jbuAiLimits");
});
describe("OpenAI 연결 경계", () => {
  it("키 없이 외부 요청 없이, 기존 제공자 응답도 그대로", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const call = serve({});
    const { response, headers } = session();
    expect(await response.json()).toEqual(disabledAi);
    expect(headers.cookie).toBe("");
    expect((await post(search.browserRequest, headers)).status).toBe(503);
    expect(mobilityFlags.safeParse(await mobility().json()).success).toBe(true);
    expect(mobilityFlags.safeParse({ places: false, transit: false, ai: true }).success).toBe(
      false,
    );
    expect(call).not.toHaveBeenCalled();
  });
  it("배포 주소나 Live 옵션만 설정해도 외부에서 유료 기능을 열 수 없다", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-only");
    vi.stubEnv("JBU_AI_ORIGIN", "");
    const external = "https://example.invalid";
    expect(await session(external).response.json()).toEqual(disabledAi);
    vi.stubEnv("JBU_AI_ORIGIN", external);
    vi.stubEnv("JBU_AI_LIVE", "on");
    expect(await session(external).response.json()).toEqual(disabledAi);
    expect(await session(origin).response.json()).toEqual(disabledAi);
  });
  it("인증·출처·요청 검증과 중복 보호 후 한 번만 전송", async () => {
    vi.stubEnv("OPENAI_API_KEY", ctx.key);
    const call = serve(search.expectedOpenaiSubset);
    const { headers: h } = session();
    const b = search.browserRequest;
    expect((await post(b, { ...h, cookie: "" })).status).toBe(401);
    expect((await post(b, { ...h, origin: "https://other.invalid" })).status).toBe(403);
    expect((await post(b, { ...h, "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post(b, { ...h, "X-JBU-CSRF": "wrong" })).status).toBe(403);
    expect((await post(b, { ...h, "Content-Type": "text/plain" })).status).toBe(415);
    expect((await post({ ...b, tools: [{}] }, h)).status).toBe(400);
    expect((await post({ ...b, source: { kind: "text", text: "가".repeat(801) } }, h)).status).toBe(
      400,
    );
    expect((await post(b, { ...h, "content-length": "1500000" })).status).toBe(413);
    expect((await post("z".repeat(1410000), h)).status).toBe(413);
    const valid = await post(b, h);
    expect(valid.status).toBe(200);
    expect(valid.headers.get("cache-control")).toBe("no-store");
    expect(await valid.json()).toEqual(search.expectedPreview);
    expect((await post(b, h)).status).toBe(409);
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith(
      "https://api.openai.com/v1/responses",
      expect.objectContaining({ redirect: "error", cache: "no-store" }),
    );
  });
  it("중단과 제공자 오류 본문을 그대로 내보내지 않는다", async () => {
    vi.stubEnv("OPENAI_API_KEY", ctx.key);
    const { headers } = session();
    const call = serve({ message: "비공개 응답" }, 502);
    const timed = await post(search.browserRequest, headers, AbortSignal.abort());
    expect(timed.status).toBe(504);
    expect(call).not.toHaveBeenCalled();
    const failed = await post(search.browserRequest, headers);
    expect(failed.status).toBe(503);
    expect(await failed.text()).not.toMatch(/비공개|local-test-only|보증금/);
    serve({}, 429);
    expect((await post(ask.browserRequest, headers)).status).toBe(429);
  });
  it("짧은 기간에 한 세션의 13번째 유료 시도를 차단", async () => {
    vi.stubEnv("OPENAI_API_KEY", ctx.key);
    const call = serve(ask.expectedOpenaiSubset),
      { headers } = session();
    for (let i = 0; i < 13; i++) {
      const r = await post({ ...ask.browserRequest, requestId: "local_request_" + i }, headers);
      expect(r.status).toBe(i < 12 ? 200 : 429);
    }
    expect(call).toHaveBeenCalledTimes(12);
  });
  it("공백과 이모지를 포함한 문장도 명세와 같은 800자 기준으로 검사한다", () => {
    const good = (text: string) =>
      draftRequest.safeParse({ ...search.browserRequest, source: { kind: "text", text } }).success;
    expect(good("   ")).toBe(false);
    expect(good("가".repeat(799) + "🙂")).toBe(true);
    expect(good("🙂".repeat(800))).toBe(true);
    expect(good("🙂".repeat(801))).toBe(false);
    expect(good(" " + "가".repeat(800))).toBe(false);
    expect(good("가".repeat(800))).toBe(true);
  });
  it("전화번호·이메일·링크·호수 입력을 전송 전 차단", async () => {
    const call = serve({});
    for (const text of [
      "010-0000-0000",
      "https://example.invalid",
      "mail@example.invalid",
      "101동 302호",
      "테스트로 17번지",
      "가상길 １７−５호",
      "학\u200b번 2099-12345",
      "가상동 254-1에서 출발해요.",
      "+82 10 0000 0000",
      "０１０－００００－００００",
    ]) {
      expect(hasPrivateText(text)).toBe(true);
      await expect(
        makeDraft({ ...search.browserRequest, source: { kind: "text", text } }, ctx),
      ).rejects.toThrow("INVALID_INPUT");
    }
    expect(call).not.toHaveBeenCalled();
  });
});

describe("응답 구조와 증거", () => {
  it.each(examples.map((ex, i) => [i + 1, ex] as const))(
    "예시 %i, 검토 초안만 반환",
    async (_, ex) => {
      const req = draftRequest.parse(ex.browserRequest);
      const body = await providerBody(req);
      expect(body.store).toBe(false);
      expect(body.text.format.strict).toBe(true);
      expect(body.text.format.schema.additionalProperties).toBe(false);
      expect(JSON.stringify(body)).not.toContain(req.requestId);
      expect(body).not.toHaveProperty("tools");
      expect(body.model).toBe(req.task === "week" ? "gpt-6.1-terra" : "gpt-6-luna");
      const got = readPreview(req, ex.expectedOpenaiSubset);
      expect(aiPreview.parse(got)).toEqual(ex.expectedPreview);
      expect(got.status).toBe("review");
    },
  );
  it("독립 재판독에는 원본 조각만 전달하고 Astra 모델을 임의로 바꿀 수 없다", async () => {
    const { browserRequest: first, expectedPreview } = week;
    const next = { ...first, source: { ...first.source, check: "independent" } };
    const body = await providerBody(draftRequest.parse(next));
    expect(body.model).toBe("gpt-6.3-astra");
    expect(body.input).toEqual((await providerBody(first)).input);
    expect(draftRequest.safeParse({ ...next, model: "arbitrary" }).success).toBe(false);
    expect(
      draftRequest.safeParse({
        ...next,
        source: { kind: "text", text: "수 0900", check: "independent" },
      }).success,
    ).toBe(false);
    expect(draftRequest.safeParse({ ...next, suggested: expectedPreview.draft }).success).toBe(
      false,
    );
    vi.stubEnv("OPENAI_API_KEY", "test");
    const call = serve(envelope(expectedPreview.draft));
    const { headers } = session();
    for (let j = 0; j < 5; j++) {
      const response = await post({ ...next, requestId: "read_independently_" + j }, headers);
      expect(response.status).toBe(j === 4 ? 429 : 200);
    }
    expect(call).toHaveBeenCalledTimes(4);
    expect((await post(first, headers)).status).toBe(200);
  });
  it("같은 시각과 자정 표기를 정규화하고 추가·누락·중복·종류 변경만 표시", () => {
    const [a, b, c] = week.expectedPreview.draft.blocks;
    const cut = { ...b, endMin: 1440, nextDay: false };
    const actual = normalTimes([a, cut, c]);
    expect(
      diffRows(actual, [{ ...c, evidence: "다른 표기" }, { ...b, endMin: 0, nextDay: true }, a]),
    ).toEqual({ onlyHere: [], onlyThere: [] });
    const diff = diffRows([a, a, b], [a, { ...b, kind: "other" }]);
    expect(diff.onlyHere).toHaveLength(2);
    expect(diff.onlyThere).toHaveLength(1);
    expect(diff.onlyThere[0]).toContain("기타");
  });
  it("시간표는 실제 디코딩 후 위치·EXIF 없이 다시 인코딩", async () => {
    const img = (await providerBody(week.browserRequest)).input[0].content[1];
    if (!img.image_url) throw Error("missing image");
    expect(img.image_url).toContain("data:image/jpeg;base64,");
    const meta = await sharp(Buffer.from(img.image_url.split(",")[1], "base64")).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(720);
    expect(
      draftRequest.safeParse({
        ...week.browserRequest,
        source: { kind: "image", dataUrl: "https://example.invalid" },
      }).success,
    ).toBe(false);
    for (const dataUrl of ["data:image/png;base64,AAAA", "data:image/jpeg;base64,/9j/"]) {
      await expect(
        providerBody({ ...week.browserRequest, source: { kind: "image", dataUrl } }),
      ).rejects.toThrow("UNSUPPORTED_MEDIA");
    }
    const oversized = "data:image/png;base64," + Buffer.alloc(1048577).toString("base64");
    await expect(
      providerBody({ ...week.browserRequest, source: { kind: "image", dataUrl: oversized } }),
    ).rejects.toThrow("TOO_LARGE");
  });
  it("다른 방·도구 호출·거부·중도 종료를 계산에 넣지 않는다", () => {
    const req: DraftRequest = ask.browserRequest,
      good = ask.expectedOpenaiSubset;
    const message = good.output[0];
    expect(() => readPreview(req, { ...good, status: "incomplete" })).toThrow("INCOMPLETE");
    expect(() =>
      readPreview(req, { ...good, output: [{ ...message, content: [{ type: "refusal" }] }] }),
    ).toThrow("REFUSED");
    expect(() =>
      readPreview(req, { ...good, output: [message, { type: "function_call" }] }),
    ).toThrow("UPSTREAM_INVALID");
    expect(() => readPreview(req, { ...good, output: [message, message] })).toThrow(
      "UPSTREAM_INVALID",
    );
    expect(() => preview(ask, { apply: true })).toThrow("UPSTREAM_INVALID");
    expect(() => preview(ask, { field: "desk" })).toThrow("NO_EVIDENCE");
    expect(() => preview(ask, { question: "인터넷 2만 원이 맞나요?" })).toThrow("NEEDS_REVIEW");
    expect(() => preview(ask, { question: "인터넷 있나요? 싼가요?" })).toThrow("NEEDS_REVIEW");
  });
  it("단위·범위·금액·근거가 불일치한 답을 거절한다", () => {
    expect(() => preview(search, { rentKrw: 50 })).toThrow("NO_EVIDENCE");
    expect(() => preview(search, { issue: "unit" })).toThrow("NEEDS_REVIEW");
    expect(() =>
      preview(week, { blocks: [{ ...week.expectedPreview.draft.blocks[0], weekday: 0 }] }),
    ).toThrow();
    expect(() => preview(extra, { frequency: "once" })).toThrow("NEEDS_REVIEW");
    expect(() => preview(extra, { amountKrw: 200000 })).toThrow("NO_EVIDENCE");
    expect(() => preview(extra, { excerpt: "인터넷 월 2만원" })).toThrow("NO_EVIDENCE");
    expect(() => preview(desk, { scope: "room" })).toThrow("NEEDS_REVIEW");
    expect(() => preview(correction, { amountKrw: 0 })).toThrow();
    expect(() =>
      preview(correction, {
        excerpt: "인터넷이 월 2만 원",
        claim: "priced",
        amountKrw: 20000,
        scope: "room",
        frequency: "month",
      }),
    ).toThrow("NEEDS_REVIEW");
  });
  it("예산 항목을 뒤집거나 없는 필수 조건을 추가하면 중지", () => {
    const ex = structuredClone(search);
    ex.browserRequest.source.text = "보증금 500만 원에 월세 50만 원";
    expect(() =>
      preview(ex, {
        depositKrw: 500000,
        rentKrw: 5000000,
        restMinutes: null,
        evidence: [
          { field: "deposit", excerpt: "50만 원" },
          { field: "rent", excerpt: "500만 원" },
        ],
      }),
    ).toThrow("NO_EVIDENCE");
    expect(() => preview(search, { window: "required" })).toThrow("NO_EVIDENCE");
    ex.browserRequest.source.text = "월세는 50만 원 말고 40만 원까지";
    expect(() =>
      preview(ex, {
        depositKrw: null,
        restMinutes: null,
        evidence: [{ field: "rent", excerpt: "월세는 50만 원" }],
      }),
    ).toThrow("NEEDS_REVIEW");
  });
  it("문장의 요일과 시작·종료 시각을 한 쌍으로 대조한다", () => {
    const ex = structuredClone(week);
    const b = {
      kind: "class",
      weekday: 3,
      startMin: 610,
      endMin: 780,
      nextDay: false,
      evidence: "수요일 10:10~13:00",
    };
    ex.browserRequest.source = { kind: "text", text: "목요일에 수업 있어요." };
    expect(() => preview(ex, { blocks: [b] })).toThrow("NO_EVIDENCE");
    ex.browserRequest.source.text =
      "수요일 수업 10:10~13:00, 14:10~16:00. 목요일은 교내 근로 18:00~21:30.";
    expect(() => preview(ex, { blocks: [b, { ...b, startMin: 850, endMin: 960 }] })).not.toThrow();
    expect(() => preview(ex, { blocks: [{ ...b, endMin: 960 }] })).toThrow("NO_EVIDENCE");
    expect(() => preview(ex, { blocks: [{ ...b, weekday: 4 }] })).toThrow("NO_EVIDENCE");
    ex.browserRequest.source.text = "수요일 오전 10시 10분부터 오후 1시까지 수업.";
    expect(() => preview(ex, { blocks: [b] })).not.toThrow();
  });
  it("일부 요금이나 한시 혜택은 연중 인터넷 가격으로 확정하지 않는다", () => {
    for (const excerpt of [
      "인터넷은 공유기 대여료만 포함입니다.",
      "인터넷은 신청하신 분만 포함됩니다.",
      "인터넷은 관리비에 포함됩니다만 다음 달부터는 개인 부담입니다.",
    ]) {
      const ex = structuredClone(correction);
      ex.browserRequest.source.text = excerpt;
      expect(() => preview(ex, { excerpt })).toThrow("NEEDS_REVIEW");
    }
    const ex = structuredClone(extra);
    for (const excerpt of [
      "방 전체 인터넷은 월 2만 원(한 달만)입니다.",
      "방 전체 인터넷 설치비는 이번 달 월 2만 원입니다.",
      "방 전체 인터넷은 월 2만 원에서 할인됩니다.",
      "이 방 전체 인터넷 비용은 개통한 달에만 월 2만 원입니다.",
      "이 방 전체 인터넷 이용료는 월 2만 원이었고 지금은 더 올랐어요.",
      "이 방 전체 인터넷 이용료는 월 2만 원부터입니다.",
      "이 방 전체 인터넷 비용은 월 2만 원 정도로 들었어요.",
    ]) {
      ex.browserRequest.source.text = excerpt;
      expect(() => preview(ex, { excerpt })).toThrow("NEEDS_REVIEW");
    }
  });
  it("문장에서 유리한 부분만 뽑은 금액과 무상 제공은 보류한다", () => {
    const ex = structuredClone(extra);
    const excerpt = "이 방 전체 인터넷 이용료는 월 2만 원";
    ex.browserRequest.source.text = excerpt + "부터라고 들었어요.";
    expect(() => preview(ex, { excerpt })).toThrow("NEEDS_REVIEW");
    for (const text of [
      "네, 관리비에 인터넷 요금도 포함되어 있어요.",
      "인터넷 요금은 매달 관리비에 포함됩니다.",
    ]) {
      const included = structuredClone(correction);
      included.browserRequest.source.text = text;
      expect(preview(included, { excerpt: text }).draft).toMatchObject({ claim: "included" });
    }
  });
  it("인터넷 비용과 책상 혜택이 명확한 자연스러운 문장만 금액으로 제안한다", () => {
    for (const [fixture, text, expected] of [
      [correction, "관리비에 인터넷 비용까지 다 포함돼 있어요.", 0],
      [correction, "관리비에 와이파이 이용료도 모두 포함됩니다.", 0],
      [extra, "매월 방 전체 인터넷 요금으로 2만 원을 내시면 돼요.", 20000],
      [extra, "매달 한 호실 전체의 와이파이 요금으로 20,000원을 납부해요.", 20000],
    ] as const) {
      const ex = structuredClone(fixture);
      ex.browserRequest.source.text = text;
      const p = preview(ex, { excerpt: text });
      if (p.task !== "answer") throw Error();
      expect(costPatch("internet", p.draft), text).toEqual({ internet: expected });
    }
    for (const [fixture, text] of [
      [correction, "관리비에 와이파이 비용의 일부까지 포함돼 있어요."],
      [correction, "인터넷은 관리비에 포함됩니다. 다만 별도 추가요금이 있어요."],
      [extra, "매월 방 전체 인터넷 이용료는 최대 2만원입니다."],
      [extra, "이 방 전체 인터넷 요금은 월 2만원일 것 같아요."],
      [desk, "제가 책상 조립비로 6만 원을 내고 직접 구매합니다."],
    ] as const) {
      const ex = structuredClone(fixture);
      ex.browserRequest.source.text = text;
      expect(() => preview(ex, { excerpt: text }), text).toThrow("NEEDS_REVIEW");
    }
    const ex = structuredClone(correction);
    ex.browserRequest.source.text = "이번 행사 당첨자 안내입니다. 인터넷은 관리비에 포함돼요.";
    expect(() => preview(ex, { excerpt: "인터넷은 관리비에 포함돼요." })).toThrow("NEEDS_REVIEW");
  });
  it("무상으로 확인된 책상만 비용 0원 후보", () => {
    const check = (excerpt: string) => {
      const ex = structuredClone(desk);
      ex.browserRequest.source.text = excerpt;
      return preview(ex, {
        excerpt,
        claim: "provided",
        amountKrw: null,
        frequency: "unknown",
        scope: "unknown",
      });
    };
    for (const raw of [
      "책상은 제공됩니다.",
      "책상 조립만 무료로 제공됩니다.",
      "책상은 무상으로 제공될지 몰라요.",
      "계약하는 분 중 두 분은 책상을 공짜로 쓰셔도 됩니다.",
      "책상 대신 의자를 무료로 제공해요.",
      "입주자 책상은 선착순으로 무료 제공됩니다.",
      "예전에는 책상을 무상으로 제공했어요.",
      "입주자 책상은 월 5천 원에 제공됩니다.",
      "책상은 1개월 동안만 무료 제공됩니다.",
    ])
      expect(() => check(raw)).toThrow("NEEDS_REVIEW");
    for (const text of [
      "입주자 책상은 무료로 제공됩니다.",
      "계약하는 분 누구든 책상은 공짜로 쓰셔도 됩니다.",
      "세입자라면 누구나 책상을 무료로 이용하셔도 돼요.",
    ]) {
      const p = check(text);
      if (p.task !== "answer") throw Error();
      expect(costPatch("desk", p.draft), text).toEqual({ desk: 0 });
    }
  });
  it("연결 조사로 이어지는 도로명과 학번을 송신 전에 차단", async () => {
    for (const text of ["가상로 123에서 통학해요. 보증금 500만 원", "제 학번은 209912345입니다."]) {
      const ex = structuredClone(search);
      ex.browserRequest.source.text = text;
      await expect(providerBody(ex.browserRequest)).rejects.toThrow("INVALID_INPUT");
    }
  });
  it("방 전체 월 관리비와 실비 정산, 특정 월의 할인 금액을 구분한다", () => {
    const ex = structuredClone(extra);
    ex.browserRequest.focus = "bills";
    const bills = (text: string, amountKrw: number) => {
      ex.browserRequest.source.text = text;
      return preview(ex, {
        field: "bills",
        excerpt: text,
        amountKrw,
        claim: "priced",
        frequency: "month",
        scope: "room",
      });
    };
    expect(bills("호실 전체 관리비는 월 6만 3천 원입니다.", 63000).draft).toMatchObject({
      amountKrw: 63000,
    });
    expect(() => bills("방 전체 관리비는 월 5만 원에 수도 요금은 실비 정산입니다.", 50000)).toThrow(
      "NEEDS_REVIEW",
    );
    expect(() => bills("방 전체 관리비는 3월만 4만 원이에요.", 40000)).toThrow("NEEDS_REVIEW");
    expect(() =>
      bills("방 전체 관리비는 매월 4만 원이고 난방비는 사용량에 따라 내요.", 40000),
    ).toThrow("NEEDS_REVIEW");
  });
  it("예산 숫자만 인용하면 바로 앞의 원문 대상만 복원하며 뒤바뀐 비용은 거절한다", () => {
    const ex = structuredClone(search);
    ex.browserRequest.source.text =
      "보증금은 최대 350만 원, 월세만 48만 원 이하. 통학 편도 40분 이내가 필수야.";
    const props = {
      depositKrw: 3500000,
      rentKrw: 480000,
      restMinutes: null,
      doorMinutes: 40,
      doorPriority: "required",
      evidence: [
        { field: "deposit", excerpt: "350만 원" },
        { field: "rent", excerpt: "48만 원" },
        { field: "doorMinutes", excerpt: "40분" },
      ],
    };
    expect(preview(ex, props).draft).toMatchObject({
      evidence: [
        { excerpt: "보증금은 최대 350만 원" },
        { excerpt: "월세만 48만 원" },
        { excerpt: "통학 편도 40분" },
      ],
    });
    expect(() => preview(ex, { ...props, depositKrw: 480000, rentKrw: 3500000 })).toThrow(
      "NO_EVIDENCE",
    );
  });
  it("하루 왕복은 한 사람의 총액 확인을 요구하고 주간·다인 합계는 제외한다", () => {
    const ex = structuredClone(extra);
    ex.browserRequest.focus = "travel";
    const fare = (text: string, amountKrw: number) => {
      ex.browserRequest.source.text = text;
      return preview(ex, {
        field: "travel",
        excerpt: text,
        amountKrw,
        claim: "priced",
        frequency: "roundTrip",
        scope: "unknown",
        issue: "scope",
      });
    };
    expect(fare("하루 왕복 교통비는 4,800원입니다.", 4800).draft).toMatchObject({
      issue: "none",
      scope: "unknown",
    });
    expect(() => fare("주 3일 왕복 교통비가 모두 15,900원이에요.", 15900)).toThrow();
    expect(() =>
      fare("하루 왕복 버스비 6,000원은 어른과 아이 둘 다 합친 금액입니다.", 6000),
    ).toThrow();
  });
  it("모호한 예산은 월세 단독으로 확정하지 않는다", () => {
    const ex = structuredClone(search);
    ex.browserRequest.source.text = "관리비 포함 월 50만 원";
    const r = preview(ex, {
      depositKrw: null,
      restMinutes: null,
      evidence: [{ field: "rent", excerpt: "월 50만 원" }],
    });
    expect(r.draft).toMatchObject({ basis: "unknown" });
  });
  it("일반 답변을 정정이라고 오인하지 않고 실제 번복은 원문에서 확인한다", () => {
    for (const ex of [extra, desk])
      expect(preview(ex, { correction: true }).draft).toMatchObject({ correction: false });
    expect(preview(correction, { correction: false }).draft).toMatchObject({ correction: true });
  });
  it("정정 이후 명시적 포함만 추가액 0원 후보", () => {
    const included = preview(correction, { issue: "unit", excerpt: "인터넷은 관리비에 포함돼요." });
    if (included.task !== "answer") throw Error();
    expect(costPatch("internet", included.draft)).toEqual({ internet: 0 });
    const ex = structuredClone(correction);
    ex.browserRequest.source.text = "인터넷은 관리비에 포함되지 않아요.";
    expect(() => preview(ex, { excerpt: "인터넷은 관리비에 포함" })).toThrow("NEEDS_REVIEW");
  });
  it("잘라 낸 부정이나 예상과 할증을 확정 금액으로 읽지 않는다", () => {
    for (const [raw, excerpt] of [
      ["인터넷은 관리비에 포함 안 돼요.", "인터넷은 관리비에 포함"],
      ["인터넷은 관리비에 미 포함이에요.", "인터넷은 관리비에 미 포함이에요."],
      ["인터넷은 관리비에 포함돼요. 다만 따로 내는 돈도 있어요.", "인터넷은 관리비에 포함돼요."],
      ["작년에는 인터넷이 포함됐어요.", "작년에는 인터넷이 포함됐어요."],
    ]) {
      const ex = structuredClone(correction);
      ex.browserRequest.source.text = raw;
      expect(() => preview(ex, { excerpt })).toThrow("NEEDS_REVIEW");
    }
    const ex = structuredClone(extra);
    ex.browserRequest.focus = "travel";
    ex.browserRequest.source.text = "왕복 택시 할증만 2만 원이에요.";
    expect(() =>
      preview(ex, {
        field: "travel",
        frequency: "roundTrip",
        scope: "person",
        excerpt: ex.browserRequest.source.text,
      }),
    ).toThrow("NEEDS_REVIEW");
    const excluded = structuredClone(desk);
    excluded.browserRequest.source.text = "책상은 미제공입니다.";
    expect(() =>
      preview(excluded, {
        claim: "provided",
        amountKrw: null,
        excerpt: excluded.browserRequest.source.text,
      }),
    ).toThrow("NEEDS_REVIEW");
  });
  it("복합 금액과 시간을 원·분으로 대조하고 잘못 읽은 일부 자릿수는 거절", () => {
    const ex = structuredClone(extra);
    for (const q of ["2만 5천 원", "2만 5,000원", "2.5만 원"]) {
      const excerpt = "방 전체 인터넷은 월 " + q + "이에요.";
      ex.browserRequest.source.text = excerpt;
      expect(preview(ex, { amountKrw: 25000, excerpt }).draft).toMatchObject({ amountKrw: 25000 });
      expect(() => preview(ex, { amountKrw: 5000, excerpt })).toThrow("NO_EVIDENCE");
    }
    const s = structuredClone(search);
    s.browserRequest.source.text = "집에서 1시간 30분 쉬고 싶어요.";
    const params = {
      depositKrw: null,
      rentKrw: null,
      restMinutes: 90,
      evidence: [{ field: "restMinutes", excerpt: "1시간 30분" }],
    };
    expect(preview(s, params).draft).toMatchObject({ restMinutes: 90 });
    expect(() => preview(s, { ...params, restMinutes: 30 })).toThrow("NO_EVIDENCE");
    expect(() =>
      preview(s, {
        ...params,
        restMinutes: 30,
        evidence: [{ field: "restMinutes", excerpt: "30분" }],
      }),
    ).toThrow("NO_EVIDENCE");
    s.browserRequest.source.text = "보증금 1,500만 원까지";
    expect(() =>
      preview(s, {
        ...params,
        restMinutes: null,
        depositKrw: 5000000,
        evidence: [{ field: "deposit", excerpt: "500만 원" }],
      }),
    ).toThrow("NO_EVIDENCE");
  });
  it("WebRTC는 허용한 이벤트만, voice 모드에는 영상 없음", () => {
    const base: VisitRequest = {
      requestId: "test_visit_001",
      focus: "internet",
      mode: "voice",
      offerSdp: "v=0\r\nm=audio 9 TCP 0\r\nm=application 9 UDP 0",
    };
    const config = liveBody(base);
    expect(config.session.model).toBe("gpt-live-1.2");
    expect(config.session.store).toBe(false);
    expect(config.session.client.data_channel.allowed_client_events).toEqual([
      "session.close",
      "session.thinking.append",
    ]);
    const sdp = base.offerSdp + "\r\nm=video 9 UDP 1\r\na=sendonly\r\na=rtpmap:1 H264/90000\r\n";
    expect(() => liveBody({ ...base, offerSdp: sdp })).toThrow("MEDIA_UNSUPPORTED");
    expect(() => liveBody({ ...base, mode: "cameraReady" })).toThrow("MEDIA_UNSUPPORTED");
    expect(liveBody({ ...base, mode: "cameraReady", offerSdp: sdp }).transport.sdp).toBe(sdp);
  });
});
