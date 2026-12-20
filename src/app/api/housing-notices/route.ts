import { publicFeedsEnabled, publicSources } from "@/server/market-cache";
import { reply } from "@/server/route-api";

export const runtime = "nodejs";

export async function GET() {
  const result = publicFeedsEnabled() ? await publicSources.notices() : null;
  return result ? reply(result) : reply({ error: "PUBLIC_SOURCE_UNAVAILABLE" }, 503);
}
