import { z } from "zod";
import { busInfo, isBusArea, linesFor } from "./campus-buses";
import { district, districtFor, liveNotice, liveStage, type NoticesFeed } from "./housing-market";
import {
  advertisedPrice,
  koreaTime,
  postId,
  postName,
  roomSnapshot,
  type RoomFeed,
  type RoomPost,
} from "./room-posts";
import {
  confirmedOffers,
  matchOffer,
  type RouteOffer,
  widerRadius,
  offerSources,
  offerSource,
  routeSnapshot,
  providerName,
  type RouteFeed,
} from "./route-offers";
import { shortWon } from "./format";

export const rulesSchema = z.strictObject({
  area: district.nullable(),
  line: z.enum(["033", "85"]).nullable(),
  deposit: advertisedPrice.shape.depositKrw.nullable(),
  rent: advertisedPrice.shape.rentKrw.nullable(),
  term: z.int().min(1).max(120).nullable(),
  publicNotices: z.boolean(),
  // An existing subscription retains its original sources until edited.
  routeOffers: z.boolean().optional(),
  routeWide: z.boolean().optional(),
  desktop: z.boolean(),
});
export type AlertRules = z.infer<typeof rulesSchema>;
export type RouteAlertPreset = Pick<AlertRules, "area" | "line" | "rent" | "deposit" | "routeWide">;
export const emptyRules: AlertRules = {
  area: null,
  line: null,
  deposit: null,
  rent: null,
  term: null,
  publicNotices: true,
  routeOffers: true,
  desktop: false,
};

const alertTarget = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("board"), id: postId }),
  z.strictObject({ type: z.literal("offer"), source: offerSource, id: postId }),
  liveNotice
    .pick({ id: true, group: true, kind: true, service: true })
    .extend({ type: z.literal("lh") }),
]);
const event = z.strictObject({
  target: alertTarget,
  label: z.string().min(1).max(310),
  at: z.iso.datetime(),
});
const noticeState = z.strictObject({
  checkedAt: z.iso.datetime(),
  items: liveNotice.array().max(100),
});
const offerHistory = routeSnapshot.pick({ checkedAt: true, items: true }).extend({
  // A rotating source can omit a still-open room. Remember recent IDs without
  // displaying expired prices or treating an omission as a closure.
  knownIds: postId.array().max(256).optional(),
  incompleteSince: z.iso.datetime().optional(),
});
export const watchState = z.strictObject({
  rules: rulesSchema,
  board: roomSnapshot.pick({ checkedAt: true, posts: true }).optional(),
  notices: noticeState.optional(),
  wishes: offerHistory.optional(),
  zalbang: offerHistory.optional(),
  events: event.array().max(25),
});
export type WatchState = z.infer<typeof watchState>;
type EventItem = z.infer<typeof event>;

function priceMatch(p: RoomPost["options"][number], r: AlertRules) {
  return (
    (r.deposit === null || p.depositKrw <= r.deposit) && (r.rent === null || p.rentKrw <= r.rent)
  );
}
export function areaMatch(p: RoomPost, r: AlertRules) {
  const area = districtFor(p.location);
  return (
    (!r.area || area === r.area) &&
    (!r.line || (isBusArea(area) && linesFor(area).includes(r.line))) &&
    (r.term === null || p.termMonths === r.term)
  );
}
export function matchesWatch(p: RoomPost, r: AlertRules) {
  return (
    areaMatch(p, r) &&
    ((r.deposit === null && r.rent === null) || p.options.some((o) => priceMatch(o, r)))
  );
}
export function canReach(r: AlertRules) {
  return !r.area || !r.line || (isBusArea(r.area) && linesFor(r.area).includes(r.line));
}
export const watchLines = Object.keys(busInfo) as Array<keyof typeof busInfo>;

function fresh(
  last: string | undefined,
  next: { checkedAt: string; stale: boolean; partial: boolean },
) {
  return !next.partial && !next.stale && (!last || Date.parse(next.checkedAt) > Date.parse(last));
}
function compareBoard(state: WatchState, feed: RoomFeed, ids: string[]) {
  const events: EventItem[] = [];
  const rules = state.rules;
  const previous = state.board?.posts;
  if (!previous) return events;
  const push = (p: RoomPost, label: string) =>
    events.push({
      at: feed.checkedAt,
      label: postName(p) + " · " + label,
      target: { type: "board", id: p.id },
    });
  for (const post of feed.posts) {
    const before = previous.find((p) => p.id === post.id || post.earlier.includes(p.id));
    if (!before) {
      if (matchesWatch(post, rules)) push(post, "새 모집 글");
      continue;
    }
    const saved = [post.id, ...post.earlier].some((id) => ids.includes(id));
    // A reused post may describe a different unit or contract. A lower number
    // cannot establish a reduction when the offer itself has changed.
    if (
      before.location !== post.location ||
      before.type !== post.type ||
      before.loft !== post.loft ||
      before.termMonths !== post.termMonths
    ) {
      if (saved || matchesWatch(post, rules)) push(post, "모집 조건 변경 · 원문에서 가격 확인");
      continue;
    }
    // Same variant and same deposit. Never compare a windowless room with a window room.
    for (const price of post.options) {
      if (!saved && !(areaMatch(post, rules) && priceMatch(price, rules))) continue;
      const same = (p: typeof price) =>
        p.depositKrw === price.depositKrw && p.window === price.window;
      const was = before.options.filter(same);
      if (
        was.length !== 1 ||
        post.options.filter(same).length !== 1 ||
        was[0].rentKrw <= price.rentKrw
      )
        continue;
      push(
        post,
        (price.window ? price.window + " · " : "") +
          "월세 인하 " +
          shortWon(was[0].rentKrw) +
          " → " +
          shortWon(price.rentKrw),
      );
    }
  }
  for (const p of previous) {
    const saved = [p.id, ...p.earlier].some((id) => ids.includes(id));
    if (!saved || feed.posts.some((q) => q.id === p.id || q.earlier.includes(p.id))) continue;
    if (feed.closedIds?.includes(p.id)) push(p, "찜한 글에 마감 표시");
    else push(p, "찜한 글이 목록에서 빠졌어요. 마감 여부는 원문 확인");
  }
  return events;
}

