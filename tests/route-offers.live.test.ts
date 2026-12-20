import { it, expect } from "vitest";
import { discover } from "@/server/route-discovery";
import { offerSources, routeSnapshot, recentOffer } from "@/lib/route-offers";

for (const source of offerSources) {
  it.skipIf(process.env.JBU_ROUTE_SMOKE !== "1")(
    "통학권 공개 원문 · " + source,
    async () => {
      const at = Date.now();
      const snapshot = await discover(source, at);
      const { checkedAt, items, partial } = snapshot;
      console.info(
        source,
        JSON.stringify({ checkedAt, partial, items, unread: snapshot.retryIds.length }),
      );
      expect(partial).toBe(false);
      expect(routeSnapshot.safeParse({ checkedAt, items, partial }).success).toBe(true);
      for (const item of items) {
        expect(item.source).toEqual(source);
        expect(recentOffer(item, at)).toBe(true);
      }
    },
    55_000,
  );
}
