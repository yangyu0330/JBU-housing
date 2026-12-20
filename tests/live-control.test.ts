import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WebSocket } from "undici";
import { monitor } from "@/server/ai/live-control";
import { visitStop } from "@/lib/ai";
import { capabilities, stopRequest } from "@/server/ai/gateway";

class Link {
  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => {
    this.readyState = 3;
    this.onclose?.();
  });
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  emit(type: string, seconds?: number) {
    this.onmessage?.({ data: JSON.stringify({ type, usage: { seconds } }) });
  }
}
function harness(stopOnly = false) {
  const abort = new AbortController();
  const links: Link[] = [];
  const onFinish = vi.fn();
  const handle = monitor({
    providerId: "synthetic",
    key: "fixture",
    signal: abort.signal,
    stopOnly,
    deadline: Date.now() + 180000,
    onFinish,
    connect: () => {
      const link = new Link();
      links.push(link);
      return link as unknown as WebSocket;
    },
  });
  return { ...handle, abort, links, onFinish };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  Reflect.deleteProperty(globalThis, "__jbuAiLimits");
});
const close = JSON.stringify({ type: "session.close" });
describe("서버의 실시간 안내 종료", () => {
  it("30초에 제어선만 끊겨도 새 연결이 최초 180초 시한에 종료한다", async () => {
    const h = harness();
    h.links[0].open();
    expect(await h.attached).toBe(true);
    vi.advanceTimersByTime(30000);
    h.links[0].close();
    expect(console.warn).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(300);
    h.links[1].open();
    vi.advanceTimersByTime(149699);
    expect(h.links[1].send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(h.links[1].send).toHaveBeenCalledWith(close);
    expect(h.links[1].close).not.toHaveBeenCalled();
    h.links[1].emit("session.closed", 179.9);
    expect(h.onFinish).toHaveBeenCalledExactlyOnceWith(true, 179.9);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("원격 종료 전에는 신호를 한 번만 보내고 누적 사용량을 합산하지 않는다", async () => {
    const h = harness();
    const s = h.links[0];
    s.open();
    s.emit("session.usage.updated", 179);
    s.emit("session.usage.updated", 170);
    expect(s.send).not.toHaveBeenCalled();
    s.emit("session.usage.updated", 180);
    s.emit("session.usage.updated", 180);
    h.stop();
    expect(s.send).toHaveBeenCalledExactlyOnceWith(close);
    s.emit("session.closed", 180.01);
    expect(h.onFinish).toHaveBeenCalledExactlyOnceWith(true, 180.01);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("시작 취소 뒤에 제어선이 늦게 열리면 즉시 종료를 요청한다", async () => {
    const h = harness();
    h.abort.abort();
    expect(await h.attached).toBe(false);
    h.links[0].open();
    expect(h.links[0].send).toHaveBeenCalledWith(close);
    h.links[0].emit("session.closed", 0);
    expect(h.onFinish).toHaveBeenCalledWith(true, 0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("통화가 먼저 종료되면 재접속 없이 전부 정리한다", () => {
    const h = harness();
    h.links[0].open();
    h.links[0].emit("session.closed", 10.2);
    vi.advanceTimersByTime(190000);
    expect(h.links).toHaveLength(1);
    expect(h.links[0].send).not.toHaveBeenCalled();
    expect(h.onFinish).toHaveBeenCalledWith(true, 10.2);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("시작 단계에서 응답이 없어도 시한을 지키며 미확인을 성공으로 기록하지 않는다", async () => {
    const h = harness();
    vi.advanceTimersByTime(6000);
    expect(await h.attached).toBe(false);
    vi.advanceTimersByTime(100000);
    expect(h.onFinish).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
    const count = h.links.length;
    vi.advanceTimersByTime(110000);
    expect(h.links.length).toBeGreaterThan(count);
    expect(h.onFinish).toHaveBeenCalledExactlyOnceWith(false, null);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("재기동 후 마감된 통화는 연결 즉시 닫고 종료 응답 유실 시 다시 시도한다", async () => {
    const h = harness(true);
    expect(await h.attached).toBe(false);
    h.links[0].open();
    expect(h.links[0].send).toHaveBeenCalledWith(close);
    vi.advanceTimersByTime(4300);
    h.links[1].open();
    expect(h.links[1].send).toHaveBeenCalledWith(close);
    h.links[1].emit("session.closed", 9);
    expect(h.onFinish).toHaveBeenCalledExactlyOnceWith(true, 9);
    expect(vi.getTimerCount()).toBe(0);
  });
});
it("과금 중지 중에도 검증된 세션은 자신의 요청 ID만 종료할 수 있다", async () => {
  vi.stubEnv("OPENAI_API_KEY", "fixture");
  const origin = "http://localhost";
  const c = capabilities(new Request(origin));
  const cookie = c.headers.get("set-cookie")!.split(";")[0],
    csrf = c.headers.get("x-jbu-csrf")!;
  vi.stubEnv("OPENAI_API_KEY", "");
  const fn = vi.fn(async () => {});
  const body = { requestId: "synthetic_request_id" };
  const stop = (token = csrf, extra = {}) =>
    stopRequest(
      new Request(origin + "/api/ai/visits/stop", {
        method: "POST",
        headers: { origin, cookie, "content-type": "application/json", "x-jbu-csrf": token },
        body: JSON.stringify({ ...body, ...extra }),
      }),
      visitStop,
      fn,
    );
  expect((await stop("bad")).status).toBe(403);
  expect((await stop(csrf, { providerId: "not-accepted" })).status).toBe(400);
  const result = await stop();
  expect(result.status).toBe(202);
  expect(await result.json()).toEqual({ requested: true });
  expect(fn).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ shared: false }),
    body.requestId,
  );
});
