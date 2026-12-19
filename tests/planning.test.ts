import { expect, it } from "vitest";
import { demoInput } from "@/config";
import { parseNumber } from "@/domain/amounts";
import { workBudget } from "@/domain/work";
import { compareTracks, projectTrack, repeatPlan } from "@/domain/projection";
import { front, gy, run } from "./support";

it("H03 추가 지출 300만 원을 1.2만 원 시급으로 충당하는 시간", () => {
  const start = { annualKrw: 2000000, annualMin: 18000 };
  const end = { annualKrw: 5000000, annualMin: 3000 };
  const work = { wageKrw: 12000, weeks: 30, weeklyHundredths: 800 };
  const result = workBudget(start, end, work);
  expect(result).toMatchObject({
    hours: 250,
    minRequired: 15000,
    savedMin: 15000,
    extraMin: 0,
    incomeKrw: 2880000,
    uncoveredKrw: 120000,
  });
  expect(result.weeklyHours?.toFixed(1)).toBe("8.3");
  expect(workBudget(end, start, work)).toMatchObject({
    hours: 0,
    weeklyHours: 0,
    uncoveredKrw: 0,
    savedMin: -15000,
  });
  expect(workBudget(start, { ...end, annualMin: null }, work).extraMin).toBeNull();
  expect(workBudget(start, { ...end, annualMin: 18000 }, work).extraMin).toBe(15000);
  expect(end.annualKrw).toBe(5000000);
});
it("H03 시급·시간·주 수가 미정이거나 0인 경우와 소수 입력", () => {
  const a = { annualKrw: 0, annualMin: 0 },
    b = { annualKrw: 1, annualMin: 1 };
  const values = { wageKrw: 12000, weeks: 1, weeklyHundredths: 0 };
  expect(workBudget(a, b, values)).toMatchObject({
    minRequired: 1,
    incomeKrw: 0,
    extraMin: 1,
    uncoveredKrw: 1,
  });
  expect(workBudget(a, b, { ...values, wageKrw: null })).toMatchObject({
    minRequired: null,
    incomeKrw: null,
  });
  expect(workBudget(a, b, { ...values, weeks: null })).toMatchObject({
    weeklyHours: null,
    incomeKrw: null,
    minRequired: 1,
  });
  expect(workBudget(a, { ...b, annualKrw: null }, values).hours).toBeNull();
  expect(() => workBudget(a, b, { ...values, wageKrw: 0 })).toThrow();
  expect(() => workBudget(a, b, { ...values, weeks: 53 })).toThrow();
  expect(parseNumber("3.25", "percent")).toBe(325);
  expect(parseNumber("8.5", "hours")).toBe(850);
  expect(() => parseNumber("0.001", "percent")).toThrow();
  expect(() => parseNumber("169", "hours")).toThrow();
  expect(() => parseNumber("0", "weeks")).toThrow();
});

it("H04 첫해와 연간 표는 같고 일회성 비용과 반환 보증금은 매년 반복하지 않는다", () => {
  const input = demoInput();
  const result = run(input).base;
  const track = repeatPlan(front);
  const a = projectTrack(input, result, track);
  expect(a.years.map((y) => y.annualKrw)).toEqual([6780000, 6580000, 6580000, 6580000]);
  expect(a.totalKrw).toBe(26520000);
  const b = projectTrack(input, result, repeatPlan("home"));
  expect(b.totalKrw).toBe(9856000);
  expect(compareTracks(b, a)).toBe(16664000);
  track[1] = { planId: "dorm", adjustment: { kind: "add", krw: 150000 } };
  track[2] = { planId: gy, once: "exclude", adjustment: { kind: "save", krw: 10000 } };
  track[3] = { planId: gy, once: "include" };
  const changed = projectTrack(input, result, track);
  expect(changed.years.map((y) => y.annualKrw)).toEqual([6780000, 2570000, 6306000, 6516000]);
  expect(changed.years[1].cumulativeKrw).toBe(9350000);
});
it("H04 24개월 후반의 청구 예외와 이자는 이사 후에도 남고 같은 방에서 중복되지 않는다", () => {
  const input = demoInput(),
    room = input.rent.choices[0];
  room.spans[0].end = "2029-02-28";
  room.source = { kind: "manual" };
  room.sharing = { people: 2 };
  room.financing = { loan: { principalKrw: 600000, rateBps: 400 } };
  room.edits = [{ ym: "2028-03", rent: 0 }];
  const result = run(input).base;
  const track = repeatPlan(front);
  const a = projectTrack(input, result, track);
  expect(a.years.map((y) => y.annualKrw)).toEqual([3624000, 3199000, 3424000, 3199000]);
  track[1] = { planId: "home" };
  const b = projectTrack(input, result, track);
  expect(b.years[1]).toMatchObject({ annualKrw: 5443000, carryKrw: 2979000, committedMonths: 12 });
  const finalYear = repeatPlan("home");
  finalYear[3] = { planId: front };
  expect(projectTrack(input, result, finalYear)).toMatchObject({
    remainingMonths: 12,
    remainingKrw: 2955000,
  });
});
it("H04 미정 비용과 이탈한 계획의 누계를 임의로 보충하지 않는다", () => {
  const input = demoInput();
  input.rent.choices[0].dailyKrw = null;
  const result = run(input).base;
  expect(projectTrack(input, result, repeatPlan(front)).totalKrw).toBeNull();
  const track = repeatPlan("home");
  track[1] = { planId: "gone" };
  const out = projectTrack(input, result, track);
  expect(out.years.map((y) => y.cumulativeKrw)).toEqual([2464000, null, null, null]);
  expect(compareTracks(out, projectTrack(input, result, repeatPlan("home")))).toBeNull();
});

