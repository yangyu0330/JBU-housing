import { describe, it, expect } from "vitest";
import { demoInput, rules } from "@/config";
import { notices, parseNotice } from "@/config/shuttles";
import { practiceExample } from "@/config/journey-example";
import { attendance, weekday } from "@/domain/calendar";
import { compare } from "@/domain/compare";
import { type ClassDay, type ShuttleTrip, selectShuttle } from "@/domain/shuttle";
import { classTiming, emptyJourney, journeyDay, validateJourney } from "@/domain/journey";
import { satisfies, timeRanking } from "@/domain/mobility";

const date = "2027-03-02";
const day: ClassDay = {
  date,
  firstClassMin: 540,
  lastClassMin: 1020,
  reachStopMin: 500,
  walkToClassMin: 5,
  walkToStopMin: 7,
  bufferMin: 5,
};
const published: ShuttleTrip = {
  year: 2027,
  term: 1,
  weekdays: [2],
  direction: "toSchool",
  stop: "삼송",
  departMin: 510,
  arriveMin: 530,
  durationMin: null,
  fareKrw: 0,
  basis: "notice",
  sourceUrl: "https://example.org/notice",
};

describe("P02 · 노선·경유·운행기간", () => {
  it("대곡 등교, 미경유 원흥, 다른 기점·방향·요일·학기·연도, 기간 밖을 제외한다", () => {
    expect(selectShuttle([{ ...published, stop: "대곡" }], day, 1, "대곡", "toSchool").status).toBe(
      "unavailable",
    );
    const won = { ...published, stop: "원흥" as const };
    expect(selectShuttle([published, won], day, 1, "원흥", "toSchool").status).toBe("unavailable");
    expect(selectShuttle([{ ...won, via: true }], day, 1, "원흥", "toSchool").status).toBe(
      "matched",
    );
    const mixed: ShuttleTrip[] = [
      { ...published, direction: "fromSchool" },
      { ...published, term: 2 },
      { ...published, year: 2026 },
      { ...published, weekdays: [1] },
      { ...published, start: "2027-03-03" },
      { ...published, end: "2027-03-01" },
    ];
    expect(selectShuttle(mixed, day, 1, "삼송", "toSchool").status).toBe("unavailable");
    expect(
      selectShuttle([{ ...published, start: date, end: date }], day, 1, "삼송", "toSchool").status,
    ).toBe("matched");
  });
  it("지난 공지 52편의 정류장별 69개 시각은 조회만 가능하고 올해 자동 반영하지 않는다", () => {
    expect(notices).toHaveLength(69);
    expect(notices.filter((t) => t.stop === "대곡" && t.direction === "toSchool")).toHaveLength(0);
    expect(notices.filter((t) => t.stop === "원흥" && t.via)).toHaveLength(6);
    expect(
      notices.filter((t) => t.stop === "원흥" && t.direction === "toSchool")[0].departMin,
    ).toBe(505);
    expect(notices.filter((t) => t.stop === "백석").every((t) => t.arriveMin === null)).toBe(true);
    expect(rules.shuttles).toHaveLength(0);
    expect(selectShuttle(notices, day, 1, "삼송", "toSchool").status).toBe("unavailable");
    const former = { ...day, date: "2026-09-01", firstClassMin: 545 };
    expect(selectShuttle(notices, former, 2, "원흥", "toSchool")).toMatchObject({
      status: "matched",
      ride: { trip: { departMin: 505 }, arriveMin: 535 },
    });
  });
  it("공지 변환에서 정류장과 잘못된 도착 시각을 검증한다", () => {
    const source = {
      year: 2027,
      term: 1,
      start: date,
      end: "2027-06-14",
      weekdays: [2],
      sourceUrl: published.sourceUrl,
      fareKrw: null,
    };
    const entry = { line: "삼송", depart: "08:30", arrive: "08:50" };
    const make = (stop: string, trip: unknown) =>
      parseNotice({ ...source, routes: [{ stop, direction: "toSchool", trips: [trip] }] });
    expect(make("삼송", entry)[0]).toMatchObject({
      departMin: 510,
      arriveMin: 530,
      basis: "notice",
      fareKrw: null,
    });
    expect(() => make("원흥", entry)).toThrow();
    expect(() => make("대곡", entry)).toThrow();
    expect(() => make("삼송", { ...entry, arrive: "08:20" })).toThrow();
    expect(() => make("삼송", { ...entry, depart: "27:00" })).toThrow();
  });
});

