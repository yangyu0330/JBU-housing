import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rules, snapshotPath } from "@/config";
import { attendance } from "@/domain/calendar";
import {
  activeClasses,
  checkBlocks,
  gapsBetween,
  homeBreak,
  termWeeks,
  timeOf,
  weekPlan,
  type Block,
} from "@/domain/student-week";
import {
  roomLabel,
  selectedInput,
  deleteRoom,
  saveRoom,
  freshInput,
} from "@/features/compare/model";
import {
  askFirst,
  studentDemo,
  updateCosts,
  knownCosts,
  visitDefaults,
  questionPlan,
  editableVisit,
  costPatch,
} from "@/features/assist/visit-math";
import {
  comparisonFor,
  checkWindow,
  fareQuote,
  importWeek,
  selectedDeals,
  incompatible,
  shiftDates,
  shiftQuote,
  middayQuote,
  changeMidday,
  savedMidday,
  noPreference,
} from "@/features/assist/state";
import { campusDistance } from "@/features/assist/area-overview";
import { stopPoints, campusPoint } from "@/config/shuttles";
import { knownWalk, recommendAreas } from "@/features/assist/areas";
import { parseRentalData } from "@/lib/rental-data";
import type { AnswerFields } from "@/lib/ai";

const data = parseRentalData(
  JSON.parse(readFileSync(join(process.cwd(), "public", snapshotPath), "utf8")),
);
const base = studentDemo(data),
  [near, far] = base.input.rent.choices;
const filtered = selectedDeals(data, base.input.filter);
const defaults = visitDefaults(base, far);
const nights = shiftDates(base, far, 1).filter((d) => d >= "2027-03-08");
const late = (n: number) => (n ? shiftQuote(base, far.id, 1, nights.slice(0, n), 21000, 60) : base);
const pair = (n: number, internet: number | null = null, desk: number | null = null) =>
  askFirst(late(n), filtered, "", "far", "rent/near", { ...defaults, internet, desk });
const cls = activeClasses(base.input.schedule, 1, base.decisions?.[1], rules);

