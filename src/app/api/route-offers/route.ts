import { getRouteFeed } from "@/server/route-cache";
import { reply } from "@/server/route-api";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.size) return reply({ error: "INVALID_FILTER" }, 400);
  const providers = await getRouteFeed();
  if (!providers) return reply({ error: "ROUTE_OFFERS_UNAVAILABLE" }, 503);
  const newest = Object.values(providers)
    .flatMap((p) => (p ? [p.checkedAt] : []))
    .sort()
    .at(-1);
  return reply({
    checkedAt: newest,
    stale: !Object.values(providers).some((p) => p && !p.stale),
    providers,
  });
}
