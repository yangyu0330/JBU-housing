import { it, expect, vi } from "vitest";
import type { CrawlState } from "@/server/route-discovery";
import type { OfferSource } from "@/lib/route-offers";
const { crawl, save } = vi.hoisted(() => ({ crawl: vi.fn(), save: vi.fn() }));
vi.mock("@/server/route-discovery", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/route-discovery")>();
  return { ...actual, discover: crawl };
});
vi.mock("@/server/feed-cache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/feed-cache")>();
  return {
    ...actual,
    diskStorage: (file: string) => ({
      read: async () => {
        throw new Error("no existing cache");
      },
      write: async (s: CrawlState) => save(file, s),
    }),
  };
});
it("방문 없이 서버에서 자동 갱신하며 실패한 출처만 2시간 뒤 재시도한다", async () => {
  const start = Date.parse("2026-12-20T11:00:00Z");
  const hour = 3600000;
  vi.useFakeTimers({ now: start });
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", "phase-production-server");
  vi.stubEnv("JBU_ROOM_FEED", "off");
  vi.stubEnv("JBU_PUBLIC_FEED", "off");
  const scope = globalThis as typeof globalThis & {
    jbuRouteTimer?: NodeJS.Timeout;
    jbuRouteProviders?: unknown;
  };
  try {
    crawl.mockImplementation(async (source: OfferSource, now: number, previous?: CrawlState) => {
      if (source === "wishes" && now === start + 6 * hour) throw new Error("provider unavailable");
      return {
        checkedAt: new Date(now).toISOString(),
        partial: false,
        items: [],
        retryIds: [],
        archiveStep: (previous?.archiveStep ?? 0) + 1,
      };
    });
    const { register } = await import("@/instrumentation");
    for (const setting of [undefined, "", "off", "on-demand", "typo"]) {
      vi.stubEnv("JBU_ROUTE_FEED", setting);
      await register();
      expect(scope.jbuRouteTimer).toBeUndefined();
    }
    vi.stubEnv("JBU_ROUTE_FEED", "continuous");
    await register();
    await register();
    await vi.advanceTimersByTimeAsync(0);
    expect(crawl).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(6 * hour - 1);
    expect(crawl).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(crawl).toHaveBeenCalledTimes(4);
    expect(save).toHaveBeenCalledTimes(3);
    expect(save.mock.calls.at(-1)?.[0]).toBe("route-zalbang-v1.json");
    await vi.advanceTimersByTimeAsync(2 * hour - 1);
    expect(crawl).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(crawl).toHaveBeenCalledTimes(5);
    expect(crawl).toHaveBeenLastCalledWith(
      "wishes",
      start + 8 * hour,
      expect.objectContaining({ archiveStep: 1 }),
    );
    expect(save).toHaveBeenLastCalledWith(
      "route-wishes-v1.json",
      expect.objectContaining({ archiveStep: 2 }),
    );
    await vi.advanceTimersByTimeAsync(4 * hour);
    expect(crawl).toHaveBeenCalledTimes(6);
    expect(crawl).toHaveBeenLastCalledWith(
      "zalbang",
      start + 12 * hour,
      expect.objectContaining({ archiveStep: 2 }),
    );
  } finally {
    clearInterval(scope.jbuRouteTimer);
    delete scope.jbuRouteTimer;
    delete scope.jbuRouteProviders;
    vi.useRealTimers();
    vi.unstubAllEnvs();
  }
});

it("학교·실거래를 갱신해도 명시적으로 허용하지 않은 노선 매물은 수집하지 않는다", async () => {
  vi.stubEnv("JBU_ROOM_FEED", "continuous");
  vi.stubEnv("JBU_PUBLIC_FEED", "on-demand");
  try {
    const { getRouteFeed, routeFeedMode } = await import("@/server/route-cache");
    crawl.mockClear();
    for (const setting of [undefined, "", "off", "typo"]) {
      vi.stubEnv("JBU_ROUTE_FEED", setting);
      expect(routeFeedMode()).toBe("off");
      expect(await getRouteFeed()).toBeNull();
    }
    expect(crawl).not.toHaveBeenCalled();
    vi.stubEnv("JBU_ROUTE_FEED", "on-demand");
    expect(routeFeedMode()).toBe("on-demand");
  } finally {
    vi.unstubAllEnvs();
  }
});
