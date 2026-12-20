import { describe, expect, it } from "vitest";
import {
  emptyRules,
  matchesWatch,
  updateWatch,
  watchState,
  type AlertRules,
  type WatchState,
} from "@/lib/room-alerts";
import type { RoomFeed, RoomPost } from "@/lib/room-posts";
import type { LiveNotice, NoticesFeed } from "@/lib/housing-market";

const price = { rentKrw: 400000, depositKrw: 5000000 };
const original: RoomPost = {
  id: "231",
  posted: "2026-12-15",
  type: "원룸",
  location: "화정역",
  loft: false,
  options: [price],
  earlier: [],
  termMonths: 12,
};
const pref: AlertRules = {
  ...emptyRules,
  area: "화정동",
  line: "85",
  rent: 450000,
  deposit: 5000000,
  term: 12,
};
const initial: WatchState = { rules: pref, events: [] };
const at = (day: number) => new Date(Date.UTC(2026, 11, day)).toISOString();
const report = (day: number, posts: RoomPost[]): RoomFeed => ({
  checkedAt: at(day),
  stale: false,
  partial: false,
  posts,
});
const saved = updateWatch(initial, report(16, [original]), undefined, []).next;
const youth: LiveNotice = {
  id: "2015122300021154",
  kind: "26",
  group: "13",
  service: "03",
  title: "청년 모집공고",
  regions: ["고양시"],
  published: "2026-12-10",
  deadline: "2026-12-23",
  status: "공고중",
  from: "2026-12-21T10:00:00",
  to: "2026-12-23T16:00:00",
  supply: [],
};
const notices = (day: number, items: LiveNotice[]): NoticesFeed => ({
  checkedAt: at(day),
  partial: false,
  stale: false,
  items,
});

describe("개인 알림의 변경 감지", () => {
  it("처음 설정한 날의 글은 기준으로만 쓰고 가격·기간·지역과 노선을 함께 판단한다", () => {
    expect(saved.events).toEqual([]);
    expect(matchesWatch(original, pref)).toBe(true);
    for (const post of [
      { ...original, options: [] },
      { ...original, location: "고양동" as const },
      { ...original, termMonths: undefined },
      { ...original, termMonths: 24 },
      { ...original, options: [{ ...price, rentKrw: 460000 }] },
    ])
      expect(matchesWatch(post, pref)).toBe(false);
    expect(matchesWatch(original, { ...pref, line: "033" })).toBe(false);
    expect(matchesWatch({ ...original, options: [] }, emptyRules)).toBe(true);
  });
  it("중복 재게시와 같은 시각 응답은 새 글로 세지 않는다", () => {
    const newer = { ...original, id: "240", earlier: ["231"] };
    const feed = report(17, [newer, { ...original, id: "242" }]);
    const { next, added } = updateWatch(saved, feed, undefined, []);
    expect(added.map((e) => e.target.id)).toEqual(["242"]);
    expect(updateWatch(next, feed, undefined, []).changed).toBe(false);
    expect(updateWatch(next, report(15, []), undefined, []).changed).toBe(false);
    expect(watchState.safeParse(next).success).toBe(true);
  });
  it("같은 보증금·창문 조건의 인하만 비교하고, 찜한 글은 예산과 별도로 알린다", () => {
    const drop = { ...price, rentKrw: 350000 };
    const change = (p: RoomPost, ids: string[]) =>
      updateWatch({ ...saved, rules: { ...pref, rent: 200000 } }, report(17, [p]), undefined, ids)
        .added;
    expect(change({ ...original, options: [drop] }, [])).toEqual([]);
    expect(change({ ...original, options: [drop] }, ["231"])[0].label).toContain("월세 인하");
    expect(change({ ...original, options: [{ ...drop, window: "창문 없음" }] }, ["231"])).toEqual(
      [],
    );
    expect(change({ ...original, options: [{ ...drop, depositKrw: 10000000 }] }, ["231"])).toEqual(
      [],
    );
  });
  it("같은 글의 계약기간·위치·유형·복층 조건이 바뀌면 월세 인하로 안내하지 않는다", () => {
    const cheaper = { ...original, options: [{ ...price, rentKrw: 350000 }] };
    const changed: RoomPost[] = [
      { ...cheaper, termMonths: 6 },
      { ...cheaper, termMonths: undefined },
      { ...cheaper, location: "삼송동" },
      { ...cheaper, type: "고시원" },
      { ...cheaper, loft: true },
    ];
    const general = { ...saved, rules: emptyRules };
    for (const post of changed) {
      const next = report(17, [post]);
      for (const events of [
        updateWatch(general, next, undefined, []).added,
        updateWatch(saved, next, undefined, [original.id]).added,
      ]) {
        expect(events).toHaveLength(1);
        expect(events[0].label).toContain("모집 조건 변경");
        expect(events[0].label).not.toContain("월세 인하");
      }
    }
    expect(updateWatch(saved, report(17, [changed[0]]), undefined, []).added).toEqual([]);
    expect(updateWatch(saved, report(17, [cheaper]), undefined, []).added[0].label).toContain(
      "월세 인하",
    );
  });
  it("실패, 부분 수집, 기간 만료와 명시적 마감 표시를 구분한다", () => {
    const empty = report(17, []);
    for (const feed of [undefined, { ...empty, partial: true }, { ...empty, stale: true }]) {
      const result = updateWatch(saved, feed, undefined, ["231"]);
      expect(result.added).toEqual([]);
      expect(result.next.board).toEqual(saved.board);
    }
    expect(updateWatch(saved, empty, undefined, ["231"]).added[0].label).toContain(
      "목록에서 빠졌어요",
    );
    expect(
      updateWatch(saved, { ...empty, closedIds: ["231"] }, undefined, ["231"]).added[0].label,
    ).toContain("마감 표시");
    expect(updateWatch(saved, empty, undefined, []).added).toEqual([]);
  });
  it("고양·양주 공고의 신규, 정정과 접수 시각 변경을 별도로 감지한다", () => {
    const base = updateWatch(initial, undefined, notices(16, []), []).next;
    const n = updateWatch(base, undefined, notices(17, [youth]), []);
    expect(n.added[0].label).toContain("새 공고");
    expect(
      updateWatch(n.next, undefined, notices(18, [{ ...youth, title: "[정정] 청년 모집공고" }]), [])
        .added[0].label,
    ).toContain("변경");
    expect(updateWatch(n.next, undefined, notices(22, [youth]), []).added[0].label).toContain(
      "접수 기간",
    );
    expect(updateWatch(n.next, undefined, notices(24, [youth]), []).added[0].label).toContain(
      "접수 종료",
    );
    expect(
      updateWatch(
        { ...n.next, rules: { ...pref, publicNotices: false } },
        undefined,
        notices(22, [youth]),
        [],
      ).added,
    ).toEqual([]);
  });
});
