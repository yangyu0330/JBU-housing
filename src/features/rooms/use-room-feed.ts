import { useEffect, useState } from "react";
import { favoritesKey as storageKey } from "@/lib/device-data";
import { isRecent, maxStaleMs, postId, roomFeed, type RoomFeed } from "@/lib/room-posts";

type State = { feed?: RoomFeed; observedAt?: number; loading: boolean; error?: boolean };
const interval = 15 * 60 * 1000;

export function useRoomFeed(enabled = true) {
  const [state, setState] = useState<State>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let checked = 0;
    let busy = false;
    async function load() {
      const { signal } = controller;
      if (busy || signal.aborted || Date.now() - checked < interval) return;
      busy = true;
      checked = Date.now();
      try {
        const response = await fetch("/api/room-posts", {
          cache: "no-store",
          signal: AbortSignal.any([signal, AbortSignal.timeout(22000)]),
        });
        if (!response.ok) throw new Error("board");
        const feed = roomFeed.parse(await response.json());
        const now = Date.now();
        if (
          now - Date.parse(feed.checkedAt) >= maxStaleMs ||
          Date.parse(feed.checkedAt) > now + 60000
        )
          throw new Error("outdated");
        feed.posts = feed.posts.filter((post) => isRecent(post.posted, now));
        if (!signal.aborted) setState({ loading: false, feed, observedAt: now });
      } catch {
        if (!signal.aborted) {
          const now = Date.now();
          setState((previous) => {
            const { feed } = previous;
            return feed && now - Date.parse(feed.checkedAt) < maxStaleMs
              ? {
                  loading: false,
                  observedAt: now,
                  feed: {
                    ...feed,
                    stale: true,
                    posts: feed.posts.filter((p) => isRecent(p.posted, now)),
                  },
                }
              : { loading: false, error: true };
          });
        }
      } finally {
        busy = false;
      }
    }
    const refresh = () => {
      if (!document.hidden) void load();
    };
    queueMicrotask(() => {
      void load();
    });
    const timer = setInterval(refresh, interval);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [attempt, enabled]);
  return {
    ...state,
    retry: () => {
      setState((prev) => ({ ...prev, loading: true, error: false }));
      setAttempt((n) => n + 1);
    },
  };
}

function storedIds(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return postId.array().max(100).parse(raw);
  } catch {
    return [];
  }
}

export function useFavoritePosts() {
  const [ids, setIds] = useState(storedIds);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (!event.key || event.key === storageKey) setIds(storedIds());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function save(next: string[]) {
    setIds(next);
    try {
      if (next.length) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return { ids, failed, save };
}
