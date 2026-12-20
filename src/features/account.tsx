"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const initial = { enabled: false, expires: 0 };
const Session = createContext(initial);
export const useSession = () => useContext(Session);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [session, set] = useState(initial);
  useEffect(() => {
    let active: AbortController | undefined;
    let timer: number | undefined;
    async function sync() {
      active?.abort();
      const current = (active = new AbortController());
      try {
        const res = await fetch("/api/auth/session", {
          cache: "no-store",
          signal: current.signal,
          redirect: "error",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (
          current.signal.aborted ||
          typeof data.enabled !== "boolean" ||
          !Number.isSafeInteger(data.expires)
        )
          return;
        set(data);
        window.clearTimeout(timer);
        if (data.expires)
          timer = window.setTimeout(
            () => {
              set({ enabled: true, expires: 0 });
              void sync();
            },
            Math.max(1000, data.expires - Date.now() + 500),
          );
      } catch {
        /* Direct input stays available offline. */
      }
    }
    const channel =
      typeof BroadcastChannel === "function" ? new BroadcastChannel("jbu-auth") : null;
    if (channel) channel.onmessage = sync;
    window.addEventListener("focus", sync);
    window.addEventListener("jbu-session", sync);
    window.addEventListener("pageshow", sync);
    void sync();
    return () => {
      active?.abort();
      window.clearTimeout(timer);
      channel?.close();
      window.removeEventListener("focus", sync);
      window.removeEventListener("jbu-session", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, []);
  return <Session value={session}>{children}</Session>;
}

export function AccountLink({ hint }: { hint?: string }) {
  const { enabled, expires } = useSession();
  const [error, setError] = useState(false);
  if (!enabled) return null;
  if (expires) {
    if (hint) return null;
    return (
      <button
        type="button"
        className="jbu-signout"
        onClick={async () => {
          try {
            const res = await fetch("/api/auth/session", {
              method: "POST",
              headers: { "X-JBU-Action": "logout" },
              redirect: "error",
            });
            if (!res.ok) throw Error();
            setError(false);
            window.dispatchEvent(new Event("jbu-session"));
            if (typeof BroadcastChannel === "function") {
              const channel = new BroadcastChannel("jbu-auth");
              channel.postMessage("refresh");
              channel.close();
            }
          } catch {
            setError(true);
          }
        }}
      >
        {error ? "로그아웃 재시도" : "로그아웃"}
      </button>
    );
  }
  const link = (
    <a
      className="jbu-login"
      href="/api/auth/kakao"
      target="_blank"
      rel="noopener"
      title="카카오 로그인 후 장소 검색, 교통 조회와 AI를 쓸 수 있어요"
    >
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path
          fill="currentColor"
          d="M9 1C4.36 1 .6 3.93.6 7.55c0 2.34 1.56 4.4 3.91 5.55l-.99 3.58c-.1.36.2.55.49.37l4.26-2.98.73.03c4.64 0 8.4-2.93 8.4-6.55S13.64 1 9 1Z"
        />
      </svg>
      카카오 로그인<span className="sr-only"> (새 창)</span>
    </a>
  );
  return hint ? (
    <div className="jbu-login-hint">
      <span>{hint}</span>
      {link}
    </div>
  ) : (
    link
  );
}
