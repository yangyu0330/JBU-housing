import { z } from "zod";
import { busAsOf, campusRoute, directionsLink, isBusArea, linesFor } from "@/lib/campus-buses";
import { facilities, facilityDate, facilitySource, stopRadius } from "@/lib/facilities";
import {
  eligibleTrips,
  freshOffers,
  matchOffer,
  offerDays,
  offerUrl,
  validBatch,
  widerRadius,
  type RouteFeed,
} from "@/lib/route-offers";
import { housingLinks } from "@/lib/housing-links";
import {
  district,
  districts,
  liveStage,
  molitPage,
  noticeUrl,
  type MarketFeed,
  type NoticesFeed,
} from "@/lib/housing-market";
import { areaMatch, canReach, emptyRules } from "@/lib/room-alerts";
import { goyangBoard, matchingPosts, postUrl, type RoomFeed } from "@/lib/room-posts";

const man = (min: number, max: number) =>
  z
    .string()
    .regex(/^(0|[1-9]\d{0,5})(?:\.\d{1,4})?$/)
    .transform((x) => Math.round(Number(x) * 10000))
    .pipe(z.int().min(min).max(max));
export const listingQuery = z
  .strictObject({
    area: district.optional(),
    stopMeters: z.enum(["600", "1000"]).optional(),
    line: z.enum(["033", "85"]).optional(),
    maxDepositMan: man(0, 1_000_000_000).optional(),
    maxRentMan: man(1, 10_000_000).optional(),
    months: z
      .string()
      .regex(/^[1-9]\d{0,2}$/)
      .transform(Number)
      .pipe(z.int().max(120))
      .optional(),
  })
  .refine((q) => canReach({ ...emptyRules, area: q.area ?? null, line: q.line ?? null }));

// Keep active recruitment posts, historical observations, business locations and LH
// applications separate. A null source is unavailable. Only a successful read can be empty.
export function listingReport(
  q: z.infer<typeof listingQuery>,
  posts: RoomFeed | null,
  market: MarketFeed | null,
  notices: NoticesFeed | null,
  now = Date.now(),
  routeFeed: RouteFeed | null = null,
) {
  const filters = {
    ...emptyRules,
    area: q.area ?? null,
    line: q.line ?? null,
    deposit: q.maxDepositMan ?? null,
    rent: q.maxRentMan ?? null,
    term: q.months ?? null,
  };
  const visible = districts.filter(
    (area) =>
      (!q.area || q.area === area) &&
      (!q.line || (isBusArea(area) && linesFor(area).includes(q.line))),
  );
  const matches = market?.deals.filter(
    (d) =>
      visible.includes(d.area) &&
      (!q.months || d.months === q.months) &&
      (filters.deposit === null || d.depositKrw <= filters.deposit) &&
      (filters.rent === null || d.rentKrw <= filters.rent),
  );
  const selected = posts
    ? matchingPosts(
        posts.posts.filter((p) => areaMatch(p, filters)),
        filters,
      )
    : [];
  const areas = visible.map((area) => {
    const routes = isBusArea(area)
      ? linesFor(area)
          .filter((l) => !q.line || l === q.line)
          .map((line) => {
            const pick = { line, area };
            const to = campusRoute(pick, "to"),
              from = campusRoute(pick, "from");
            const trip = (r: typeof to) => ({
              start: r.start.name,
              startNo: r.start.no,
              end: r.end.name,
              endNo: r.end.no,
              direction: r.direction,
              directions: directionsLink("traffic", r.start, r.end),
            });
            return { line, to: trip(to), from: trip(from), baseFareKrw: to.fare };
          })
      : [];
    const bus = isBusArea(area) && routes.length ? { area, line: routes[0].line } : undefined;
    const { naver, daangn } = housingLinks(area, bus);
    return {
      area,
      pastContracts: matches?.filter((d) => d.area === area).length ?? null,
      facilityAddresses: facilities(area, q.line).length,
      routes,
      searchLinks: { naver, daangn },
    };
  });
  const radius = q.stopMeters === "1000" ? widerRadius : stopRadius;
  function status(provider: keyof RouteFeed) {
    const batch = routeFeed?.[provider];
    return batch
      ? {
          checkedAt: batch.checkedAt,
          partial: batch.partial,
          rotating: batch.rotating ?? false,
          stale: !validBatch(batch, now),
        }
      : null;
  }
  const routeOffers = routeFeed
    ? {
        availability: "unconfirmed",
        maxStraightLineMeters: radius,
        updatedWithinDays: offerDays,
        sources: { wishes: status("wishes"), zalbang: status("zalbang") },
        items: freshOffers(routeFeed, now)
          .filter((o) => matchOffer(o, filters, radius))
          .map((o) => ({
            ...o,
            url: offerUrl(o),
            trips: eligibleTrips(o, q.line, radius).map((t) => {
              const to = campusRoute(t.pick, "to").start,
                from = campusRoute(t.pick, "from").end;
              return {
                ...t,
                toStop: { name: to.name, no: to.no },
                fromStop: { name: from.name, no: from.no },
              };
            }),
          })),
      }
    : null;
  return {
    routeOffers,
    criteria: {
      area: filters.area,
      line: filters.line,
      maxDepositKrw: filters.deposit,
      maxRentKrw: filters.rent,
      months: filters.term,
    },
    school: posts
      ? {
          source: goyangBoard,
          checkedAt: posts.checkedAt,
          partial: posts.partial,
          stale: posts.stale,
          availability: "unconfirmed",
          posts: selected.map((p) => ({ ...p, url: postUrl(p.id) })),
        }
      : null,
    historical: market
      ? {
          source: molitPage,
          checkedAt: market.checkedAt,
          stale: market.stale,
          from: market.from,
          to: market.to,
          count: matches!.length,
        }
      : null,
    facilities: {
      source: facilitySource,
      asOf: facilityDate,
      availability: "unknown",
      maxStraightLineMeters: stopRadius,
      addresses: facilities(q.area, q.line).length,
      budgetAndTermApplied: false,
    },
    publicHousing: notices
      ? {
          scope: "고양시·양주시",
          filtersApplied: false,
          checkedAt: notices.checkedAt,
          partial: notices.partial,
          stale: notices.stale,
          items: notices.items.map((n) => ({ ...n, stage: liveStage(n, now), url: noticeUrl(n) })),
        }
      : null,
    busAsOf,
    areas,
    naverRemoteLookup: false,
  };
}
