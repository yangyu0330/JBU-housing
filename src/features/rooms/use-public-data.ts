import { useEffect, useState } from "react";
import type { z } from "zod";
import { offerEnvelope, routeMaxHours } from "@/lib/route-offers";
import { marketFeed, noticesFeed } from "@/lib/housing-market";

type Status<T> = { observedAt?: number; data?: T; failed?: boolean; loading: boolean };
const interval = 15 * 60000;
function useJsonFeed<T extends { checkedAt: string; stale: boolean }>(
  path: string,
  schema: z.ZodType<T>,
  maxHours: number,
  enabled: boolean,
) {
  const [status, set] = useState<Status<T>>({ loading: true });
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let last = 0,
      busy = false;
    async function load() {
      if (busy || controller.signal.aborted || Date.now() - last < interval) return;
      busy = true;
      last = Date.now();
      const fresh = (data: T) =>
        Date.now() - Date.parse(data.checkedAt) < maxHours * 3600000 &&
        Date.parse(data.checkedAt) <= Date.now() + 60000;
      try {
        const response = await fetch(path, {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(65000)]),
        });
        if (!response.ok) throw new Error("feed");
        const data = schema.parse(await response.json());
        if (!fresh(data)) throw new Error("expired");
        if (!controller.signal.aborted) set({ loading: false, data, observedAt: Date.now() });
      } catch {
        if (!controller.signal.aborted)
          set(({ data }) => ({
            loading: false,
            observedAt: Date.now(),
            failed: true,
            data: data && fresh(data) ? { ...data, stale: true } : undefined,
          }));
      } finally {
        busy = false;
      }
    }
    const refresh = () => {
      if (!document.hidden) void load();
    };
    queueMicrotask(load);
    const timer = setInterval(refresh, interval);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [attempt, enabled, maxHours, path, schema]);
  return {
    ...status,
    retry: () => {
      set((prev) => ({ ...prev, loading: true, failed: false }));
      retry((i) => i + 1);
    },
  };
}
export const useRouteOffers = (enabled = true) =>
  useJsonFeed("/api/route-offers", offerEnvelope, routeMaxHours, enabled);
export const useMarket = (enabled = true) =>
  useJsonFeed("/api/rent-market", marketFeed, 72, enabled);
export const useNotices = (enabled = true) =>
  useJsonFeed("/api/housing-notices", noticesFeed, 48, enabled);