type Monthly = Extract<RouteOffer, { source: "wishes" }>;
function lowerRent(previous: Monthly, item: Monthly) {
  const label = "월세 인하 " + shortWon(previous.rentKrw) + " → " + shortWon(item.rentKrw);
  if (previous.feeKrw == null || item.feeKrw == null)
    return label + " · 관리비 미확인으로 월 합계 변동 확인 필요";
  const before = previous.rentKrw + previous.feeKrw,
    after = item.rentKrw + item.feeKrw;
  const direction = after > before ? "증가" : after < before ? "감소" : "동일";
  return (
    label +
    " · 관리비 " +
    shortWon(previous.feeKrw) +
    " → " +
    shortWon(item.feeKrw) +
    " · 월 합계 " +
    shortWon(before) +
    " → " +
    shortWon(after) +
    " (" +
    direction +
    ")"
  );
}

export function updateWatch(
  state: WatchState,
  feed: RoomFeed | undefined,
  notices: NoticesFeed | undefined,
  ids: string[],
  routes?: RouteFeed,
) {
  const next = { ...state };
  const added: EventItem[] = [];
  if (feed && fresh(state.board?.checkedAt, feed)) {
    added.push(...compareBoard(state, feed, ids));
    next.board = { checkedAt: feed.checkedAt, posts: feed.posts };
  }
  if (notices && state.rules.publicNotices && fresh(state.notices?.checkedAt, notices)) {
    if (state.notices) {
      for (const item of notices.items) {
        const previous = state.notices.items.find((p) => p.id === item.id);
        const stage = liveStage(item, Date.parse(notices.checkedAt));
        if (!previous && stage === "접수 종료") continue;
        if (
          previous &&
          previous.title === item.title &&
          previous.listFile === item.listFile &&
          previous.deadline === item.deadline &&
          previous.from === item.from &&
          previous.to === item.to &&
          JSON.stringify(previous.supply) === JSON.stringify(item.supply) &&
          liveStage(previous, Date.parse(state.notices.checkedAt)) === stage
        )
          continue;
        const { id, kind, service, group } = item;
        added.push({
          at: notices.checkedAt,
          label: "LH " + (previous ? "변경" : "새 공고") + " · " + stage + " · " + item.title,
          target: { type: "lh", id, kind, service, group },
        });
      }
    }
    next.notices = { checkedAt: notices.checkedAt, items: notices.items };
  }
  if (routes && state.rules.routeOffers) {
    for (const source of offerSources) {
      const batch = routes[source],
        previous = state[source];
      if (!batch || batch.stale || (batch.partial && !batch.rotating)) continue;
      const checked = Date.parse(batch.checkedAt);
      if (previous && checked <= Date.parse(previous.checkedAt)) continue;
      const items = confirmedOffers(batch, checked);
      const knownIds = previous?.knownIds ?? previous?.items.map((item) => item.id) ?? [];
      if (previous)
        for (const item of items) {
          if (!matchOffer(item, state.rules, state.rules.routeWide ? widerRadius : undefined))
            continue;
          const was = previous.items.find((p) => p.source === source && p.id === item.id);
          let label = "새로 찾은 글";
          if (was) {
            if (
              was.source !== "wishes" ||
              item.source !== "wishes" ||
              was.depositKrw !== item.depositKrw ||
              was.rentKrw <= item.rentKrw ||
              was.area !== item.area ||
              was.kind !== item.kind ||
              was.posted !== item.posted
            )
              continue;
            label = lowerRent(was, item);
          } else {
            // The first rotation establishes a baseline, it is not a wave of new posts.
            if (
              knownIds.includes(item.id) ||
              (previous.incompleteSince &&
                item.posted <= koreaTime(Date.parse(previous.incompleteSince)).slice(0, 10))
            )
              continue;
          }
          added.push({
            at: batch.checkedAt,
            target: { type: "offer", source, id: item.id },
            label: providerName[source] + " · " + item.area + " " + item.kind + " · " + label,
          });
        }
      next[source] = {
        checkedAt: batch.checkedAt,
        items,
        knownIds: [...new Set([...items.map((o) => o.id), ...knownIds])].slice(0, 256),
        ...(batch.partial ? { incompleteSince: previous?.incompleteSince ?? batch.checkedAt } : {}),
      };
    }
  }
  next.events = [...added, ...state.events].slice(0, 25);
  return {
    next,
    added,
    changed:
      next.board !== state.board ||
      next.notices !== state.notices ||
      offerSources.some((s) => next[s] !== state[s]),
  };
}
