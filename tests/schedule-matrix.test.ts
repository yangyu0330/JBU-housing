import { expect, it } from "vitest";
import { demoInput } from "@/config";
import { compareRentals } from "@/domain/compare";
import { emptyJourney } from "@/domain/journey";
import { projectTrack, repeatPlan } from "@/domain/projection";
import { front, gy, run } from "./support";

// Counted directly from the 2027 academic calendar, without the app's date helpers.
const counts = [
  [14, 15, 14, 14, 15],
  [13, 14, 14, 14, 15],
];
const selections = Array.from({ length: 32 }, (_, mask) =>
  [1, 2, 3, 4, 5].filter((n) => mask & (1 << (n - 1))),
);
function count(term: number, picks: number[]) {
  return picks.reduce((n, d) => n + counts[term][d - 1], 0);
}

it("C01·U14·P1·H04 · 두 학기 평일 조합 1,024개에서 일정, 요금, 그래프, 순위, 누계를 검산", () => {
  const input = demoInput();
  const [a, b] = input.rent.choices;
  a.dailyMin = 20;
  b.journey = {
    ...emptyJourney(),
    toSchool: { direct: { fareKrw: 1300, durationMin: 22 } },
    fromSchool: { direct: { fareKrw: 1700, durationMin: 28 } },
  };
  b.dailyKrw = null;
  const fourYears = repeatPlan(gy);
  let valid = 0;
  for (const weekdays of selections)
    for (const secondWeekdays of selections) {
      input.schedule = { weekdays, secondWeekdays, add: [], remove: [] };
      const first = count(0, weekdays);
      const second = count(1, secondWeekdays);
      const days = first + second;
      if (!days) {
        expect(() => run(input)).toThrow("등교일");
        continue;
      }
      valid++;
      const result = run(input);
      const { base } = result;
      const rows = Object.fromEntries(base.rows.map((row) => [row.id, row]));
      const home = days * 22000;
      const goyang = 6180000 + days * 3000;
      const pair = compareRentals(base, gy, front)!;
      expect(
        {
          days: result.termDays,
          max: result.maxDays,
          costs: [
            rows.home.annualKrw,
            rows.dorm.annualKrw,
            rows[gy].annualKrw,
            rows[front].annualKrw,
          ],
          point: base.dormGraph?.points[days - 1],
          cheapest: base.cheapestIds,
          fastest: base.fastestIds,
          minutes: [rows.home.annualMin, rows[gy].annualMin, rows[front].annualMin],
          difference: [pair.annualDeltaKrw, pair.savedMin],
          total: projectTrack(input, base, fourYears).totalKrw,
        },
        JSON.stringify(input.schedule),
      ).toEqual({
        days: [first, second],
        max: 142,
        costs: [home, 2420000, goyang, 6780000],
        point: { days, homeKrw: home, dormKrw: 2420000 },
        cheapest: days === 110 ? ["dorm", "home"] : days < 110 ? ["home"] : ["dorm"],
        fastest: [front],
        minutes: [days * 180, days * 50, days * 20],
        difference: [6780000 - goyang, days * 30],
        total: goyang * 4 - 3 * 200000,
      });
    }
  expect(valid).toBe(1023);
}, 20000);
