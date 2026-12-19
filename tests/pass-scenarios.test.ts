import { expect, it } from "vitest";
import { demoInput } from "@/config";
import { checkPassScope } from "@/features/compare/pass-review";
import { run, front, row } from "./support";

const months = [
  "2027-03",
  "2027-04",
  "2027-05",
  "2027-06",
  "2027-09",
  "2027-10",
  "2027-11",
  "2027-12",
];

function waiting() {
  const input = demoInput();
  input.plans = [
    {
      id: "dorm",
      terms: [
        { kind: "dorm", fallback: { kind: "home" } },
        { kind: "dorm", fallback: { kind: "home" } },
      ],
    },
  ];
  for (const term of input.dorm!.terms) term.status = "pending";
  delete input.dorm!.visitsKrw;
  input.home!.dailyKrw = 0;
  input.home!.pass = { monthlyKrw: 60000, regularKrw: 22000, months };
  return input;
}

it("U21·C35 · 입사 결과별로 실제 본가 통학 학기의 정기권을 별도 확인", () => {
  const input = waiting();
  const plan = input.plans[0];
  plan.passMonths = { home: months };
  const first = run(input);
  expect(first.base.rows[0].annualKrw).toBe(480000 + 2 * 22000);
  expect(first.alternatives.map((a) => a.comparison.rows[0].annualKrw)).toEqual([
    null,
    null,
    2200000,
  ]);
  plan.selectedPassMonths = { "1": { home: months.slice(4) }, "2": { home: [] } };
  const [spring, fall, both] = run(input).alternatives;
  expect(spring.comparison.rows[0].timing.termsKrw).toEqual([1100000, 240000 + 2 * 22000]);
  expect(fall.comparison.rows[0].timing.termsKrw).toEqual([57 * 22000, 1100000]);
  expect(both.comparison.rows[0].annualKrw).toBe(2200000);
});

it("C35·C36 · 전체 등교 월이 같아도 실제 본가 경로의 이용 월이 달라지면 재확인", () => {
  const input = demoInput();
  const room = input.rent.choices[0];
  room.overrides = [
    { when: { date: "2027-03-08" }, use: "home" },
    { when: { date: "2027-04-06" }, use: "home" },
  ];
  input.home!.pass = { monthlyKrw: 60000, regularKrw: 22000, months };
  const plan = input.plans.find((p) => p.id === front)!;
  plan.passMonths = { home: months.slice(0, 2) };
  const next = structuredClone(input);
  next.schedule.weekdays = [2, 3, 4];
  checkPassScope(input, next);
  expect(row(next, front).annualKrw).toBeNull();
  const unrelated = structuredClone(input);
  unrelated.home!.dailyMin = 52;
  unrelated.schedule.weekdays = [1, 2, 3];
  checkPassScope(input, unrelated);
  expect(unrelated.plans.find((p) => p.id === front)!.passMonths?.home).toEqual(months.slice(0, 2));
});
