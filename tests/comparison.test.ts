import { describe, it, expect } from "vitest";
import { demoInput, rules } from "@/config";
import { addMonths, attendance } from "@/domain/calendar";
import { compareRentals, compare } from "@/domain/compare";
import { buildLeaseLedger, refreshEdits, setCharge } from "@/domain/lease";
import { parseNumber, sum } from "@/domain/amounts";
import type { ComparisonInput, CostRow, LeaseSpan, RentalChoice } from "@/domain/types";
import fixtures from "./fixtures";
import { filtered, front, gy, pending, row, run, split } from "./support";

const ledger = (room: RentalChoice) => buildLeaseLedger(room, "2027-03", [], 80000)!;
const totals = (room: RentalChoice) =>
  sum(ledger(room).months.flatMap((m) => [m.rentKrw, m.billsKrw]));
const line = (r: CostRow, name: string) => r.lines.find((l) => l.item === name)?.krw;
const span = (start: string, end: string, cycle: LeaseSpan["cycle"] = "calendar") => ({
  start,
  end,
  cycle,
});
const values = (input: ComparisonInput, id: string) => {
  const r = row(input, id);
  return [r.annualKrw, r.upfrontKrw, r.annualMin];
};
const pair = (input: ComparisonInput) => compareRentals(run(input).base, gy, front)!;
function example() {
  const input = demoInput();
  const [a, b] = input.rent.choices;
  return { input, a, b, home: input.home!, dorm: input.dorm! };
}
function termRoom() {
  const input = demoInput();
  const room = split();
  room.id = "front";
  input.rent.choices[0] = room;
  return { room, input };
}
describe("2027학년도 비교", () => {
  it("C01 · 일정", () => {
    const { schedule } = demoInput();
    expect(
      [
        [1, 2, 3, 4, 5],
        [1, 2, 3, 4],
        [2, 3, 4],
        [2, 3, 4, 5],
      ].map((weekdays) => attendance({ ...schedule, weekdays }, rules).days),
    ).toEqual([142, 112, 85, 115]);
  });
  it("C02 · 중복과 충돌, 휴일 보강", () => {
    const input = demoInput();
    input.schedule.add = ["2027-03-02", "2027-05-05"];
    input.schedule.remove = ["2027-03-03"];
    expect(run(input)).toMatchObject({ days: 112, maxDays: 142 });
    input.schedule.remove.push("2027-03-02");
    expect(() => run(input)).toThrow();
  });
  it("C03 · 110일 공동 최저와 111일", () => {
    const input = demoInput();
    input.schedule.remove = ["2027-03-02", "2027-03-03"];
    expect(run(input).base.cheapestIds).toEqual(["dorm", "home"]);
    expect(row(input, "home").annualKrw).toBe(2420000);
    input.schedule.remove.pop();
    expect(row(input, "home").annualKrw! - row(input, "dorm").annualKrw!).toBe(22000);
  });
  it("C04 · 경계값과 0원", () => {
    const { home, input } = example();
    for (const [fare, day, flatWinner] of [
      [23000, 106, null],
      [0, null, "home"],
      [10000, null, null],
    ] as const) {
      home.dailyKrw = fare;
      expect(run(input).base.dormGraph).toMatchObject({
        equalDay: null,
        cheaperFrom: day,
        flatWinner,
      });
    }
  });
  it("C05 · 학기별 장학금과 대기, 기본 미선발", () => {
    const { input, dorm } = example();
    expect(
      [2, 1, 0].map((n) => {
        dorm.terms.forEach((t, i) => (t.scholarship = i < n));
        return row(input, "dorm").annualKrw;
      }),
    ).toEqual([2420000, 2620000, 2820000]);
    dorm.terms.forEach((t) => (t.status = "pending"));
    expect(run(input).alternatives.map((a) => a.selectedTerms)).toEqual([[1], [2], [1, 2]]);
    expect(run(input).base.omitted).toContainEqual({ id: "dorm", reason: "pending" });
    dorm.terms.forEach((t) => (t.status = "excluded"));
    expect(run(input).alternatives).toHaveLength(0);
    expect(run(input).base.omitted).toContainEqual({ id: "dorm", reason: "dormExcluded" });
  });
  it("C06 · 보증금과 입주", () => {
    const input = demoInput();
    expect(values(input, front)).toEqual([6780000, 2730000, null]);
    expect(row(input, gy)).toMatchObject(fixtures.gy as CostRow);
    expect(row(input, front).refundableKrw).toBe(2000000);
  });
  it("C07 · 장기, 단기, 미상", () => {
    const { input, b } = example();
    b.spans = [span("2027-03-01", "2029-02-28")];
    expect(line(row(input, gy), "rent")).toBe(4800000);
    expect(row(input, gy).remainingRentKrw).toBe(4800000);
    b.spans = [span("2027-03-01", "2027-05-31")];
    b.gapTrip = "home";
    const gap = run(input).base.ledgers[gy].gy!.uncoveredDates.length;
    expect(line(row(input, gy), "rent")).toBe(1200000);
    expect(line(row(input, gy), "travel")).toBe(gap * 22000 + (112 - gap) * 3000);
    b.spans = [];
    expect(values(input, gy)).toEqual([null, null, null]);
  });
  it("C08 · 월세 상한, 음수, 적용 횟수 0", () => {
    const { input, a } = example();
    expect(run(input).base.rentCapsKrw[front]).toBe(86666);
    expect(pair(input).monthlyPremiumKrw).toBe(28000);
    a.monthlyBillsKrw = 300000;
    expect(run(input).base.rentCapsKrw[front]).toBeLessThan(0);
    a.edits = ledger(a).months.map((m) => ({ ym: m.ym, rent: 0 }));
    expect(run(input).base.rentCapsKrw[front]).toBeNull();
    expect(pair(input).monthlyPremiumKrw).toBeNull();
  });
  it("C09 · 확인된 시간 절약", () => {
    const { input, a, b } = example();
    a.dailyMin = 20;
    b.dailyMin = 50;
    expect(pair(input)).toEqual(fixtures.pair);
    b.dailyMin = 20;
    expect(pair(input).krwPerSavedHour).toBeNull();
    b.dailyMin = null;
    expect(pair(input).krwPerSavedHour).toBeNull();
  });
  it("C10 · 방학 등교 제외", () => {
    const input = demoInput();
    input.schedule.remove = ["2027-03-02", "2027-03-03"];
    const before = run(input);
    input.schedule.add = ["2027-07-05", "2027-03-01", "2028-02-29"];
    expect(run(input)).toEqual(before);
    expect(before.days).toBe(110);
  });
  it("C11 · 공통 관리비 상속과 0원, 입주 잔액", () => {
    const { input, b } = example();
    for (const [bills, annual] of [
      [102000, 6780000],
      [110000, 6876000],
      [0, 5556000],
    ]) {
      b.monthlyBillsKrw = bills;
      expect(row(input, front).annualKrw).toBe(6780000);
      expect(row(input, gy).annualKrw).toBe(annual);
      if (bills === 110000) expect(row(input, gy).upfrontKrw).toBe(5710000);
    }
    delete b.monthlyBillsKrw;
    expect(row(input, gy).annualKrw).toBe(6516000);
  });
  it("C12 · 그래프 단독 행, 가정과 미정", () => {
    const { input, dorm } = example();
    const graph = run(input).base.dormGraph!;
    expect(graph).toMatchObject({ equalDay: 110, cheaperFrom: 111 });
    expect(graph.points).toHaveLength(142);
    expect(graph.points[111]).toEqual({ days: 112, homeKrw: 2464000, dormKrw: 2420000 });
    dorm.terms.forEach((t) => (t.status = "excluded"));
    expect(run(input).base.dormGraph).toBeNull();
    dorm.terms.forEach((t) => (t.status = "pending"));
    expect(run(input).alternatives.map((a) => !!a.comparison.dormGraph)).toEqual([
      false,
      false,
      true,
    ]);
    dorm.visitsKrw = null;
    expect(run(input).alternatives.at(-1)!.comparison.dormGraph).toBeNull();
  });
  it("C13 · 두 방 비교 방향", () => {
    const { input, a, b } = example();
    a.dailyMin = 20;
    b.dailyMin = 50;
    const base = run(input).base;
    expect(pair(input)).toEqual(fixtures.pair);
    expect(compareRentals(base, front, gy)).toMatchObject({
      annualDeltaKrw: -264000,
      monthlyPremiumKrw: -28000,
      krwPerSavedHour: 4714,
    });
    expect(compareRentals(base, gy, gy)).toBeNull();
    expect(compareRentals(base, "dorm", gy)).toBeNull();
  });
  it("C14 · 운임만 지워도 시간은 유지", () => {
    const { input, a } = example();
    a.dailyKrw = null;
    a.dailyMin = 20;
    expect(values(input, front)).toEqual([null, 2730000, 2240]);
    expect(run(input).base.rentCapsKrw[front]).toBeNull();
    expect(run(input).base.fastestIds).toEqual([front]);
    a.dailyKrw = 0;
    expect(row(input, front).annualKrw).toBe(6780000);
  });
  it("C15 · 본가 방문비는 주거별로 독립", () => {
    const input = demoInput();
    for (const [visits, annual] of [
      [null, null],
      [0, 6296000],
      [220000, 6516000],
    ]) {
      input.rent.visitsKrw = visits;
      expect(row(input, gy).annualKrw).toBe(annual);
      expect(row(input, "dorm").annualKrw).toBe(2420000);
      expect(run(input).days).toBe(112);
    }
  });
  it("C16 · 금액과 시간의 독립적인 차이", () => {
    const { input, a, b } = example();
    a.dailyMin = 20;
    b.dailyMin = 50;
    b.dailyKrw = null;
    expect(pair(input)).toMatchObject({
      savedMin: 3360,
      annualDeltaKrw: null,
      monthlyPremiumKrw: null,
      krwPerSavedHour: null,
    });
    b.dailyMin = null;
    b.dailyKrw = 3000;
    expect(pair(input)).toMatchObject({
      savedMin: null,
      annualDeltaKrw: 264000,
      monthlyPremiumKrw: 28000,
      krwPerSavedHour: null,
    });
  });
  it("C17 · 학기 계약과 12개월", () => {
    const { input, room } = termRoom();
    expect([totals(example().a), totals(room)]).toEqual([6360000, 4240000]);
    expect(values(input, front)).toEqual([4660000, 2730000, 2240]);
    expect(run(input).base.rentCapsKrw[front]).toBe(170000);
  });
  it("C18 · 부분월 월세와 관리비 분리", () => {
    const { input, room } = termRoom();
    room.edits![2].bills = 10000;
    expect(totals(room)).toBe(4250000);
    room.edits![2].bills = null;
    expect(run(input).base.ledgers[front].front?.uncoveredDates).toEqual([]);
    expect(values(input, front)).toEqual([null, 2730000, 2240]);
  });
  it("C19 · 방학 관리비 조정", () => {
    const { input, a } = example();
    a.edits = ["2027-07", "2027-08"].map((ym) => ({ ym, bills: 30000 }));
    expect(line(row(input, front), "rent")).toBe(5400000);
    expect(line(row(input, front), "bills")).toBe(860000);
  });
  it("C20 · 남은 등교일 경로", () => {
    const { input, room } = termRoom();
    room.spans.pop();
    expect(run(input).base.ledgers[front].front?.uncoveredDates).toHaveLength(55);
    expect(values(input, front)).toEqual([null, 2730000, null]);
    room.gapTrip = "home";
    expect(line(row(input, front), "travel")).toBe(1210000);
    expect(row(input, front).annualKrw).toBe(3750000);
  });
  it("C21 · 계약 검증과 만료된 수정값", () => {
    const room = split();
    expect(() =>
      ledger({ ...room, spans: [...room.spans, span("2027-06-14", "2027-07-31")] }),
    ).toThrow();
    expect(() => ledger({ ...room, spans: [span("2027-06-14", "2027-03-01")] })).toThrow();
    expect(() => ledger({ ...room, spans: [span("2028-03-01", "2028-04-30")] })).toThrow();
    const next = { ...room, spans: room.spans.slice(0, 1) };
    expect(refreshEdits(room, next)).toHaveLength(2);
    expect(totals(next)).toBe(2120000);
  });
  it("C22 · 학기별 등교일과 출발지", () => {
    const input = pending();
    input.schedule.secondWeekdays = [2, 3, 4];
    const result = run(input);
    expect(result).toMatchObject({ days: 99, termDays: [57, 42] });
    expect(result.base.rows[0].annualKrw).toBe(2024000);
    expect(result.base.dormGraph).toBeNull();
  });
  it("C23 · 꺼 둔 항목, 0원, 미정, 지출과 절감", () => {
    const { input, b } = example();
    b.visitsKrw = "skip";
    expect(row(input, gy).skipped).toContain("visits");
    b.visitsKrw = 0;
    expect(row(input, gy).skipped).toEqual([]);
    b.visitsKrw = null;
    expect(row(input, gy).annualKrw).toBeNull();
    delete b.visitsKrw;
    b.extras = [
      { label: "추가 숙소", kind: "expense", frequency: "manual", unitKrw: 30000, count: 2 },
      { label: "식비 절감", kind: "saving", frequency: "once", unitKrw: 10000 },
    ];
    expect(row(input, gy).annualKrw).toBe(6566000);
    expect(row(input, front).annualKrw).toBe(6780000);
  });
  it("C24 · 9월 시작 첫해와 잔여 계약", () => {
    const { input, b } = example();
    b.spans = [span("2027-09-01", "2028-08-31")];
    expect(line(row(input, gy), "rent")).toBe(2400000);
    expect(row(input, gy).remainingRentKrw).toBe(2400000);
  });
  it("C25 · 선택한 대안만 비교", () => {
    const input = demoInput();
    input.plans.shift();
    expect(run(input).base.rentCapsKrw[front]).toBe(86666);
    input.plans.shift();
    expect(run(input).base.rows).toHaveLength(2);
    expect(run(input).base.rentCapsKrw[front]).toBeNull();
    expect(pair(input).annualDeltaKrw).toBe(264000);
  });
  it("C26 · 1학기 입사 유지", () => {
    const input = pending();
    expect(run(input).base.rows[0].annualKrw).toBe(2310000);
    expect(run(input).alternatives[0].comparison.rows[0].annualKrw).toBe(2200000);
    input.plans[0].terms[1] = { kind: "dorm" };
    const first = run(input).base.rows[0];
    expect(first.annualKrw).toBeNull();
    expect(line(first, "dorm/1")! + line(first, "award/1")!).toBe(1100000);
  });
  it("C27 · 입사 후 2학기 방", () => {
    const input = pending(),
      room = split();
    room.spans.shift();
    input.rent.choices = [room];
    input.plans[0].terms[1] = { kind: "rent", roomId: room.id };
    const result = run(input).base;
    expect(result.rows[0].annualKrw).toBe(3220000);
    expect(result.rows[0].routes.map((r) => r.days)).toEqual([57, 55]);
    expect(result.ledgers["spring-dorm"][room.id]!.uncoveredDates).toEqual([]);
  });
  it("C28 · 두 번 입주할 때 보증금과 금액", () => {
    const input = pending(),
      a = split(),
      b = split();
    a.id = "a";
    a.spans.pop();
    b.id = "b";
    b.spans.shift();
    b.depositKrw = 5000000;
    input.rent.choices = [a, b];
    input.plans = [
      {
        id: "move",
        terms: [
          { kind: "rent", roomId: "a" },
          { kind: "rent", roomId: "b" },
        ],
      },
    ];
    expect(row(input, "move")).toMatchObject({
      annualKrw: 4240000,
      upfrontKrw: 2530000,
      entries: [{ dueKrw: 2530000 }, { dueKrw: 5000000 }],
    });
    b.edits![2] = { ym: "2027-08", rent: "standard", bills: "standard" };
    expect(row(input, "move")).toMatchObject({
      annualKrw: 4770000,
      entries: [{ dueKrw: 2530000 }, { dueKrw: 5530000 }],
    });
    expect(run(input).base.rentCapsKrw.move).toBeNull();
  });
  it("C29 · 선납, 개강 전 지출, 거주 중", () => {
    const d = pending();
    d.dorm!.terms[0].paidAtEntryKrw = 1300000;
    expect(run(d).base.rows[0]).toMatchObject({ annualKrw: 2310000, upfrontKrw: 0 });
    const { a, input } = example();
    Object.assign(a, {
      spans: [span("2027-02-01", "2028-01-31")],
      movingKrw: 0,
      visitsKrw: 0,
      preWindowKrw: 530000,
      paidAtEntryKrw: 2000000,
    });
    expect(values(input, front)).toEqual([6360000, 530000, null]);
    a.entry = "existing";
    a.preWindowKrw = 0;
    expect(values(input, front)).toEqual([5830000, 0, null]);
    expect(row(input, front).refundableKrw).toBe(2000000);
  });
  it("C30 · 매월 15일과 월말 기준", () => {
    const { a } = example();
    a.spans = [span("2027-03-15", "2028-03-14", "anniversary")];
    const result = ledger(a);
    expect(result.standardRentMonths).toBe(12);
    expect(result.remainingRentKrw).toBe(0);
    expect(result.allCharges.at(-1)?.periods).toEqual([{ start: "2028-02-15", end: "2028-03-14" }]);
    expect([1, 2].map((n) => addMonths("2028-01-31", n))).toEqual(["2028-02-29", "2028-03-31"]);
  });
  it("C31 · 기간 수정과 항목별 재확인", () => {
    const before = split(),
      after = { ...before, spans: example().a.spans };
    after.edits = refreshEdits(before, after);
    expect(totals(after)).toBeNull();
    expect(ledger(after).months[5].reconfirm).toEqual(["rent", "bills"]);
    for (const edit of after.edits)
      for (const key of ["rent", "bills"] as const)
        after.edits = setCharge(after.edits!, edit.ym, key, "standard");
    expect(totals(after)).toBe(6360000);
    expect(totals(before)).toBe(4240000);
  });
  it("C32 · 후보 미정은 공통값과 구분", () => {
    const { b, input } = example();
    b.dailyMin = 50;
    b.monthlyBillsKrw = null;
    expect(values(input, gy)).toEqual([null, null, 5600]);
    b.monthlyBillsKrw = 0;
    expect(row(input, gy).annualKrw).toBe(5556000);
    b.monthlyBillsKrw = 110000;
    expect(row(input, gy).annualKrw).toBe(6876000);
    delete b.monthlyBillsKrw;
    expect(row(input, gy).annualKrw).toBe(6516000);
  });
  it("C33 · 날짜가 요일보다 우선", () => {
    const { input, home } = example();
    home.overrides = ([1, 2] as const).map((term) => ({
      when: { term, weekday: 1 },
      use: { dailyKrw: 20000, dailyMin: 180 },
    }));
    expect(row(input, "home").annualKrw).toBe(2410000);
    expect(run(input).base.dormGraph).toBeNull();
    home.overrides.push({ when: { date: "2027-03-08" }, use: { dailyKrw: 0, dailyMin: 0 } });
    expect(row(input, "home").annualKrw).toBe(2390000);
    input.schedule.weekdays.shift();
    expect(row(input, "home").annualKrw).toBe(1870000);
    expect(run(input).base.dormGraph).toBeNull();
  });
  it("C34 · 추가 식비 자동 재계산", () => {
    const { input, dorm } = example();
    dorm.extras = [{ label: "식비", frequency: "schoolDay", kind: "expense", unitKrw: 500 }];
    expect(line(row(input, "dorm"), "extra/식비")).toBe(56000);
    expect(row(input, "dorm").annualKrw! - row(input, "home").annualKrw!).toBe(12000);
    expect(run(input).base.dormGraph).toBeNull();
    input.schedule.weekdays.shift();
    expect(line(row(input, "dorm"), "extra/식비")).toBe(42500);
  });
  it("C35 · 혼합 정기권 적용 월 확인과 중복 제외", () => {
    const input = pending(),
      months = ["2027-09", "2027-10", "2027-11", "2027-12"];
    input.home!.pass = { monthlyKrw: 60000, months };
    input.home!.dailyKrw = 0;
    expect(run(input).base.rows[0].annualKrw).toBeNull();
    input.plans[0].passMonths = { home: [...months, months[0]] };
    expect(run(input).base.rows[0].annualKrw).toBe(1340000);
  });
  it("C36 · 월요일 본가 출발과 하루 예외", () => {
    const { input, a } = example();
    a.dailyMin = 20;
    a.overrides = [
      { when: { term: 1, weekday: 1 }, use: "home" },
      { when: { term: 2, weekday: 1 }, use: "home" },
      { when: { date: "2027-03-08" }, use: { dailyKrw: 0, dailyMin: 20 } },
    ];
    const result = row(input, front);
    expect(line(result, "travel")).toBe(572000);
    expect(totals(a)).toBe(6360000);
    expect(result.annualMin).toBe(26 * 180 + 86 * 20);
  });
});