describe("저장한 방과 과거 계약", () => {
  it("공강 이동을 바꿔도 실제 등교 상한 판정이 유지된다", () => {
    const w = structuredClone(base);
    w.study!.walks = { far: { fromSchool: 5, toSchool: 5 } };
    const result = () =>
      recommendAreas(w, data, w.input.filter, {
        ...w.study!.preferences!,
        doorMinutes: 6,
        doorPriority: "required",
      }).rows.find((r) => r.area.areaCode === "goyang")!;
    expect(result().rooms[0]).toMatchObject({
      best: 50,
      toSchool: 30,
      commute: false,
      conflict: true,
    });
    expect(result().match).toBeUndefined();
    delete w.study!.commutes;
    expect(result().rooms[0]).toMatchObject({
      best: 50,
      toSchool: null,
      commute: null,
      confirmed: false,
    });
  });
  it("월세 상한 전후 분모가 일치하고 핀 없는 권역도 남는다", () => {
    const estimate = recommendAreas(base, data, base.input.filter, base.study!.preferences!);
    expect(estimate.rows.map((r) => r.group.count).reduce((a, b) => a + b)).toBe(132);
    expect(estimate.mapped).toBe(61);
    expect(estimate.commuteLimit).toEqual({ term: 1, day: 3, minutes: 70, roundTrip: 30 });
    expect(campusDistance(campusPoint)).toBe("0.0");
    expect(Number(campusDistance(stopPoints.삼송))).toBeLessThan(
      Number(campusDistance(stopPoints.백석)),
    );
    expect(Number(campusDistance(stopPoints.백석))).toBeCloseTo(11.7, 0);
    expect(estimate.count - estimate.mapped).toBe(71);
    expect(estimate.picks.map((p) => p.row.area.areaCode)).toEqual([
      "campus_front",
      "goyang",
      "baekseok_officetel",
    ]);
    expect(estimate.picks[0].row.match?.best).toBe(40);
    expect(estimate.picks[1].row.rooms[0].best).toBe(0);
    const rare = estimate.rows.find((r) => r.area.areaCode === "samsong_officetel")!;
    expect([rare.group.count, rare.base, rare.median, rare.group.rentQuartilesKrw?.[1]]).toEqual([
      1, 32, 660000, 290000,
    ]);
    expect(estimate.picks.some((p) => p.row === rare)).toBe(false);
  });
  it("공강 중 근로와 겹치거나 휴강·날짜별 예외만 남으면 왕복 한도를 추정하지 않는다", () => {
    const busy = importWeek(
      base,
      1,
      [{ kind: "shift", weekday: 3, startMin: 800, endMin: 810, nextDay: false }],
      "append",
    );
    const hint = (w: typeof base) =>
      recommendAreas(w, data, w.input.filter, w.study!.preferences!).commuteLimit;
    expect(hint(busy)).toBeNull();
    const changed = structuredClone(base),
      schedule = changed.input.schedule;
    const wed = attendance(schedule, rules).byTerm[0].dates.filter(
      (d) => new Date(d + "T00:00:00Z").getUTCDay() === 3,
    );
    schedule.remove = wed.slice(1);
    expect(hint(changed)?.roundTrip).toBe(30);
    schedule.classWindows![1]![wed[0]] = { firstClassMin: 660, lastClassMin: 900 };
    expect(hint(changed)).toBeNull();
  });
  it("저장한 경로가 없는 경우와 필수 조건 미충족을 구별한다", () => {
    const v = recommendAreas(freshInput(), data, base.input.filter, {
      ...noPreference,
      restMinutes: 30,
    });
    expect(v.picks.map((x) => x.reason)).not.toContain("저장한 방의 동선");
    const z = recommendAreas(base, data, base.input.filter, {
      ...noPreference,
      doorMinutes: 15,
      doorPriority: "required",
    });
    expect(z.picks[0].row.area.areaCode).toBe("campus_front");
    expect(z.rows.find((x) => x.area.areaCode === "goyang")?.conflict).toBe(true);
    expect(z.picks.map((x) => x.row.area.areaCode)).not.toContain("goyang");
  });
  it("외부 창문 필수는 직접 확인한 방에만 적용하며 교체하면 잊는다", () => {
    const needs = { ...base.study!.preferences!, window: "required" as const };
    const choose = (w: typeof base) =>
      recommendAreas(w, data, w.input.filter, needs).rows.find(
        (r) => r.area.areaCode === "campus_front",
      )!;
    expect(choose(base).match).toBeUndefined();
    expect(choose(base).conflict).toBe(false);
    expect(choose(checkWindow(base, near.id, true)).match?.best).toBe(40);
    const missing = checkWindow(base, near.id, false);
    expect(choose(missing).conflict).toBe(true);
    expect(choose(checkWindow(missing, near.id, null)).conflict).toBe(false);
    const changed = structuredClone(missing);
    saveRoom(changed, { ...near, rentKrw: 440000 }, true, []);
    expect(changed.study?.windows?.[near.id]).toBeUndefined();
    deleteRoom(changed, near.id);
    expect(() => checkWindow(changed, near.id, true)).toThrow();
  });
  it("21가지 필터에서 누락과 중복이 없다", () => {
    for (const dep of [300, 500, 1000])
      for (const price of [25, 40, 45, 50, 55, 65, 70]) {
        const opt = { ...base.input.filter, maxDepositKrw: dep * 10000, maxRentKrw: price * 10000 };
        const x = recommendAreas(base, data, opt, noPreference);
        expect(
          x.mapped + x.rows.filter((r) => !r.area.anchor).reduce((n, r) => n + r.group.count, 0),
        ).toBe(x.count);
        expect(new Set(x.picks.map((p) => p.row.area.areaCode)).size).toBe(x.picks.length);
        expect(x.rows.every((x) => x.base >= x.group.count)).toBe(true);
        expect(x.picks.every((p) => p.row.group.count >= 10)).toBe(true);
      }
  });
  it("필터 밖·버전 변경·이전 예시의 참조를 걸러 낸다", () => {
    const f = { ...base.input.filter, maxRentKrw: 420000 };
    expect(incompatible(base, data, f).map((x) => x.id)).toEqual(["near"]);
    expect(() =>
      askFirst(base, { ...filtered!, snapshotId: "old" }, "", "far", "rent/near", defaults),
    ).toThrow();
    expect(studentDemo(null).input.rent.choices.every((r) => r.source.kind === "manual")).toBe(
      true,
    );
  });
});

