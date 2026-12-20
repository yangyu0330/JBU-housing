import { expect, it, vi } from "vitest";
import { marketPeriod } from "@/lib/housing-market";
import type { MarketFeed, NoticesFeed } from "@/lib/housing-market";

const { market, notices } = vi.hoisted(() => ({
  market: vi.fn<(now: number) => Promise<Omit<MarketFeed, "stale">>>(),
  notices: vi.fn<(now: number) => Promise<Omit<NoticesFeed, "stale">>>(),
}));
vi.mock("@/server/lh", () => ({ collectNotices: notices }));
vi.mock("@/server/molit", () => ({ collectMarket: market }));
vi.mock("@/server/feed-cache", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/server/feed-cache")>();
  return {
    ...mod,
    diskStorage: () => ({
      read: async () => {
        throw new Error("empty");
      },
      write: async () => {},
    }),
  };
});

it("한 서버에서 방문 없이 하루가 지나면 LH는 6시간, 실거래는 24시간 간격으로 다시 확인한다", async () => {
  const hour = 3600000;
  vi.useFakeTimers();
  const start = Date.parse("2026-12-20T00:00:00Z");
  vi.setSystemTime(start);
  market.mockImplementation(async (n) => ({
    checkedAt: new Date(n).toISOString(),
    ...marketPeriod(n),
    deals: [],
  }));
  notices.mockImplementation(async (n) => ({
    checkedAt: new Date(n).toISOString(),
    partial: false,
    items: [],
  }));
  try {
    const { keepPublicFeedsFresh, publicSources } = await import("@/server/market-cache");
    keepPublicFeedsFresh();
    keepPublicFeedsFresh();
    await vi.advanceTimersByTimeAsync(6 * hour - 1);
    expect(market).toHaveBeenCalledTimes(1);
    expect(notices).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(notices).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(18 * hour);
    expect(market.mock.calls.map(([at]) => (at - start) / hour)).toEqual([0, 24]);
    expect(notices.mock.calls.map(([at]) => (at - start) / hour)).toEqual([0, 6, 12, 18, 24]);
    expect((await publicSources.market())?.to).toBe("2026-12-21");
    expect(market).toHaveBeenCalledTimes(2);
    expect(notices).toHaveBeenCalledTimes(5);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});