it("H04 두 방과 수경재 대기 네 조합에서 첫해가 해당 비교표와 일치한다", () => {
  const input = demoInput();
  for (const t of input.dorm!.terms) t.status = "pending";
  const [a, b] = input.rent.choices;
  a.sharing = { people: 3 };
  a.financing = { loan: { principalKrw: 500000, rateBps: 315 }, equityRateBps: 275 };
  b.sharing = { people: 2 };
  b.financing = { loan: { principalKrw: 1700000, rateBps: 250 }, months: ["2027-11", "2027-12"] };
  input.common = [{ label: "공통 월세", krw: 176667, roomId: a.id, ym: "2027-03" }];
  input.plans.push({
    id: "two",
    terms: [
      { kind: "dorm", fallback: { kind: "rent", roomId: a.id } },
      { kind: "dorm", fallback: { kind: "rent", roomId: b.id } },
    ],
    extras: [{ label: "일회 장려금", kind: "saving", frequency: "once", unitKrw: 30000 }],
  });
  const before = structuredClone(input);
  const { base, alternatives } = run(input);
  expect(alternatives).toHaveLength(3);
  for (const c of [base, ...alternatives.map((v) => v.comparison)]) {
    for (const r of c.rows) {
      const track = projectTrack(input, c, repeatPlan(r.id));
      expect(track.years[0].annualKrw).toBe(r.annualKrw);
      expect(track.years[1].oneTimeKrw).toBe(0);
    }
  }
  expect(base.rows.find((r) => r.id === "two")?.entries).toHaveLength(2);
  expect(input).toEqual(before);
});

it("H04 · 18개월 계약의 잔여 청구는 그대로 두고 연장하는 달에는 공통 부담을 다시 더하지 않는다", () => {
  const input = demoInput();
  const room = input.rent.choices[0];
  room.source = { kind: "manual" };
  room.spans[0].end = "2028-08-31";
  room.financing = { loan: { principalKrw: 600000, rateBps: 400 } };
  input.common = ["2027-03", "2027-09"].map((ym) => ({
    label: "공통 월세",
    krw: 530000,
    roomId: room.id,
    ym,
  }));
  const comparison = run(input).base;
  const plan = repeatPlan(front);
  const keep = projectTrack(input, comparison, plan);
  expect(keep.years[0].housingKrw).toBe(10 * 530000 + 24000);
  // March 2028 is an actual obligation. The repeated September pattern is shared.
  expect(keep.years[1].housingKrw).toBe(11 * 530000 + 24000);
  expect(keep.years[1].annualKrw).toBe(6074000);
  plan[1] = { planId: "home" };
  expect(projectTrack(input, comparison, plan).years[1].carryKrw).toBe(6 * 530000 + 12000);
});

it("H04 18개월 납부표를 이어 쓸 때와 중도에 통학을 선택할 때 잔여 6개월을 한 번만 더한다", () => {
  const input = demoInput();
  const room = input.rent.choices[0];
  room.source = { kind: "manual" };
  room.spans[0].end = "2028-08-31";
  room.edits = [{ ym: "2028-08", rent: 0, bills: 10000 }];
  const result = run(input).base;
  const track = repeatPlan(front);
  expect(projectTrack(input, result, track).years[1]).toMatchObject({
    annualKrw: 6060000,
    housingKrw: 5840000,
    committedMonths: 6,
    projectedMonths: 6,
    carryKrw: 0,
  });
  track[1] = { planId: "home" };
  expect(projectTrack(input, result, track).years[1]).toMatchObject({
    annualKrw: 5124000,
    housingKrw: 0,
    committedMonths: 6,
    projectedMonths: 0,
    carryKrw: 2660000,
  });
});