describe("P03~P05 · 방향별 수업과 대기", () => {
  it("정류장 도착, 강의실 이동, 여유까지 맞는 가장 늦은 등교편을 고른다", () => {
    const early = { ...published, departMin: 500, arriveMin: 525 };
    const late = { ...published, departMin: 515, arriveMin: 531 };
    expect(selectShuttle([early, late, published], day, 1, "삼송", "toSchool")).toMatchObject({
      status: "matched",
      ride: { trip: published, waitMin: 10, rideMin: 20 },
    });
    expect(
      selectShuttle([early, late], { ...day, reachStopMin: 501 }, 1, "삼송", "toSchool").status,
    ).toBe("missed");
    expect(selectShuttle([published], { ...day, bufferMin: 6 }, 1, "삼송", "toSchool").status).toBe(
      "missed",
    );
  });
  it("P03 · 마지막 편을 놓치면 등교를 보존하고 유료 하교만 더한다", () => {
    const journey = practiceExample();
    journey.toSchool.shuttle!.link.fareKrw = 500;
    journey.fromSchool.shuttle!.link.fareKrw = 200;
    const normal = journeyDay(journey, date, 1);
    journey.classes.lastClassMin = 1140;
    const late = journeyDay(journey, date, 1);
    expect(late.toSchool).toEqual(normal.toSchool);
    expect(late.fromSchool).toMatchObject({
      kind: "fallback",
      reason: "missed",
      extraKrw: 1400,
      fareKrw: 1600,
    });
    expect(late.fareKrw).toBe(2100);
    expect(late.durationMin).toBe(77);
    journey.fromSchool.direct.fareKrw = null;
    expect(journeyDay(journey, date, 1)).toMatchObject({ fareKrw: null, durationMin: 77 });
  });
  it("P04 · 출발만 있으면 미확인, 직접 시간은 예상, 공지 도착은 우선하며 운임은 독립적이다", () => {
    const departure = { ...published, arriveMin: null, basis: "unknown" as const, fareKrw: null };
    const journey = practiceExample();
    const shuttle = journey.toSchool.shuttle!;
    shuttle.services = [];
    expect(journeyDay(journey, date, 1, [departure]).toSchool).toMatchObject({
      kind: "fallback",
      fareKrw: 1600,
      reason: "unknown",
    });
    shuttle.estimatedRideMin = 18;
    expect(journeyDay(journey, date, 1, [departure]).toSchool).toMatchObject({
      kind: "shuttle",
      fareKrw: null,
      durationMin: 40,
      ride: { basis: "estimate", arriveMin: 528 },
    });
    expect(journeyDay(journey, date, 1, [published]).toSchool).toMatchObject({
      kind: "shuttle",
      fareKrw: 0,
      ride: { basis: "notice", arriveMin: 530 },
    });
    expect(
      journeyDay(journey, date, 1, [{ ...published, arriveMin: null, durationMin: 19 }]).toSchool,
    ).toMatchObject({ ride: { basis: "notice", arriveMin: 529 } });
  });
  it("P05 · 17:00 종료 후 7분 이동, 17:20 승차 대기 13분, 승차 30분과 하차 후 5분은 55분이다", () => {
    const journey = practiceExample();
    journey.fromSchool.shuttle!.services.reverse();
    expect(journeyDay(journey, date, 1).fromSchool).toMatchObject({
      kind: "shuttle",
      durationMin: 55,
      beforeMin: 7,
      afterMin: 5,
      ride: { trip: { departMin: 1040 }, waitMin: 13, rideMin: 30 },
    });
    journey.classes.lastClassMin = 1033;
    expect(journeyDay(journey, date, 1).fromSchool).toMatchObject({
      durationMin: 42,
      ride: { waitMin: 0 },
    });
  });
  it("잘못된 시각, 자정 너머, 경유 미확인, 음수 요금은 확정할 수 없다", () => {
    const journey = practiceExample();
    const service = journey.fromSchool.shuttle!.services[0];
    service.departMin = 1430;
    expect(() => validateJourney(journey)).toThrow();
    service.departMin = 1025;
    journey.fromSchool.shuttle!.stop = "원흥";
    expect(() => validateJourney(journey)).toThrow();
    service.via = true;
    journey.fromSchool.shuttle!.services[1].via = true;
    journey.toSchool.direct.fareKrw = -1;
    expect(() => validateJourney(journey)).toThrow();
    journey.toSchool.direct.fareKrw = 0;
    journey.classes.firstClassMin = 1030;
    expect(() => validateJourney(journey)).toThrow();
  });
});

