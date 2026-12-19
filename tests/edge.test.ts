import { describe, it, expect } from "vitest";
import { demoInput, rules } from "@/config";
import { attendance } from "@/domain/calendar";
import { sum } from "@/domain/amounts";
import { entryDue, buildLeaseLedger } from "@/domain/lease";
import { checkRoute } from "@/domain/travel";
import { front, gy, row, run, pending } from "./support";

describe("설계 경계와 합계 일치", () => {
  it("두 학기 평일 선택 1,024가지와 보강·휴강을 독립적으로 대조한다", () => {
    const masks = Array.from({ length: 32 }, (_, mask) =>
      [1, 2, 3, 4, 5].filter((d) => (mask & (1 << (d - 1))) !== 0),
    );
    const add = ["2027-05-05", "2027-09-04", "2027-07-05", "2027-05-05"];
    const remove = ["2027-03-02", "2027-08-30"];
    const reference = rules.terms.map((term) =>
      masks.map((week) => {
        const days: string[] = [];
        const day = new Date(term.start + "T12:00:00Z");
        for (; day.toISOString().slice(0, 10) <= term.end; day.setUTCDate(day.getUTCDate() + 1)) {
          const date = day.toISOString().slice(0, 10);
          if (
            (add.includes(date) ||
              (week.includes(day.getUTCDay()) && !term.closed.includes(date))) &&
            !remove.includes(date)
          )
            days.push(date);
        }
        return days;
      }),
    );
    for (const [i, weekdays] of masks.entries()) {
      for (const [j, secondWeekdays] of masks.entries()) {
        const result = attendance({ weekdays, secondWeekdays, add, remove }, rules);
        expect(result.byTerm.map((t) => t.dates)).toEqual([reference[0][i], reference[1][j]]);
        expect(result.maxDays).toBe(142);
      }
    }
  });

  it("학기 및 시기 미지정 비용이 연간 지출과 일치한다", () => {
    const input = demoInput();
    input.dorm!.extras = [{ label: "식비", kind: "expense", frequency: "schoolDay", unitKrw: 500 }];
    input.rent.choices[0].extras = [
      {
        label: "관리 절감",
        kind: "saving",
        frequency: "month",
        unitKrw: 20000,
        months: ["2027-03", "2027-03", "2027-07", "2027-09"],
      },
      { label: "추가 짐", kind: "expense", frequency: "term", unitKrw: 50000 },
    ];
    input.common = [{ label: "공통", roomId: "front", ym: "2027-03", krw: 530000 }];
    input.dorm!.terms.forEach((t) => (t.status = "pending"));
    const result = run(input);
    for (const comparison of [result.base, ...result.alternatives.map((a) => a.comparison)]) {
      for (const r of comparison.rows) {
        expect(sum([...r.timing.termsKrw, r.timing.otherKrw])).toBe(r.annualKrw);
        expect(sum(r.lines.map((l) => l.krw))).toBe(r.annualKrw);
      }
    }
    expect(result.alternatives[2].comparison.rows.find((r) => r.id === "dorm")?.timing).toEqual({
      termsKrw: [1128500, 1127500],
      otherKrw: 220000,
    });
    expect(row(input, front).timing).toEqual({ termsKrw: [1620000, 2680000], otherKrw: 1990000 });
  });

  it("미정인 학기와 연간 부담이 확정된 다른 학기의 금액을 지우지 않는다", () => {
    const input = pending();
    input.plans[0].terms[1] = { kind: "dorm" };
    const result = run(input);
    expect(result.base.rows[0].timing.termsKrw).toEqual([1100000, null]);
    expect(result.alternatives[0].comparison.rows[0].timing.termsKrw).toEqual([1100000, 1100000]);
    const demo = demoInput();
    demo.rent.visitsKrw = null;
    expect(row(demo, gy).timing).toEqual({ termsKrw: [2091000, 2565000], otherKrw: null });
  });

  it("일반 운임과 정기권 잔여 운임을 구분하고 사용 월이 없으면 다시 확인한다", () => {
    const input = pending();
    input.home!.dailyKrw = 1000;
    input.home!.pass = { monthlyKrw: 60000, regularKrw: 22000, months: ["2027-09"] };
    input.plans[0].passMonths = { home: ["2027-09", "2027-09"] };
    const dates = attendance(input.schedule, rules).byTerm[1].dates;
    const september = dates.filter((d) => d.startsWith("2027-09")).length;
    const total = 60000 + september * 1000 + (dates.length - september) * 22000;
    expect(run(input).base.rows[0].timing.termsKrw).toEqual([1100000, total]);
    input.plans[0].passMonths.home = [];
    expect(run(input).base.rows[0].annualKrw).toBe(2310000);
    input.home!.pass.regularKrw = null;
    expect(run(input).base.rows[0].annualKrw).toBeNull();
    expect(run(input).base.rows[0].timing.termsKrw).toEqual([1100000, null]);
  });

  it("같은 예외 중복 및 본가 자기 참조를 거부한다", () => {
    const trip = { dailyKrw: 0, dailyMin: 0 };
    const override = { when: { ym: "2027-09" }, use: trip };
    expect(() => checkRoute({ ...trip, overrides: [override, override] })).toThrow("두 번");
    expect(() => checkRoute({ ...trip, overrides: [{ ...override, use: "home" }] }, true)).toThrow(
      "본가",
    );
  });

  it("입주 자금 초과 납부와 동일한 공통 청구 중복을 차단한다", () => {
    const input = demoInput();
    const room = input.rent.choices[0];
    room.paidAtEntryKrw = 2730001;
    const ledger = buildLeaseLedger(room, "2027-03", [], 80000);
    expect(() => entryDue(room, ledger, 200000)).toThrow("입주 자금");
    room.paidAtEntryKrw = 0;
    const bill = { label: "공통", roomId: "front", ym: "2027-03", krw: 530000 };
    input.common = [bill, bill];
    expect(() => run(input)).toThrow("공통 부담");
  });

  it("동일한 계획과 중복된 ID를 구분한다", () => {
    const input = demoInput();
    const plan = input.plans[0];
    input.plans.push({ ...plan, id: "copy" });
    expect(run(input).base.omitted).toContainEqual({
      id: "copy",
      reason: "duplicate",
      equivalentId: plan.id,
    });
    input.plans.push(plan);
    expect(() => run(input)).toThrow("중복");
  });
});
