import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Mic, PhoneOff, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CheckField } from "@/components/ui/fields";
import { type Focus } from "@/lib/ai";
import { liveVisit } from "./live-client";
import type { Access } from "./use-ai";

export function LivePanel({
  access,
  focus,
  copy,
}: {
  access: Access;
  focus: Focus;
  copy: (value: string) => void;
}) {
  const player = useRef<HTMLAudioElement>(null),
    preview = useRef<HTMLVideoElement>(null);
  const handle = useRef<ReturnType<typeof liveVisit> | null>(null);
  const [status, set] = useState<"idle" | "opening" | "active">("idle");
  const [error, warn] = useState(""),
    [remaining, tick] = useState(0);
  const [camera, show] = useState(false),
    [waiting, pending] = useState(false);
  const [speech, hear] = useState(""),
    [response, reply] = useState(""),
    [consent, agree] = useState(false);
  const [canVideo, allow] = useState(false);
  const [videoReady, enableVideo] = useState(false);
  useEffect(() => {
    const stop = () => handle.current?.stop();
    const hide = () => {
      if (document.visibilityState === "hidden") stop();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    document.addEventListener("freeze", stop);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      document.removeEventListener("freeze", stop);
      const live = handle.current;
      handle.current = null;
      live?.stop();
    };
  }, []);
  if (!access.flags.liveVoice) return null;
  function start() {
    if (handle.current || !player.current || !preview.current || !consent) return;
    if (
      !window.isSecureContext ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof RTCPeerConnection === "undefined"
    ) {
      warn("HTTPS와 마이크를 지원하는 브라우저에서 시작해 주세요.");
      return;
    }
    set("opening");
    warn("");
    hear("");
    reply("");
    try {
      const live = liveVisit(access, focus, player.current, preview.current, {
        ready: (limit, supportsVideo) => {
          enableVideo(supportsVideo);
          set("active");
          tick(limit);
        },
        closed: () => {
          handle.current = null;
          set("idle");
          show(false);
          pending(false);
          agree(false);
          allow(false);
        },
        error: warn,
        tick,
        camera: show,
        transcript: (student, delta) => {
          if (student)
            hear((s) =>
              Array.from(s + delta)
                .slice(-800)
                .join(""),
            );
          else reply((s) => (s + delta).slice(-480));
        },
      });
      handle.current = live;
      void live.start();
    } catch {
      set("idle");
      warn("이 기기에서는 음성 연결이 어려워요. 아래에 직접 적어 주세요.");
    }
  }
  return (
    <section className="ai-live substack" aria-label="실시간 현장 안내">
      <audio ref={player} autoPlay />
      <video
        ref={preview}
        muted
        playsInline
        autoPlay
        hidden={!camera}
        aria-label="공유 중인 카메라 미리 보기"
      />
      {status === "idle" ? (
        <>
          <strong className="icon-text">
            <Mic />
            실시간 안내 · 최대 {Math.floor(access.flags.maxVisitSeconds / 60)}분
          </strong>
          <small>
            AI가 합성 음성으로 안내해요. 음성과 선택한 카메라 영상이 OpenAI로 전송돼요. 대화 중인
            분의 동의를 먼저 받고 얼굴·계약서·비밀번호는 비추지 마세요. 화면을 떠나면 종료돼요.
          </small>
          <CheckField checked={consent} onCheck={agree}>
            주변 동의를 확인했고 음성 전송에 동의해요.
          </CheckField>
          <Button onClick={start} disabled={!consent}>
            <Mic />
            음성 안내 시작
          </Button>
        </>
      ) : (
        <>
          <div className="row wrap-row">
            <strong role="status">
              {status === "opening" ? "마이크 연결 중…" : "음성 전송 중 · " + remaining + "초"}
            </strong>
            <Button size="sm" variant="danger" onClick={() => handle.current?.stop()}>
              <PhoneOff />
              종료
            </Button>
          </div>
          {status === "active" && (
            <>
              {access.flags.liveCamera && !videoReady && (
                <small>이 기기는 영상 형식이 맞지 않아 음성으로 안내해요.</small>
              )}
              {access.flags.liveCamera && videoReady && (
                <>
                  {!camera && (
                    <CheckField
                      checked={canVideo}
                      onCheck={(ok) => {
                        allow(ok);
                        if (!ok && waiting) handle.current?.cancelCamera();
                      }}
                    >
                      카메라 영상 공유에도 동의해요.
                    </CheckField>
                  )}
                  <Button
                    variant="outline"
                    disabled={waiting || (!camera && !canVideo)}
                    onClick={async () => {
                      const live = handle.current;
                      if (!live) return;
                      warn("");
                      pending(true);
                      await live.camera();
                      if (handle.current === live) {
                        pending(false);
                        allow(false);
                      }
                    }}
                  >
                    {camera ? (
                      <>
                        <CameraOff />
                        카메라 끄기
                      </>
                    ) : (
                      <>
                        <Camera />
                        {waiting ? "카메라 연결 중…" : "카메라 켜기"}
                      </>
                    )}
                  </Button>
                </>
              )}
              <small>
                “지금 이 방에서 뭘 확인하면 좋을까요?”라고 말해 보세요. 화면의 물건만으로 제공
                여부를 결정할 수 없어요.
              </small>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  void player.current
                    ?.play()
                    .then(() => warn(""))
                    .catch(() => warn("기기 재생 권한을 확인하세요."))
                }
              >
                <Volume2 />
                소리 재생
              </Button>
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {response && (
        <p>
          <b>AI 안내</b> {response}
        </p>
      )}
      {speech && (
        <div className="ai-review">
          <strong>현장 음성 기록 · 최근 800자를 직접 검토하세요</strong>
          <p>{speech}</p>
          {status === "idle" ? (
            <div className="actions">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  hear("");
                  reply("");
                }}
              >
                기록 지우기
              </Button>
              <Button size="sm" variant="secondary" onClick={() => copy(speech)}>
                답변 칸에 옮기기
              </Button>
            </div>
          ) : (
            <small>종료한 뒤 필요한 문장만 골라 요금을 검토할 수 있어요.</small>
          )}
        </div>
      )}
    </section>
  );
}