describe("P1 · 1년 비교", () => {
  function setup() {
    const input = demoInput();
    input.plans = input.plans.slice(0, 2);
    input.home!.journey = practiceExample();
    return input;
  }
  const home = (input: ReturnType<typeof setup>) =>
    compare(input, rules, null).base.rows.find((r) => r.id === "home")!;
  it("야간 실습 예시의 연간 지출, 운임 절감, 등하교별 탑승과 시간", () => {
    const input = setup();
    expect(home(input)).toMatchObject({
      annualKrw: 0,
      annualMin: 97 * 112,
      mobility: { rides: 224, estimatedRides: 224, savedKrw: 3200 * 112, longestMin: 55 },
    });
    input.home!.journey!.classes.lastClassMin = 1140;
    expect(home(input)).toMatchObject({
      annualKrw: 1600 * 112,
      annualMin: 77 * 112,
      mobility: { rides: 112, missed: 112, missedExtraKrw: 1600 * 112, savedKrw: 1600 * 112 },
    });
    delete input.home!.journey;
    expect(home(input)).toMatchObject({ annualKrw: 22000 * 112, annualMin: 180 * 112 });
  });
  it("시간표 원본과 등교는 보존하고 하교에만 요일별 경로 우선 설정을 쓴다", () => {
    const input = setup();
    const j = input.home!.journey!;
    const saved = { firstClassMin: 540, lastClassMin: 840 };
    input.schedule = {
      weekdays: [1],
      add: [],
      remove: [],
      classWindows: {
        1: { 1: saved, "2027-03-08": { ...saved, lastClassMin: 900 } },
        2: { 1: saved },
      },
    };
    j.byWeekday = { 1: { lastClassMin: 1140 } };
    const timing = () => classTiming(j, "2027-03-08", 1, input.schedule);
    expect(timing()).toMatchObject({ source: "시간표", classes: { lastClassMin: 900 } });
    expect(home(input).annualKrw).toBe(0);
    j.preferRouteEnd = true;
    expect(timing()).toMatchObject({
      source: "요일별 경로",
      classes: { firstClassMin: 540, lastClassMin: 1140 },
    });
    expect(home(input)).toMatchObject({ annualKrw: 43200, mobility: { rides: 27, missed: 27 } });
    expect(input.schedule.classWindows![1]!["2027-03-08"].lastClassMin).toBe(900);
    delete j.byWeekday;
    j.classes.lastClassMin = null;
    expect(timing()).toMatchObject({ source: "시간표", classes: { lastClassMin: 900 } });
  });
  it("요일별 수업과 특정 날짜 경로 예외, 휴강·주말 보강을 실제 날짜에 적용한다", () => {
    const input = setup();
    input.home!.journey!.byWeekday = { 2: { lastClassMin: 1140 } };
    input.home!.overrides = [{ when: { date }, use: { dailyKrw: 100, dailyMin: 10 } }];
    input.schedule.remove = ["2027-03-03"];
    input.schedule.add = ["2027-03-06"];
    const tuesdays = attendance(input.schedule, rules)
      .byTerm.flatMap((t) => t.dates)
      .filter((d) => weekday(d) === 2).length;
    const row = home(input);
    expect(row.annualKrw).toBe(100 + (tuesdays - 1) * 1600 + 3200);
    expect(row.mobility).toMatchObject({
      days: 112,
      resolvedDays: 111,
      unknownTime: true,
      missed: tuesdays - 1,
    });
    expect(compare(input, rules, null).base.dormGraph).toBeNull();
  });
  it("왕복을 나누거나 편도를 복제하지 않고, 비용과 시간을 독립 평가한다", () => {
    const input = setup();
    const journey = (input.home!.journey = emptyJourney());
    journey.toSchool.direct = { durationMin: 20, fareKrw: 1500 };
    expect(home(input)).toMatchObject({ annualMin: null, annualKrw: null });
    journey.fromSchool.direct.durationMin = 80;
    expect(home(input)).toMatchObject({ annualMin: 11200, annualKrw: null });
    journey.fromSchool.direct = { durationMin: null, fareKrw: 1100 };
    expect(home(input)).toMatchObject({ annualMin: null, annualKrw: 2600 * 112 });
  });
  it("정기권 선택 월만 편도별 추가 운임과 월 단가를 적용한다", () => {
    const input = setup();
    const journey = (input.home!.journey = emptyJourney());
    journey.toSchool.direct = { durationMin: 20, fareKrw: 1500, passKrw: 0 };
    journey.fromSchool.direct = { durationMin: 20, fareKrw: 1100, passKrw: 100 };
    input.home!.pass = { months: ["2027-03"], monthlyKrw: 60000, regularKrw: 9999 };
    const march = attendance(input.schedule, rules).byTerm[0].dates.filter((d) =>
      d.startsWith("2027-03"),
    ).length;
    expect(home(input).annualKrw).toBe(60000 + 100 * march + 2600 * (112 - march));
    delete journey.fromSchool.direct.passKrw;
    expect(home(input).annualKrw).toBeNull();
  });
  it("필터에서 미확인과 조건 초과, 등하교·미등교 요일을 구분한다", () => {
    const input = setup();
    input.home!.journey!.byWeekday = { 2: { lastClassMin: 1140 } };
    const summary = home(input).mobility;
    const base = { maxMin: 55, weekdays: [2], direction: "both" as const };
    expect(satisfies(summary, base)).toBe("excluded");
    expect(satisfies(summary, { ...base, direction: "toSchool" })).toBe("match");
    expect(satisfies(summary, { ...base, weekdays: [1] })).toBe("match");
    expect(satisfies(summary, { ...base, weekdays: [1], maxMin: 54 })).toBe("excluded");
    expect(satisfies(summary, { ...base, weekdays: [5] })).toBe("unknown");
    delete input.home!.journey;
    expect(satisfies(home(input).mobility, { ...base, weekdays: [] })).toBe("unknown");
  });
  it("시간 환산은 원 단위 반올림 전 순위, 공동 순위, 미완성 제외를 지킨다", () => {
    const rows = [
      { id: "A", annualKrw: 100, annualMin: 1 },
      { id: "B", annualKrw: 100, annualMin: 0 },
      { id: "C", annualKrw: null, annualMin: 0 },
      { id: "D", annualKrw: 1, annualMin: null },
    ];
    expect(timeRanking(rows, 1)).toEqual([
      { id: "B", rank: 1, adjustedKrw: 100 },
      { id: "A", rank: 2, adjustedKrw: 100 },
    ]);
    expect(timeRanking(rows, 0).map((s) => s.rank)).toEqual([1, 1]);
    expect(timeRanking(rows, 12000)[1].adjustedKrw).toBe(300);
  });
});