describe("주간 일정과 연간 비용을 연결", () => {
  it("4일, 연 112일, 한 주 이동시간과 왕복비, 등교가 없는 근로는 별도", () => {
    const s = base.input.schedule;
    expect(attendance(s, rules).termDays).toEqual([57, 55]);
    const weeks = termWeeks(1, rules);
    expect(weeks[1]).toBe("2027-03-08");
    const extras = base.study!.extras![1]!;
    const week = (i: number, n = 0) => {
      const w = late(n);
      const row = comparisonFor(w, filtered, "").rows.find(
        (x) => x.id === ["rent/near", "rent/far"][i],
      );
      return weekPlan(selectedInput(w), row, [], rules, 1, weeks[1], cls, extras);
    };
    expect(week(0)).toMatchObject({ count: 4, minutes: 80, cost: 0 });
    expect(week(1)).toMatchObject({ count: 4, minutes: 240, cost: 12000 });
    expect(week(1, 1).cost).toBe(30000);
    expect(week(1).days[3].until).toBe(1290);
    expect(week(1).days[2].gaps).toEqual([{ end: 780, next: 850, minutes: 70 }]);
  });
  it("현장 왕복비는 기본 경로만 변경하며 5일의 할증 금액과 도착 시각은 보존", () => {
    const paid = late(5),
      updated = fareQuote(paid, far.id, 4000);
    expect(updated.input.rent.choices[1].dailyMin).toBe(60);
    expect(updated.input.rent.choices[1].overrides).toEqual(paid.input.rent.choices[1].overrides);
    const trip = comparisonFor(updated, filtered, "")
      .rows.find((r) => r.id === "rent/far")
      ?.lines.find((l) => l.item === "travel");
    expect(trip?.krw).toBe(107 * 4000 + 5 * 21000);
    expect(paid.input.rent.choices[1].dailyKrw).toBe(3000);
    expect(fareQuote(base, near.id, 1500).input.rent.choices[0].walking).toBe(false);
    expect(() => fareQuote(base, near.id, -1)).toThrow();
    paid.input.rent.choices[1].pass = { monthlyKrw: 30000, months: [] };
    expect(() => fareQuote(paid, far.id, 0)).toThrow();
  });
  it("공강에 다녀오면 한 번만 금액과 시간이 늘고 적용 불가 날짜는 막는다", () => {
    const choose = (w: typeof base, room = "near", date = "2027-03-10") =>
      middayQuote(w, room, 1, date, knownWalk(room === "near" ? near : far, w), 30, 0);
    const update = choose(base);
    const row = comparisonFor(update, filtered, "").rows.find((r) => r.id === "rent/near")!;
    expect(row.annualMin).toBe(2260);
    expect(row.annualKrw).toBe(6000000);
    expect(weekPlan(selectedInput(update), row, [], rules, 1, "2027-03-08", cls, []).minutes).toBe(
      100,
    );
    expect(() => choose(update)).toThrow();
    expect(() => choose(base, "far")).toThrow();
    expect(() => choose(base, "near", "2027-05-05")).toThrow();
  });
  it("공강 왕복을 변경할 때 직접 지정한 예외는 건드리지 않는다", () => {
    const date = "2027-03-10",
      manual = "2027-03-11";
    const w = structuredClone(base),
      room = w.input.rent.choices[0];
    room.overrides = [{ when: { date: manual }, use: { dailyKrw: 5500, dailyMin: 70 } }];
    const walk = knownWalk(room, w);
    const added = middayQuote(w, room.id, 1, date, walk, 30, 3300);
    const current = added.input.rent.choices[0];
    expect(savedMidday(current, date)).toMatchObject({ extraKrw: 3300 });
    expect(savedMidday(current, manual)).toBeUndefined();
    expect(() => changeMidday(added, room.id, manual, "remove")).toThrow();
    const kept = changeMidday(added, room.id, date, "keep");
    expect(savedMidday(kept.input.rent.choices[0], date)?.fixed).toBe(true);
    expect(savedMidday(current, date)?.fixed).toBeUndefined();
    const removed = changeMidday(kept, room.id, date, "remove");
    expect(removed.input.rent.choices[0].overrides).toEqual(room.overrides);
    removed.input.schedule.remove.push(date);
    expect(() => middayQuote(removed, room.id, 1, date, walk, 30, 3300)).toThrow();
  });
  it("휴강·보강일과 기존 예외는 신규 근로일 선택에서 제외한다", () => {
    expect(nights.slice(0, 9).at(-1)).toBe("2027-05-06");
    expect(nights).not.toContain("2027-05-13");
    const next = late(1);
    const room = next.input.rent.choices[1];
    expect(shiftDates(next, room, 1)).not.toContain("2027-03-11");
    expect(() => shiftQuote(next, "far", 1, [nights[0]], 20000, 60)).toThrow();
    expect(() => shiftQuote(base, "far", 1, [nights[0], nights[0]], 20000, 60)).toThrow();
    expect(() => shiftQuote(base, "far", 1, [nights[0]], -1, 60)).toThrow();
    next.input.schedule.remove.push(nights[1]);
    next.input.schedule.add.push(nights[2]);
    expect(shiftDates(next, room, 1)).not.toContain(nights[1]);
    expect(shiftDates(next, room, 1)).not.toContain(nights[2]);
  });
  it("실제 수업 블록만으로 공강과 비대칭 왕복 시간을 계산한다", () => {
    const intervals = gapsBetween(cls, [], 3)!;
    expect(gapsBetween(null, [], 3)).toBeNull();
    expect(
      gapsBetween(
        cls,
        [{ kind: "shift", weekday: 3, startMin: 810, endMin: 820, nextDay: false }],
        3,
      ),
    ).toEqual([]);
    const run = (fromSchool: number, toSchool: number | null) =>
      homeBreak(intervals[0], { fromSchool, toSchool }, 30, 10);
    expect(run(10, 10)).toEqual({
      reach: 790,
      leave: 830,
      available: 40,
      feasible: true,
      deficit: 0,
    });
    expect(run(30, 30)).toMatchObject({ available: 0, deficit: 30, feasible: false });
    expect(run(10, 20)?.feasible).toBe(true);
    expect(run(15, 16)?.deficit).toBe(1);
    expect(run(15, null)).toBeNull();
    expect(() => run(-1, 3)).toThrow();
    const changed = structuredClone(base.input.schedule);
    changed.classWindows![1]![3].lastClassMin = 950;
    expect(activeClasses(changed, 1, base.decisions?.[1], rules)).toBeNull();
  });
  it("짧은 시간표 조각을 기존 요일에 합치며 일치하지 않는 항목은 되돌린다", () => {
    const row: Block = { kind: "class", weekday: 5, startMin: 600, endMin: 660, nextDay: false };
    const w = importWeek(base, 1, [row], "append");
    expect(w.input.schedule.weekdays).toEqual([1, 2, 3, 4, 5]);
    expect(w.input.schedule.secondWeekdays).toEqual([1, 2, 3, 4]);
    expect(base.input.schedule.weekdays).toEqual([1, 2, 3, 4]);
    expect(() => importWeek(w, 1, [row], "append")).toThrow();
    expect(() =>
      importWeek(
        base,
        1,
        [{ ...row, weekday: 4, kind: "shift", startMin: 900, endMin: 960 }],
        "append",
      ),
    ).toThrow();
    expect(() => importWeek(base, 2, [{ ...row, weekday: 6 }], "replace")).toThrow();
    const other = importWeek(base, 1, [{ ...row, weekday: 7, kind: "shift" }], "replace");
    expect(other.input.schedule).toEqual(base.input.schedule);
    expect(other.study!.extras![1]?.length).toBe(1);
  });
  it("다음 날·일요일 자정 경계 충돌을 감지한다", () => {
    const night: Block = { kind: "shift", weekday: 7, startMin: 1380, endMin: 90, nextDay: true };
    const early: Block = { kind: "class", weekday: 1, startMin: 60, endMin: 180, nextDay: false };
    expect(() => checkBlocks([night, early])).toThrow();
    expect(() => checkBlocks([night, { ...early, startMin: 90 }])).not.toThrow();
    const lateJob = { ...night, kind: "shift" as const, weekday: 4 };
    const wk = weekPlan(selectedInput(base), undefined, [], rules, 1, "2027-03-08", cls, [lateJob]);
    expect(wk.days[3].until).toBe(1530);
    const morning = weekPlan(selectedInput(base), undefined, [], rules, 1, "2027-03-08", cls, [
      { ...lateJob, weekday: 7 },
      { kind: "shift", weekday: 2, startMin: 465, endMin: 535, nextDay: false },
    ]);
    expect(morning.days[0].since).toBe(550);
    expect(morning.days[1].since).toBe(465);
    expect(timeOf(morning.days[1].since! - 30 - 10)).toBe("07:05");
    expect(timeOf(wk.days[3].until + 30)).toBe("다음 날 02:00");
    expect(wk.days[3].other[0]).toEqual(lateJob);
    expect(wk.days[4].other[0]).toMatchObject({ startMin: 0, endMin: 90, nextDay: false });
    expect(() =>
      checkBlocks([lateJob, { ...early, kind: "other", weekday: 4, startMin: 1430, endMin: 1439 }]),
    ).toThrow();
    expect(timeOf(1510)).toBe("다음 날 01:10");
    expect(timeOf(-5)).toBe("전날 23:55");
  });
});

