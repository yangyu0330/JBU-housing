import { errorMessages, type Focus } from "@/lib/ai";
import { offerVisit, type Access } from "./use-ai";

type Listener = {
  ready: (limit: number, video: boolean) => void;
  error: (message: string) => void;
  closed: () => void;
  camera: (on: boolean) => void;
  transcript: (student: boolean, delta: string) => void;
  tick: (seconds: number) => void;
};

// The stream belongs to one visible visit and one question. A late permission
// grant must stop its own track if the user already left this view.
export function liveVisit(
  access: Access,
  focus: Focus,
  audio: HTMLAudioElement,
  video: HTMLVideoElement,
  fn: Listener,
) {
  const pc = new RTCPeerConnection();
  const dc = pc.createDataChannel("oai-events");
  const controller = new AbortController();
  let mic: MediaStreamTrack | undefined, cam: MediaStreamTrack | undefined;
  let transceiver: RTCRtpTransceiver | undefined;
  let visitId: string | undefined;
  let released = false;
  function stopOnServer() {
    if (!visitId) return;
    // A lost data channel cannot carry session.close. This small same-origin
    // request may finish during pagehide. The server deadline stays independent.
    const body = JSON.stringify({ requestId: visitId });
    visitId = undefined;
    void fetch("/api/ai/visits/stop", {
      method: "POST",
      headers: { "content-type": "application/json", "x-jbu-csrf": access.csrf },
      body,
      credentials: "same-origin",
      keepalive: true,
      cache: "no-store",
      redirect: "error",
    }).catch(() => {});
  }
  let ended = false,
    ready = false,
    cameraGeneration = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let opening: ReturnType<typeof setTimeout> | undefined;
  let hardClose: ReturnType<typeof setTimeout> | undefined;
  let seconds = 0,
    reported = 0;
  function shareStatus(visible: boolean) {
    if (dc.readyState === "open" && ready && !ended)
      dc.send(
        JSON.stringify({
          type: "session.thinking.append",
          delegation_id: null,
          event_id: crypto.randomUUID(),
          content: visible
            ? "학생이 지금 카메라를 공유하기 시작했다."
            : "카메라가 꺼졌다. 이전 장면을 현재 상태로 해석하지 마라.",
        }),
      );
  }
  function detach() {
    ++cameraGeneration;
    cam?.stop();
    cam = undefined;
    video.srcObject = null;
    if (transceiver) void transceiver.sender.replaceTrack(null).catch(() => {});
    if (!ended) {
      fn.camera(false);
      shareStatus(false);
    }
  }
  function release() {
    if (released) return;
    released = true;
    clearTimeout(hardClose);
    dc.onmessage = null;
    dc.onclose = null;
    pc.onconnectionstatechange = null;
    pc.ontrack = null;
    dc.close();
    pc.close();
  }
  function stop(message = "", remote = false) {
    if (ended) return;
    ended = true;
    ready = false;
    clearTimeout(opening);
    clearInterval(timer);
    controller.abort();
    mic?.stop();
    detach();
    audio.pause();
    audio.srcObject = null;
    if (!remote && dc.readyState === "open") {
      hardClose = setTimeout(release, 2500);
      try {
        dc.send(JSON.stringify({ type: "session.close" }));
      } catch {
        release();
      }
    } else release();
    if (!remote) stopOnServer();
    fn.closed();
    if (message) fn.error(message);
  }
  function onMessage(e: MessageEvent) {
    if (typeof e.data !== "string" || e.data.length > 64000) return;
    let msg;
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    if (!msg) return;
    if (msg.type === "session.closed") {
      if (ended) release();
      else stop("", true);
      return;
    }
    if (ended) return;
    if (msg.type === "error") {
      stop(errorMessages.UNAVAILABLE);
      return;
    }
    if (msg.type === "session.started" && !ready) {
      clearTimeout(opening);
      ready = true;
      const at = Date.now();
      fn.ready(seconds, !!transceiver);
      timer = setInterval(() => {
        const left = seconds - Math.max(reported, Math.floor((Date.now() - at) / 1000));
        if (left <= 0) stop();
        else fn.tick(left);
      }, 500);
    }
    if (msg.type === "session.usage.updated" && Number.isFinite(msg.usage?.seconds)) {
      reported = Math.max(reported, Math.floor(msg.usage.seconds));
    }
    if (
      typeof msg.delta === "string" &&
      ["session.input_transcript.delta", "session.output_transcript.delta"].includes(msg.type)
    ) {
      fn.transcript(msg.type === "session.input_transcript.delta", msg.delta);
    }
  }
  dc.onmessage = onMessage;
  dc.onclose = () => {
    if (!ended) stop(errorMessages.UNAVAILABLE);
    else release();
  };
  pc.ontrack = (e) => {
    if (ended || e.track.kind !== "audio") return;
    audio.srcObject = e.streams[0] ?? new MediaStream([e.track]);
    void audio.play().catch(() => {
      if (!ended) fn.error("소리가 안 들리면 재생 버튼을 눌러 주세요.");
    });
  };
  pc.onconnectionstatechange = () => {
    if (!ended && ["failed", "closed", "disconnected"].includes(pc.connectionState))
      stop("연결이 끊겨 마이크와 카메라를 껐어요.");
  };
  async function start() {
    opening = setTimeout(
      () => stop("연결이 지연되어 기기를 껐어요. 다시 시작하거나 직접 적어 주세요."),
      30000,
    );
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (ended) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      [mic] = stream.getAudioTracks();
      mic.addEventListener("ended", () => stop("마이크 사용이 중단됐어요."), { once: true });
      pc.addTrack(mic, stream);
      if (access.flags.liveCamera) {
        const supports =
          typeof RTCRtpSender !== "undefined" &&
          typeof pc.addTransceiver === "function" &&
          RTCRtpSender.getCapabilities?.("video")?.codecs.some(
            (c) => c.mimeType.toLowerCase() === "video/h264",
          );
        if (supports) transceiver = pc.addTransceiver("video", { direction: "sendonly" });
      }
      const offer = await pc.createOffer();
      if (ended) return;
      await pc.setLocalDescription(offer);
      if (ended || !offer.sdp) return;
      const result = await offerVisit(
        access,
        { focus, mode: transceiver ? "cameraReady" : "voice", offerSdp: offer.sdp },
        controller.signal,
      );
      visitId = result.requestId;
      if (ended) {
        stopOnServer();
        return;
      }
      seconds = Math.min(result.maxSeconds, access.flags.maxVisitSeconds);
      await pc.setRemoteDescription({ type: "answer", sdp: result.answerSdp });
    } catch (e) {
      if (ended) return;
      const blocked =
        e instanceof DOMException &&
        ["NotAllowedError", "NotFoundError", "NotReadableError"].includes(e.name);
      stop(
        blocked
          ? "마이크를 열지 못했어요. 권한을 확인하거나 아래에 직접 입력하세요."
          : e instanceof Error && Object.values<string>(errorMessages).includes(e.message)
            ? e.message
            : errorMessages.UNAVAILABLE,
      );
    }
  }
  async function camera() {
    if (ended || !ready) return;
    if (cam) {
      detach();
      return;
    }
    if (!transceiver) {
      fn.error("이 브라우저의 영상 형식을 지원하지 않아 음성으로 계속해요.");
      return;
    }
    const generation = ++cameraGeneration;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      const [track] = stream.getVideoTracks();
      if (ended || generation !== cameraGeneration) {
        track.stop();
        return;
      }
      cam = track;
      await transceiver.sender.replaceTrack(track);
      if (ended || generation !== cameraGeneration || cam !== track) {
        track.stop();
        return;
      }
      if (track.readyState === "ended") {
        detach();
        return;
      }
      track.addEventListener(
        "ended",
        () => {
          if (cam === track) detach();
        },
        { once: true },
      );
      video.srcObject = stream;
      void video.play().catch(() => {});
      fn.camera(true);
      shareStatus(true);
    } catch {
      if (!ended && generation === cameraGeneration) {
        detach();
        fn.error("카메라를 열 수 없어요. 음성으로 계속할 수 있어요.");
      }
    }
  }
  return { start, stop, camera, cancelCamera: detach };
}