describe("시간표 수정 경계", () => {
  it("같은 학기와 요일에 겹치는 예상편만 거절한다", () => {
    const journey = practiceExample();
    const services = journey.toSchool.shuttle!.services;
    services[0].term = 1;
    services.push({ ...services[0], term: 2, fareKrw: 500 });
    expect(() => validateJourney(journey)).not.toThrow();
    expect(journeyDay(journey, date, 1).fareKrw).toBe(0);
    expect(journeyDay(journey, "2027-08-30", 2).fareKrw).toBe(500);
    services[1].term = "both";
    expect(() => validateJourney(journey)).toThrow("겹치는 예상편");
    services[1].weekdays = [6];
    expect(() => validateJourney(journey)).not.toThrow();
  });
  it("등교가 불가능한 날도 독립적인 하교편과 비용을 보존한다", () => {
    const journey = practiceExample();
    journey.classes.reachStopMin = 511;
    expect(journeyDay(journey, date, 1)).toMatchObject({
      toSchool: { kind: "fallback", reason: "missed", fareKrw: 1600 },
      fromSchool: { kind: "shuttle", durationMin: 55 },
      fareKrw: 1600,
      durationMin: 95,
    });
    journey.classes.reachStopMin = null;
    expect(journeyDay(journey, date, 1).toSchool).toMatchObject({
      kind: "fallback",
      reason: "unknown",
    });
  });
  it("등교일이 달라져도 일정한 편도 요금의 그래프와 비교표가 일치한다", () => {
    const input = demoInput();
    input.plans = input.plans.slice(0, 2);
    input.home!.journey = emptyJourney();
    input.home!.journey.toSchool.direct = { fareKrw: 9500, durationMin: 40 };
    input.home!.journey.fromSchool.direct = { fareKrw: 11000, durationMin: 65 };
    for (const weekdays of [
      [1, 2, 3, 4],
      [1, 2, 3, 4, 5],
      [2, 3, 4],
    ]) {
      input.schedule.weekdays = weekdays;
      const { base, days } = compare(input, rules, null);
      const cash = base.rows.find((r) => r.id === "home")!.annualKrw;
      expect(cash).toBe(20500 * days);
      expect(base.dormGraph?.points[days - 1].homeKrw).toBe(cash);
    }
  });
});