describe("확인 항목별 비용 비교", () => {
  it("미확인은 0원이 아니며 확인 전에는 기존 비용을 유지한다", () => {
    const pre = structuredClone(base);
    const p = pair(0);
    expect(p).toMatchObject({
      reference: 6000000,
      low: 5856000,
      high: 6156000,
      ifReference: 144000,
      ifTarget: 156000,
      question: "internet",
    });
    expect(p.choices.map((x) => x.after)).toEqual([0, 96000]);
    expect(base).toEqual(pre);
    expect(
      comparisonFor(base, filtered, "").rows.find((r) => r.id === "rent/far")?.annualKrw,
    ).toBeNull();
    expect(pair(5, 0)).toMatchObject({ question: "desk", risk: 6000 });
    expect(pair(8)).toMatchObject({ outcome: "referenceOrTie", question: null });
    expect(pair(8, 0, 0).outcome).toBe("tie");
    expect(pair(9)).toMatchObject({ outcome: "reference", question: null });
    expect(pair(0, 20000).question).toBeNull();
  });
  it("90가지 비용 조합의 최소 최대후회 값을 별도 전수 계산과 대조한다", () => {
    for (let n = 0; n <= 9; n++)
      for (const internet of [null, 0, 20000])
        for (const desk of [null, 0, 60000]) {
          const p = pair(n, internet, desk);
          const values = [0, 20000].flatMap((i) =>
            [0, 60000].flatMap((j) =>
              (internet === null || internet === i) && (desk === null || desk === j)
                ? [5856000 + n * 18000 + i * 12 + j]
                : [],
            ),
          );
          const risk = (xs: number[]) =>
            Math.min(
              ...["target", "ref"].map((k) =>
                Math.max(...xs.map((v) => (k === "target" ? v : 6000000) - Math.min(v, 6000000))),
              ),
            );
          expect([p.low, p.high, p.risk]).toEqual([
            Math.min(...values),
            Math.max(...values),
            risk(values),
          ]);
          for (const x of p.choices) {
            const distinct = new Set(p.rows.map((r) => r[x.key]));
            expect(x.after).toBe(
              Math.max(
                ...[...distinct].map((v) =>
                  risk(p.rows.filter((r) => r[x.key] === v).map((r) => r.target)),
                ),
              ),
            );
          }
        }
  });
  it("세 시간표와 늦은 근로 귀가 0~12회의 156가지 연간 비용을 대조한다", () => {
    const counts = { skip: 0, one: 0, two: 0 };
    for (const [days, expected] of [
      [[2, 3, 4], 85],
      [[1, 2, 3, 4], 112],
      [[1, 2, 3, 4, 5], 142],
    ] as const) {
      const blocks: Block[] = days.map((weekday) => ({
        kind: "class",
        weekday,
        startMin: 550,
        endMin: 980,
        nextDay: false,
      }));
      blocks.push({ kind: "shift", weekday: 4, startMin: 1080, endMin: 1290, nextDay: false });
      const schedule = importWeek(importWeek(base, 1, blocks, "replace"), 2, blocks, "replace");
      expect(attendance(schedule.input.schedule, rules).days).toBe(expected);
      const dates = shiftDates(schedule, far, 1).filter((d) => d >= "2027-03-08");
      expect(dates.length).toBeGreaterThanOrEqual(12);
      for (let n = 0; n <= 12; n++) {
        const w = n ? shiftQuote(schedule, far.id, 1, dates.slice(0, n), 21000, 60) : schedule;
        const ask = (internet: number | null) =>
          askFirst(w, filtered, "", far.id, "rent/near", { ...defaults, internet });
        const first = ask(null);
        expect(first.rows).toHaveLength(4);
        for (const row of first.rows) {
          expect(row.reference).toBe(6000000);
          const travel = (expected - n) * 3000 + n * 21000;
          expect(row.target).toBe((420000 + 40000 + row.internet) * 12 + row.desk + travel);
        }
        if (!first.question) {
          counts.skip++;
          continue;
        }
        expect(first.question).toBe("internet");
        const followUp = [ask(0), ask(20000)];
        expect(first.choices[0].after).toBe(Math.max(...followUp.map((x) => x.risk)));
        if (followUp.some((x) => x.question === "desk")) counts.two++;
        else counts.one++;
      }
    }
    expect(counts).toEqual({ skip: 15, one: 15, two: 9 });
  });
  it("일부 계산 실패·기준 방 변경·가정 누락은 승자를 만들지 않는다", () => {
    const cases = pair(0).rows;
    expect(questionPlan(cases.slice(1), ["desk", "internet"])).toBeNull();
    expect(
      questionPlan(
        cases.map((r, i) => ({ ...r, reference: r.reference + i })),
        ["desk", "internet"],
      ),
    ).toBeNull();
    expect(() =>
      askFirst(base, filtered, "", "near", "rent/far", { ...defaults, base: 50000 }),
    ).toThrow();
    expect(() =>
      askFirst(base, filtered, "", "far", "rent/near", { ...defaults, deskOption: null }),
    ).toThrow();
    expect(() => askFirst(base, filtered, "2", "far", "rent/near", defaults)).toThrow();
  });
  it("인터넷을 기본 관리비에 정확히 한 번 합치고 구매는 한 번만 더한다", () => {
    const step1 = updateCosts(late(5), "far", { ...defaults, internet: 0 });
    const step2 = updateCosts(step1, "far", { ...defaults, internet: 0, desk: 60000 });
    const step3 = updateCosts(step2, "far", { ...defaults, internet: 20000, desk: 60000 });
    const cost = (w: typeof base) =>
      comparisonFor(w, filtered, "").rows.find((r) => r.id === "rent/far");
    expect(cost(step1)?.annualKrw).toBeNull();
    expect(step1.input.rent.choices[1].monthlyBillsKrw).toBe(40000);
    expect(cost(step2)).toMatchObject({
      annualKrw: 6006000,
      refundableKrw: 5000000,
      upfrontKrw: 5460000,
    });
    expect(cost(step3)?.annualKrw).toBe(6246000);
    expect(step3.input.rent.choices[1].extras?.length).toBe(1);
    expect(step3.input.rent.choices[1].overrides?.length).toBe(5);
    expect(step3.input.rent.choices[0]).toEqual(near);
  });
  it("일반 방은 한 항목을 확인해도 물어보지 않은 지출이 생기지 않는다", () => {
    const bills = updateCosts(base, near.id, { ...visitDefaults(base, near), base: 55000 });
    expect(bills.input.rent.choices[0].monthlyBillsKrw).toBe(55000);
    expect(bills.input.rent.choices[0].extras).toBeUndefined();
    expect(
      comparisonFor(bills, filtered, "").rows.find((r) => r.id === "rent/near")?.annualKrw,
    ).toBe(6060000);
    const inherited = structuredClone(base);
    delete inherited.input.rent.choices[0].monthlyBillsKrw;
    inherited.input.rent.monthlyBillsKrw = 39000;
    const owned = updateCosts(inherited, near.id, {
      ...visitDefaults(inherited, inherited.input.rent.choices[0]),
      desk: 0,
    });
    expect(owned.input.rent.choices[0].monthlyBillsKrw).toBeUndefined();
    owned.input.rent.monthlyBillsKrw = 41000;
    expect(knownCosts(owned, owned.input.rent.choices[0])?.base).toBe(41000);
  });
  it("현장 확인 중 가정한 비용은 미정으로 두고, 계약을 고친 뒤 인터넷 재합산을 막는다", () => {
    const costs = visitDefaults(base, near);
    const first = updateCosts(base, near.id, { ...costs, internet: 20000, deskOption: 60000 });
    expect(
      comparisonFor(first, filtered, "").rows.find((x) => x.id === "rent/near")?.annualKrw,
    ).toBeNull();
    const applied = updateCosts(base, near.id, { ...costs, internet: 20000 });
    const same = applied.input.rent.choices[0];
    expect(same.monthlyBillsKrw).toBe(70000);
    expect(editableVisit(applied, same)).toBe(true);
    expect(editableVisit(applied, { ...same, rentKrw: 400000 })).toBe(false);
    expect(editableVisit(applied, { ...same, rentKrw: 400000, monthlyBillsKrw: 50000 })).toBe(true);
  });
  it("복잡한 비용과 타인이 입력한 비용은 덮어쓰지 않는다", () => {
    const room = structuredClone(far);
    room.sharing = { people: 2 };
    expect(editableVisit(base, room)).toBe(false);
    expect(knownCosts(base, { ...room, rentKrw: 430000 })).toBeUndefined();
    expect(
      editableVisit(base, {
        ...near,
        extras: [{ label: "인터넷", kind: "expense", unitKrw: 3000, frequency: "once" }],
      }),
    ).toBe(false);
    const w = structuredClone(base);
    saveRoom(w, { ...far, areaCode: "campus_front" }, true, []);
    expect(knownWalk(w.input.rent.choices[1], w).fromSchool).toBeNull();
    deleteRoom(w, "far");
    expect(w.study?.visits?.far).toBeUndefined();
    expect(roomLabel(near, data.areas, base.input.rent.choices)).toContain("학교 앞");
  });
  it("보이는 사물과 명시된 청구 근거를 구별한다", () => {
    const spoken: AnswerFields = {
      field: "desk",
      claim: "present",
      amountKrw: null,
      frequency: "unknown",
      scope: "unknown",
      issue: "none",
      excerpt: "책상이 보여요",
      correction: false,
    };
    expect(costPatch("desk", spoken)).toBeNull();
    expect(costPatch("internet", spoken)).toBeNull();
    const price: AnswerFields = {
      ...spoken,
      field: "internet",
      claim: "priced",
      excerpt: "인터넷 월 2만 원",
      frequency: "month",
      amountKrw: 20000,
    };
    expect(costPatch("internet", price)).toBeNull();
    expect(costPatch("internet", { ...price, scope: "room" })).toEqual({ internet: 20000 });
    expect(costPatch("internet", { ...price, scope: "room", frequency: "once" })).toBeNull();
  });
});
