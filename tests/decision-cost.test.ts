import { describe, it, expect } from "vitest";
import { demoInput, rules } from "@/config";
import { attendance } from "@/domain/calendar";
import { annualPrices, termPrices, summarizeCosts } from "@/domain/decision-cost";
import { expandTimetables, initialDraft, type Timetable } from "@/domain/schedule-options";
import { decisionExample, baekseokExample } from "@/features/decision/example";
import { previewInput } from "@/features/decision/cost-panel";
import { classOn, journeyDay } from "@/domain/journey";
import { dormCharges } from "@/domain/plans";
import { run } from "./support";

const get = () => {
  const { input, decisions } = decisionExample();
  const draft = decisions![1]!;
  const options = expandTimetables(input.schedule, 1, draft, rules).options;
  const prices = (option: Timetable, award = true) =>
    termPrices(previewInput(input, option), rules, 1, draft, [1], award);
  return { input, draft, options, prices };
};
describe("수강신청 전 비용", () => {
  it("A01 · 1학기만 변경하고 두 학기 등교일과 연간 교통비 검증", () => {
    const { input, options } = get();
    const results = options.map((o) => run(previewInput(input, o)));
    expect(results.map((v) => v.termDays)).toEqual([
      [43, 55],
      [57, 55],
    ]);
    expect(results.map((v) => annualPrices(v.base).prices.home)).toEqual([2156000, 2464000]);
    expect(input.schedule.weekdays).toEqual([1, 2, 3, 4]);
    const same = demoInput().schedule;
    const d = initialDraft(same, 1);
    d.fixed = [2, 3, 4];
    expect(expandTimetables(same, 1, d, rules).options[0].schedule.secondWeekdays).toEqual([
      1, 2, 3, 4,
    ]);
    expect(same.secondWeekdays).toBeUndefined();
  });
  it("A02 · 수업 하나 때문에 역전되는 비용과 최대 지출", () => {
    const { prices, options } = get();
    const cases = options.map((option) => ({ option, prices: prices(option) }));
    expect(cases.map((c) => c.prices)).toEqual([
      { home: 946000, dorm: 1210000 },
      { home: 1254000, dorm: 1210000 },
    ]);
    const report = summarizeCosts(cases)!;
    expect(report.common).toEqual([]);
    expect(report.changes[0]).toMatchObject({ index: 0, tie: false, impact: 308000 });
    expect(report.leastRisk).toMatchObject([{ id: "home", amount: 44000 }]);
    const withRoom = summarizeCosts(
      cases.map((c, i) => ({ ...c, prices: { ...c.prices, unrelated: i ? 9900000 : 4600000 } })),
    )!;
    expect(withRoom.changes[0].impact).toBe(308000);
    expect(report.worst.map((w) => w.amount)).toEqual([44000, 264000]);
  });
  it("A03 · 장학금 미수령 시 두 경우 모두 통학", () => {
    const { prices, options } = get();
    const result = summarizeCosts(
      options.map((option) => ({ option, prices: prices(option, false) })),
    )!;
    expect(result.common).toEqual(["home"]);
    expect(result.worst.map((w) => w.amount)).toEqual([0, 464000]);
    expect(result.changes).toEqual([]);
  });
  it("A04 · 동률과 납부액 분리", () => {
    const { input, draft, options } = get();
    input.schedule.remove = attendance(input.schedule, rules).byTerm[0].dates.slice(0, 2);
    const dorm = input.dorm!.terms[0];
    dorm.paidAtEntryKrw = 300000;
    const prices = termPrices(input, rules, 1, draft, [1], true);
    expect(prices).toEqual({ home: 1210000, dorm: 1210000 });
    expect(dormCharges(dorm, rules.terms[0]).due).toBe(1000000);
    expect(summarizeCosts([{ prices, option: options[0] }])!.common).toEqual(["home", "dorm"]);
  });
  it("A05 · 같은 요일의 첫 수업, 강의실 변경이 등교편과 운임만 변경", () => {
    const { input, draft } = get();
    const j = baekseokExample();
    j.toSchool.direct.fareKrw = 2000;
    draft.courses[0].sections[0].blocks = [
      { weekday: 2, startMin: 510, endMin: 545, room: "세종", walkMin: 15 },
    ];
    const [a, b] = expandTimetables(input.schedule, 1, draft, rules).options;
    expect(a.days).toBe(b.days);
    const day = "2027-03-02";
    expect(classOn(j, day, 1, b.schedule)).toMatchObject({
      firstClassMin: 510,
      lastClassMin: 1020,
      walkToClassMin: 15,
    });
    expect(classOn(j, "2027-08-31", 2, b.schedule).firstClassMin).toBe(610);
    expect([a, b].map((o) => journeyDay(j, day, 1, [], false, o.schedule).fareKrw)).toEqual([
      0, 2000,
    ]);
    input.home!.journey = j;
    expect(
      [a, b].map(
        (o) => termPrices({ ...input, schedule: o.schedule }, rules, 1, draft, [1], true).home,
      ),
    ).toEqual([0, 30000]);
  });
  it("A06 · 분반, 같이 듣는 과목, 시간 충돌, 32개 초과", () => {
    const { input, draft } = get();
    const sections = draft.courses[0].sections;
    sections[0].blocks.push({ weekday: 5, startMin: 540, endMin: 570 });
    sections.push({
      id: "clash",
      label: "금",
      blocks: [{ weekday: 2, startMin: 625, endMin: 645 }],
    });
    const result = expandTimetables(input.schedule, 1, draft, rules);
    expect(result.total).toBe(3);
    expect(result.conflicts).toHaveLength(1);
    expect(result.options[1].schedule.weekdays).toEqual([1, 2, 3, 4, 5]);
    draft.courses = Array(4).fill(draft.courses[0]);
    expect(() => expandTimetables(input.schedule, 1, draft, rules)).toThrow(/32개/);
  });
  it("A07 · 누락, 정기권·예외 경로, 중복 계획 제외", () => {
    const { input, draft, prices, options } = get();
    draft.visits = null;
    expect(
      summarizeCosts(options.map((option) => ({ option, prices: prices(option) }))),
    ).toBeNull();
    input.home = {
      dailyKrw: 0,
      dailyMin: 120,
      pass: { monthlyKrw: 10000, months: ["2027-03", "2027-08"], regularKrw: 1200 },
      overrides: [{ when: { date: "2027-03-02" }, use: { dailyKrw: 3000, dailyMin: 50 } }],
    };
    const days = attendance(input.schedule, rules).byTerm[0].dates.filter(
      (d) => !d.startsWith("2027-03"),
    );
    expect(termPrices(input, rules, 1, draft, [1], true).home).toBe(13000 + days.length * 1200);
    input.plans[1].terms[0] = { kind: "dorm", fallback: { kind: "home" } };
    expect(Object.keys(annualPrices(run(input).base).prices)).toEqual(["home"]);
  });
  it("A08 · 수동 추가 중복과 상충, 0일 방지", () => {
    const { input, draft } = get();
    input.schedule.add = ["2027-03-02", "2027-03-02"];
    expect(expandTimetables(input.schedule, 1, draft, rules).options[0].days).toBe(43);
    input.schedule.remove = ["2027-03-02"];
    expect(() => expandTimetables(input.schedule, 1, draft, rules)).toThrow(/추가하고 제외/);
    input.schedule = { weekdays: [], add: [], remove: [] };
    expect(() => termPrices(input, rules, 1, draft, [1], true)).toThrow(/등교/);
  });
  it("복합 거주 계획의 정기권을 다른 학기에서 자동 승계하지 않는다", () => {
    const { input, draft } = get();
    input.plans = [{ id: "mixed", terms: [{ kind: "home" }, { kind: "dorm" }] }];
    input.home = {
      dailyKrw: 0,
      dailyMin: 40,
      pass: { monthlyKrw: 20000, months: ["2027-03"], regularKrw: 1000 },
    };
    expect(termPrices(input, rules, 1, draft, [], false).home).toBeNull();
    input.plans[0].passMonths = { home: ["2027-03"] };
    expect(termPrices(input, rules, 1, draft, [], false).home).not.toBeNull();
  });
});
