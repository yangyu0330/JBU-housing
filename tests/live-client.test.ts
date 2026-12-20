import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveVisit } from "@/features/assist/live-client";
import type { Access } from "@/features/assist/use-ai";

const access: Access = {
  flags: { text: true, image: true, liveVoice: true, liveCamera: true, maxVisitSeconds: 180 },
  pending: false,
  csrf: "fake-authorized",
  refresh: vi.fn(),
};
function track() {
  const t = { stop: vi.fn(), addEventListener: vi.fn(), readyState: "live" };
  return {
    t,
    stream: { getAudioTracks: () => [t], getVideoTracks: () => [t], getTracks: () => [t] },
  };
}

function example() {
  const audio = { pause: vi.fn(), srcObject: null },
    video = { srcObject: null, play: async () => {} };
  const fn = {
    ready: vi.fn(),
    closed: vi.fn(),
    error: vi.fn(),
    camera: vi.fn(),
    tick: vi.fn(),
    transcript: vi.fn(),
  };
  const sender = { replaceTrack: vi.fn(async () => {}) };
  const dc = {
    readyState: "open",
    send: vi.fn(),
    close: vi.fn(),
    onclose: null as (() => void) | null,
    onmessage: null as null | ((e: { data: string }) => void),
  };
  const emit = (data: object) => dc.onmessage?.({ data: JSON.stringify(data) });
  const close = vi.fn();
  const mic = track(),
    cam = track();
  const hardware = vi.fn(async ({ video }: { video: boolean | object }) =>
    video ? cam.stream : mic.stream,
  );
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: hardware } });
  vi.stubGlobal("RTCRtpSender", {
    getCapabilities: () => ({ codecs: [{ mimeType: "video/H264" }] }),
  });
  vi.stubGlobal(
    "RTCPeerConnection",
    class {
      createDataChannel() {
        return dc;
      }
      addTransceiver() {
        return { sender };
      }
      addTrack() {}
      async createOffer() {
        return { sdp: "browser-synthetic" };
      }
      async setLocalDescription() {}
      async setRemoteDescription() {
        emit({ type: "session.started" });
      }
      close = close;
    },
  );
  const stopping = vi.fn();
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (_url === "/api/ai/visits/stop") {
      stopping(init);
      return Response.json({ requested: true }, { status: 202 });
    }
    const req = JSON.parse(String(init.body));
    return Response.json(
      { requestId: req.requestId, answerSdp: "mock-answer", maxSeconds: 180 },
      { status: 201 },
    );
  });
  const visit = liveVisit(
    access,
    "window",
    audio as unknown as HTMLAudioElement,
    video as unknown as HTMLVideoElement,
    fn,
  );
  return { visit, stopping, hardware, mic, cam, video, emit, dc, sender, close, fn };
}
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe("현장 안내와 장치 수명", () => {
  it("마이크 허용을 기다리다 종료하면 늦게 받은 스트림도 닫는다", async () => {
    const ex = example();
    const starting = ex.visit.start();
    ex.visit.stop();
    await starting;
    expect(ex.mic.t.stop).toHaveBeenCalledTimes(1);
    expect(ex.fn.ready).not.toHaveBeenCalled();
    expect(ex.fn.closed).toHaveBeenCalledTimes(1);
  });
  it("사용자가 영상 동의를 철회하면 뒤늦은 권한 승인으로 송신하지 않는다", async () => {
    const ex = example();
    await ex.visit.start();
    expect(ex.fn.ready).toHaveBeenCalledWith(180, true);
    expect(ex.hardware).toHaveBeenCalledTimes(1);
    expect(ex.hardware).toHaveBeenCalledWith({ audio: true, video: false });
    const opening = ex.visit.camera();
    ex.visit.cancelCamera();
    await opening;
    expect(ex.cam.t.stop).toHaveBeenCalledOnce();
    expect(ex.video.srcObject).toBeNull();
    expect(ex.sender.replaceTrack).not.toHaveBeenCalledWith(ex.cam.t);
    expect(ex.mic.t.stop).not.toHaveBeenCalled();
    ex.visit.stop();
  });
  it("3분 제한과 세션 종료 확인이 지연될 때도 두 트랙과 연결을 모두 정리한다", async () => {
    const ex = example();
    await ex.visit.start();
    await ex.visit.camera();
    expect(ex.sender.replaceTrack).toHaveBeenCalledWith(ex.cam.t);
    vi.advanceTimersByTime(179999);
    expect(ex.mic.t.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(ex.mic.t.stop).toHaveBeenCalledOnce();
    expect(ex.cam.t.stop).toHaveBeenCalledOnce();
    expect(ex.video.srcObject).toBeNull();
    expect(ex.dc.send).toHaveBeenCalledWith(JSON.stringify({ type: "session.close" }));
    ex.emit({ type: "session.output_transcript.delta", delta: "늦은 답" });
    expect(ex.fn.transcript).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2500);
    expect(ex.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("데이터 채널 유실 시 두 기기를 끄고 한 번만 별도 종료를 보낸다", async () => {
    const ex = example();
    await ex.visit.start();
    await ex.visit.camera();
    ex.dc.readyState = "closed";
    ex.dc.onclose?.();
    ex.visit.stop();
    expect(ex.mic.t.stop).toHaveBeenCalledOnce();
    expect(ex.cam.t.stop).toHaveBeenCalledOnce();
    expect(ex.stopping).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        method: "POST",
        keepalive: true,
        body: expect.stringMatching(/^\{"requestId":"[a-f0-9-]+"\}$/),
      }),
    );
    expect(ex.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("서버가 먼저 종료하면 종료 이벤트를 다시 보내지 않는다", async () => {
    const ex = example();
    await ex.visit.start();
    ex.emit({ type: "session.closed" });
    ex.visit.stop();
    expect(ex.dc.send).not.toHaveBeenCalled();
    expect(ex.stopping).not.toHaveBeenCalled();
    expect(ex.mic.t.stop).toHaveBeenCalledOnce();
    expect(ex.close).toHaveBeenCalledOnce();
    expect(ex.fn.closed).toHaveBeenCalledOnce();
  });
});
