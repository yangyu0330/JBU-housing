import { afterEach, describe, expect, it, vi } from "vitest";
import { readJson } from "@/server/limited-json";
import { POST as places } from "@/app/api/places/route";
import { POST as listings } from "@/app/api/listings/import/route";
import { POST as drafts } from "@/app/api/ai/drafts/route";
import { GET as session } from "@/app/api/ai/capabilities/route";

const origin = "http://localhost";
const encode = (s: string) => new TextEncoder().encode(s);
const stream = (chunks: Uint8Array[], stall = false, onCancel = () => {}) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const bytes of chunks) controller.enqueue(bytes);
      if (!stall) controller.close();
    },
    cancel: onCancel,
  });
function input(
  body: ReadableStream<Uint8Array>,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
) {
  return new Request(origin + "/api/test", {
    method: "POST",
    body,
    duplex: "half",
    signal,
    headers: { origin, "content-type": "application/json", ...headers },
  } as RequestInit);
}
function ai() {
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  const flags = session(new Request(origin + "/api/ai/capabilities"));
  return {
    "x-jbu-csrf": flags.headers.get("x-jbu-csrf")!,
    cookie: flags.headers.get("set-cookie")!.split(";")[0],
  };
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(globalThis, "__jbuAiLimits");
});
describe("JSON 크기와 시간 제한", () => {
  it("UTF-8을 바이트로 세고 분할 문자를 보존한다", async () => {
    const bytes = encode('{"query":"가🌱"}');
    const body = input(stream(Array.from(bytes, (b) => Uint8Array.of(b))));
    await expect(readJson(body, bytes.length, body.signal)).resolves.toEqual({ query: "가🌱" });
    expect(body.body?.locked).toBe(false);
    const invalid = input(stream([Uint8Array.of(34, 255, 34)]));
    await expect(readJson(invalid, 3, invalid.signal)).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
  });
  it("헤더와 실제 크기를 각각 확인하고 취소가 끝나지 않아도 즉시 반응한다", async () => {
    const call = vi.fn();
    vi.stubGlobal("fetch", call);
    for (const [handler, max, headers] of [
      [places, 4096, {}],
      [listings, 56000, {}],
      [drafts, 1405000, ai()],
    ] as const) {
      const cancel = vi.fn(() => new Promise<void>(() => {}));
      const big = await handler(
        input(stream([], true, cancel), { ...headers, "content-length": String(max + 1) }),
      );
      expect(big.status).toBe(413);
      expect(cancel).toHaveBeenCalledOnce();
      const sent = await handler(
        input(stream([new Uint8Array(max), encode("1")], true), {
          ...headers,
          "content-length": "1",
        }),
      );
      expect(sent.status).toBe(413);
      const bad = await handler(input(stream([]), { ...headers, "content-length": "-1" }));
      expect(bad.status).toBe(400);
    }
    expect(call).not.toHaveBeenCalled();
  });
  it("전송이 멈추거나 연결이 끊긴 경우 외부 호출 없이 스트림을 해제한다", async () => {
    vi.useFakeTimers();
    const call = vi.fn();
    vi.stubGlobal("fetch", call);
    const pending = [
      places(input(stream([], true))),
      listings(input(stream([], true))),
      drafts(input(stream([], true), ai())),
    ];
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await Promise.all(pending)).map((r) => r.status)).toEqual([408, 408, 408]);
    const controller = new AbortController();
    const cancel = vi.fn();
    const body = input(stream([], true, cancel), {}, controller.signal);
    const result = places(body);
    controller.abort();
    expect((await result).status).toBe(408);
    expect(body.body?.locked).toBe(false);
    expect(cancel).toHaveBeenCalledOnce();
    expect(call).not.toHaveBeenCalled();
  });
  it("지원하지 않는 압축 형식과 너무 큰 제휴사 응답을 거절한다", async () => {
    vi.stubEnv("KAKAO_REST_API_KEY", "test-only");
    const call = vi.fn().mockResolvedValue(new Response(stream([new Uint8Array(2_000_001)])));
    vi.stubGlobal("fetch", call);
    const q = encode('{"query":"중부대"}');
    expect((await places(input(stream([q]), { "content-encoding": "gzip" }))).status).toBe(400);
    const res = await places(input(stream([q])));
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("UPSTREAM_INVALID");
    expect(call).toHaveBeenCalledOnce();
  });
});