describe("추가 회귀", () => {
  it("공통 부담은 연결된 방에서 한 번만 제외", () => {
    const input = demoInput();
    input.common = [{ label: "기존 방", roomId: "front", ym: "2027-03", krw: 530000 }];
    expect(row(input, front).annualKrw).toBe(6250000);
    expect(row(input, gy).annualKrw).toBe(6516000);
    expect(run(input).base.ledgers[front].front?.standardRentMonths).toBe(11);
    input.common.push(input.common[0]);
    expect(() => run(input)).toThrow();
  });
  it("C23·C28 · 두 방 중 한 곳의 방문비만 적으면 나머지 방을 확인하기 전까지 순위에서 뺀다", () => {
    const { input, a, b } = example();
    delete input.rent.visitsKrw;
    input.plans.push({
      id: "move",
      terms: [
        { kind: "rent", roomId: a.id },
        { kind: "rent", roomId: b.id },
      ],
    });
    const original = row(input, "move").annualKrw!;
    a.visitsKrw = 15000;
    expect(row(input, "move").annualKrw).toBeNull();
    expect(row(input, "move").lines).toContainEqual(
      expect.objectContaining({ item: "visits", roomId: b.id, krw: null }),
    );
    b.visitsKrw = "skip";
    expect(row(input, "move").annualKrw).toBe(original + 15000);
    b.visitsKrw = 20000;
    expect(row(input, "move").annualKrw).toBe(original + 35000);
  });
  it("C26 · 거주지가 미정이어도 그 학기에 등교가 없으면 확인한 다른 학기 시간은 유지한다", () => {
    const { input, dorm } = example();
    input.schedule.secondWeekdays = [];
    dorm.terms[1].status = "pending";
    dorm.dailyMin = 10;
    expect(row(input, "dorm")).toMatchObject({ annualKrw: null, annualMin: 570 });
    input.schedule.secondWeekdays = [1];
    expect(row(input, "dorm").annualMin).toBeNull();
  });
  it("U24 · 필터로 제외한 방의 공통 부담도 실제 금액과 중복 연결을 검사", () => {
    const { input, a } = example();
    const bill = { label: "월세와 관리비", krw: 530000, roomId: a.id, ym: "2027-03" };
    input.common = [bill];
    const calc = () => compare(input, rules, null);
    expect(calc().base.rows).toHaveLength(2);
    input.common.push(bill);
    expect(calc).toThrow("공통 부담");
    input.common.pop();
    input.rent.monthlyBillsKrw = 90000;
    expect(calc).toThrow("공통 부담");
    bill.krw = 540000;
    expect(calc().common[0].krw).toBe(540000);
  });
  it("C08·C09 · 월세 상한은 음수도 내림하고 시간당 단가는 큰 정수도 마지막에 반올림", () => {
    const c = run(demoInput()).base;
    const a = c.rows.find((r) => r.id === gy)!,
      b = c.rows.find((r) => r.id === front)!;
    a.annualKrw = 0;
    b.annualKrw = 5400001;
    expect(compareRentals(c, gy, front)?.monthlyPremiumKrw).toBe(-400001);
    a.annualMin = 113;
    b.annualMin = 0;
    b.annualKrw = Number.MAX_SAFE_INTEGER - 6;
    const expected = Number((BigInt(b.annualKrw) * 60n + 56n) / 113n);
    expect(compareRentals(c, gy, front)?.krwPerSavedHour).toBe(expected);
    expect(compareRentals(c, front, gy)?.krwPerSavedHour).toBe(expected);
  });
  it("자료 누락과 필터 이탈, 직접 계약 독립", () => {
    const { input, a } = example();
    a.source = { kind: "manual" };
    expect(compare(input, rules, null).base.omitted).toEqual([
      { id: gy, reason: "noData", roomId: "gy" },
    ]);
    expect(compare(input, rules, { ...filtered, deals: [] }).base.omitted).toEqual([
      { id: gy, reason: "outOfFilter", roomId: "gy" },
    ]);
    expect(compareRentals(compare(input, rules, null).base, gy, front)).toBeNull();
  });
  it("만원 입력은 정수로 변환하고 오류를 거부", () => {
    expect(parseNumber("12.3771", "man")).toBe(123771);
    expect(parseNumber("0", "man")).toBe(0);
    expect(parseNumber("", "won")).toBeNull();
    for (const value of ["-1", "1.12345", "e1", "5e4"])
      expect(() => parseNumber(value, "man")).toThrow();
    expect(() => parseNumber("1441", "min")).toThrow();
  });
});
