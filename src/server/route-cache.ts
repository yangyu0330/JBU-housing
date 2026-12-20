import {
  routeFeed,
  recentOffer,
  routeMaxHours,
  type OfferSource,
  type RouteBatch,
} from "@/lib/route-offers";
import { createFeedCache, diskStorage, retryMs } from "./feed-cache";
import { crawlState, discover } from "./route-discovery";

const hour = 3_600_000;
export function routeFeedMode() {
  const mode = process.env.JBU_ROUTE_FEED;
  return mode === "continuous" || mode === "on-demand" ? mode : "off";
}
function sourceStorage(source: OfferSource) {
  return diskStorage(
    "route-" + source + "-v1.json",
    crawlState.refine((snapshot) => snapshot.items.every((o) => o.source === source)),
  );
}

function collector(source: OfferSource) {
  const load = createFeedCache({
    storage: sourceStorage(source),
    collect: (now) => discover(source, now),
    refresh: (now, previous) => discover(source, now, previous),
    interval: 6 * hour,
    retry: 2 * hour,
    maxAge: routeMaxHours * hour,
  });
  return async (): Promise<RouteBatch | null> => {
    const result = await load();
    if (!result) return null;
    const { partial, checkedAt, stale, items } = result;
    const now = Date.now();
    // Never serve yesterday's room as active when today's status check failed.
    return {
      checkedAt,
      stale,
      partial,
      items: stale ? [] : items.filter((o) => recentOffer(o, now)),
    };
  };
}

function providers() {
  return { wishes: collector("wishes"), zalbang: collector("zalbang") };
}
const server = globalThis as typeof globalThis & {
  jbuRouteProviders?: ReturnType<typeof providers>;
  jbuRouteTimer?: NodeJS.Timeout;
};
const sources = (server.jbuRouteProviders ??= providers());
export async function getRouteFeed() {
  if (routeFeedMode() === "off") return null;
  const [wishes, zalbang] = await Promise.all([sources.wishes(), sources.zalbang()]);
  return wishes || zalbang ? routeFeed.parse({ wishes, zalbang }) : null;
}
export function keepRouteFeedsFresh() {
  if (server.jbuRouteTimer) return;
  const tick = () => {
    void getRouteFeed().catch(() => {});
  };
  server.jbuRouteTimer = setInterval(tick, retryMs);
  server.jbuRouteTimer.unref();
  tick();
}
