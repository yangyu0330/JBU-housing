import { listingQuery, listingReport } from "@/server/listings";
import { publicFeedsEnabled, publicSources } from "@/server/market-cache";
import { feedMode } from "@/server/deployment";
import { getRoomFeed } from "@/server/room-cache";
import { getRouteFeed } from "@/server/route-cache";
import { reply } from "@/server/route-api";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const parsed = listingQuery.safeParse(Object.fromEntries(params));
  if (!parsed.success || Object.keys(parsed.data).length !== params.size)
    return reply({ error: "INVALID_FILTER" }, 400);
  const live = publicFeedsEnabled();
  const [posts, market, notices, routeFeed] = await Promise.all([
    feedMode("room") === "off" ? null : getRoomFeed(),
    live ? publicSources.market() : null,
    live ? publicSources.notices() : null,
    getRouteFeed(),
  ]);
  return reply(listingReport(parsed.data, posts, market, notices, Date.now(), routeFeed));
}
