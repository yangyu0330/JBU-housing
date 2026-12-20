import { useEffect, useState } from "react";
import { updateWatch, watchState, type AlertRules, type WatchState } from "@/lib/room-alerts";
import { useRoomFeed, useFavoritePosts } from "./use-room-feed";
import { useNotices, useRouteOffers } from "./use-public-data";

import { alertsKey as storageKey } from "@/lib/device-data";
function stored() {
  try {
    return watchState.safeParse(JSON.parse(localStorage.getItem(storageKey) ?? "null")).data;
  } catch {
    return undefined;
  }
}

export function useRoomAlerts(open: boolean) {
  const [watch, setWatch] = useState<WatchState>();
  const [failed, setFailed] = useState(false);
  const favorites = useFavoritePosts();
  const posts = useRoomFeed(open || !!watch);
  const notices = useNotices(open || !!watch?.rules.publicNotices);
  const offers = useRouteOffers(open || !!watch?.rules.routeOffers);
  const routes = offers.data?.stale ? undefined : offers.data?.providers;
  const feed = posts.feed;
  const calls = notices.data;
  function persist(next?: WatchState) {
    const normalized = next ? watchState.parse(next) : undefined;
    setWatch(normalized);
    try {
      if (normalized) localStorage.setItem(storageKey, JSON.stringify(normalized));
      else localStorage.removeItem(storageKey);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  useEffect(() => {
    const sync = (e?: StorageEvent) => {
      if (!e?.key || e.key === storageKey) setWatch(stored());
    };
    queueMicrotask(sync);
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => {
    if (!watch) return;
    let disposed = false;
    queueMicrotask(() => {
      if (disposed) return;
      const { next, added, changed } = updateWatch(watch, feed, calls, favorites.ids, routes);
      if (!changed) return;
      const current = stored();
      // Ignore a result already applied by another tab. Never re-enable deleted preferences.
      if (!failed && JSON.stringify(current) !== JSON.stringify(watch)) {
        setWatch(current);
        return;
      }
      persist(next);
      if (!added.length || !watch.rules.desktop) return;
      try {
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("집부대 · 새 소식 " + added.length + "건", {
            body: "맞춤 알림에서 업데이트를 확인하세요.",
            tag: "jbu-housing",
          });
        }
      } catch {
        /* The in-app inbox remains available when browser notices are blocked. */
      }
    });
    return () => {
      disposed = true;
    };
  }, [watch, feed, calls, favorites.ids, failed, routes]);

  return {
    watch,
    failed,
    posts,
    notices,
    offers,
    favorites,
    start: (rules: AlertRules) =>
      persist(
        updateWatch({ rules, events: watch?.events ?? [] }, feed, calls, favorites.ids, routes)
          .next,
      ),
    clear: () => {
      if (watch) persist({ ...watch, events: [] });
    },
    stop: () => persist(undefined),
  };
}
export type RoomAlerts = ReturnType<typeof useRoomAlerts>;
