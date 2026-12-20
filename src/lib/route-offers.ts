import { z } from "zod";
import { busAreas, savedBus, type BusLine, type BusArea } from "./campus-buses";
import { stopRadius } from "./nearby-stops";
import { advertisedPrice, ageInDays, postId } from "./room-posts";

export const offerSources = ["wishes", "zalbang"] as const;
export const offerSource = z.enum(offerSources);
export type RouteView = {
  line: BusLine | null;
  wide: boolean;
  area: BusArea | null;
  deposit: number | null;
  rent: number | null;
};
export const defaultRouteView: RouteView = {
  line: null,
  wide: false,
  area: null,
  deposit: null,
  rent: null,
};
export type OfferSource = z.infer<typeof offerSource>;
export const providerName = { wishes: "위시스", zalbang: "잘방" } as const;
export const offerDays = 30;
export const widerRadius = 1000;
export const routeMaxHours = 18;
export const providerOrigin = {
  wishes: "https://wishes.co.kr",
  zalbang: "https://zalbang.com",
} as const;
export const offerUrl = ({ source, id }: { source: OfferSource; id: string }) =>
  providerOrigin[source] + (source === "wishes" ? "/map/" : "/rooms/") + postId.parse(id);

const distance = z.int().min(0).max(widerRadius);
const trip = z.strictObject({
  pick: savedBus.refine((pick) => !!(pick.from && pick.to)),
  toMeters: distance,
  fromMeters: distance,
});
export type OfferTrip = z.infer<typeof trip>;
const base = {
  id: postId,
  area: z.enum(busAreas),
  posted: z.iso.date(),
  updated: z.iso.date(),
  verifiedAt: z.iso.datetime().optional(),
  trips: trip.array().min(1).max(2),
};
// No free-form text, detailed address, coordinates, media or contact data in the index.
export const routeOffer = z
  .discriminatedUnion("source", [
    z.strictObject({
      ...base,
      source: z.literal("wishes"),
      kind: z.enum(["원룸", "1.5룸", "투룸", "오피스텔"]),
      rentKrw: advertisedPrice.shape.rentKrw,
      depositKrw: advertisedPrice.shape.depositKrw,
      feeKrw: z.int().min(0).max(10_000_000).nullable(),
    }),
    z.strictObject({
      ...base,
      source: z.literal("zalbang"),
      kind: z.enum(["단기숙박", "고시원", "원룸텔", "달방", "스테이"]),
    }),
  ])
  .refine(
    (o) =>
      o.posted <= o.updated &&
      o.trips.every((t) => t.pick.area === o.area) &&
      new Set(o.trips.map((t) => t.pick.line)).size === o.trips.length,
  );
export type RouteOffer = z.infer<typeof routeOffer>;
export const routeSnapshot = z.strictObject({
  checkedAt: z.iso.datetime(),
  partial: z.boolean(),
  // A scheduled rotation may combine up to three six-hour batches.
  rotating: z.literal(true).optional(),
  items: routeOffer.array().max(30),
});
export type RouteSnapshot = z.infer<typeof routeSnapshot>;
const routeBatch = routeSnapshot.extend({ stale: z.boolean() });
export type RouteBatch = z.infer<typeof routeBatch>;
export const routeFeed = z
  .strictObject({
    wishes: routeBatch.nullable(),
    zalbang: routeBatch.nullable(),
  })
  .refine((r) =>
    offerSources.every((source) => {
      const items = r[source]?.items ?? [];
      return (
        items.every(
          (item) =>
            item.source === source &&
            (!item.verifiedAt || Date.parse(item.verifiedAt) <= Date.parse(r[source]!.checkedAt)),
        ) && new Set(items.map((item) => item.id)).size === items.length
      );
    }),
  );
export type RouteFeed = z.infer<typeof routeFeed>;
export function recentOffer(o: Pick<RouteOffer, "updated">, now: number) {
  const age = ageInDays(o.updated, now);
  return age >= 0 && age < offerDays;
}

export function verifiedRecently(checkedAt: string, now: number) {
  const age = now - Date.parse(checkedAt);
  return age >= -60_000 && age < routeMaxHours * 3600_000;
}
export function confirmedOffers(batch: RouteBatch, now: number) {
  return batch.items.filter(
    (item) => recentOffer(item, now) && verifiedRecently(item.verifiedAt ?? batch.checkedAt, now),
  );
}

export function eligibleTrips(o: RouteOffer, line?: BusLine | null, radius = stopRadius) {
  return o.trips.filter(
    (t) => (!line || line === t.pick.line) && Math.max(t.toMeters, t.fromMeters) <= radius,
  );
}
export type OfferFilters = {
  area?: string | null;
  line?: BusLine | null;
  deposit?: number | null;
  rent?: number | null;
  term?: number | null;
};
export function matchOffer(o: RouteOffer, f: OfferFilters, radius = stopRadius) {
  if ((f.area && f.area !== o.area) || f.term != null || !eligibleTrips(o, f.line, radius).length)
    return false;
  if (o.source === "zalbang") return f.deposit == null && f.rent == null;
  return (
    (f.deposit == null || o.depositKrw <= f.deposit) && (f.rent == null || o.rentKrw <= f.rent)
  );
}
export function validBatch(batch: RouteBatch | null, now: number) {
  if (!batch || batch.stale) return false;
  return verifiedRecently(batch.checkedAt, now);
}
export function freshOffers(feed: RouteFeed | undefined, now: number) {
  if (!feed) return [];
  return offerSources
    .flatMap((s) => {
      const batch = feed[s];
      return batch && validBatch(batch, now) ? confirmedOffers(batch, now) : [];
    })
    .sort((a, b) => b.updated.localeCompare(a.updated) || b.posted.localeCompare(a.posted));
}

// The envelope follows the existing client polling protocol. Each origin keeps
// its own timestamp and status so an outage never becomes an empty-list signal.
export const offerEnvelope = z.strictObject({
  checkedAt: z.iso.datetime(),
  stale: z.boolean(),
  providers: routeFeed,
});
