import { sum, integer } from "./amounts";
import { attendance, weekday } from "./calendar";
import { dormCharges, confirmedMonths, selectionKey, resolvePlan } from "./plans";
import type { CourseDraft, Timetable } from "./schedule-options";
import { travel } from "./travel";
import type { ComparisonInput, Plan, Comparison, TermNo, Rules, Result } from "./types";

export type Prices = Record<string, number | null>;
export type CostCase = { option: Timetable; prices: Prices; problem?: string };
export function resultFor(result: Result, selected: TermNo[]) {
  return !selected.length
    ? result.base
    : result.alternatives.find((a) => a.selectedTerms.join("-") === selected.join("-"))?.comparison;
}
export function annualPrices(result: Comparison) {
  const prices: Prices = {};
  let problem = "";
  for (const r of result.rows) {
    prices[r.id] = r.annualKrw;
    if (r.annualKrw === null || r.skipped.length)
      problem = "미정이거나 제외된 비용이 있어요. 비교 내역을 확인해 주세요.";
  }
  for (const o of result.omitted) {
    if (o.reason === "duplicate" && o.equivalentId) continue;
    if (o.reason !== "dormExcluded" && o.reason !== "pending")
      problem = "거래 출처나 필터로 제외된 방이 있어요.";
  }
  return { prices, problem };
}

// Calculate an independent academic-term quote. Undated annual charges never leak into it.
export function termPrices(
  input: ComparisonInput,
  rules: Rules,
  term: TermNo,
  draft: CourseDraft,
  selected: TermNo[],
  scholarship: boolean,
) {
  const calendar = attendance(input.schedule, rules);
  const idx = term - 1;
  const current = calendar.byTerm[idx];
  if (!current.dates.length) throw new Error("이번 학기에 등교하는 날이 없어요.");
  const cal = {
    ...calendar,
    days: current.dates.length,
    byTerm: calendar.byTerm.map((v, i) => (i === idx ? v : { ...v, dates: [], possibleDates: [] })),
  };
  const plans = input.plans.map((p) => ({ p, leg: resolvePlan(input, p, selected)[idx] }));
  const prices: Prices = {};
  const range = rules.terms[idx];
  function transport(p: Plan) {
    const details = travel(
      input,
      { ...p, passMonths: confirmedMonths(p, selectionKey(p, selected)) },
      resolvePlan(input, p, selected),
      cal,
      rules.shuttles,
    );
    const uncertain = details.departures.some(({ date, route, override }) => {
      const window =
        input.schedule.classWindows?.[term]?.[date] ??
        input.schedule.classWindows?.[term]?.[weekday(date)];
      const journey = (override ?? route).journey;
      return (
        window &&
        journey &&
        ((journey.toSchool.shuttle &&
          (window.firstClassMin === null || window.walkToClassMin === null)) ||
          (journey.fromSchool.shuttle && window.lastClassMin === null))
      );
    });
    if (uncertain) return null;
    return sum([
      ...details.rows.map((r) => r.krw),
      ...details.passes.map((p) => {
        if (!p.months) return null;
        const n = new Set(
          p.months.filter((ym) => ym >= range.start.slice(0, 7) && ym <= range.end.slice(0, 7)),
        ).size;
        return !n ? 0 : p.unitKrw == null ? null : integer(n * p.unitKrw);
      }),
    ]);
  }
  const home = plans.find(({ leg }) => leg.kind === "home");
  const dorm = plans.find(({ leg }) => leg.kind === "dorm");
  if (home) prices.home = sum([transport(home.p), draft.fixedCost]);
  if (dorm && input.dorm) {
    const charges = dormCharges({ ...input.dorm.terms[idx], scholarship }, range);
    prices.dorm = sum([charges.net, draft.visits, transport(dorm.p)]);
  }
  return prices;
}

export function summarizeCosts(cases: CostCase[]) {
  const plans = Object.keys(cases[0]?.prices ?? {});
  if (
    plans.length < 2 ||
    cases.some(
      (c) =>
        c.problem ||
        c.option.days === 0 ||
        Object.keys(c.prices).length !== plans.length ||
        plans.some((p) => c.prices[p] == null),
    )
  )
    return null;
  const best = cases.map((c) => Math.min(...plans.map((p) => c.prices[p]!)));
  const winners = cases.map((c, i) => plans.filter((p) => c.prices[p] === best[i]));
  if (cases.some((c, i) => plans.some((p) => !Number.isSafeInteger(c.prices[p]! - best[i]))))
    return null;
  const common = plans.filter((p) => winners.every((set) => set.includes(p)));
  const worst = plans.map((id) => {
    const gaps = cases.map((c, i) => integer(c.prices[id]! - best[i]));
    const amount = Math.max(...gaps);
    return { id, amount, example: cases[gaps.indexOf(amount)].option.label };
  });
  const changes = new Map<
    number,
    { index: number; impact: number; from: string; to: string; tie: boolean }
  >();
  for (const [i, a] of cases.entries())
    for (let j = i + 1; j < cases.length; j++) {
      const b = cases[j];
      const differences = a.option.choices.flatMap((x, k) =>
        x !== b.option.choices[k] ? [k] : [],
      );
      if (differences.length !== 1 || winners[i].join() === winners[j].join()) continue;
      const index = differences[0];
      const tie = winners[i].some((p) => winners[j].includes(p));
      // An expensive third plan can move more than the two choices that actually trade places.
      const deltas = [...new Set([...winners[i], ...winners[j]])].map(
        (p) => a.prices[p]! - b.prices[p]!,
      );
      const impact = Math.max(...deltas) - Math.min(...deltas);
      if (!Number.isSafeInteger(impact)) return null;
      const prev = changes.get(index);
      if (!prev || (!tie && prev.tie) || (tie === prev.tie && impact > prev.impact))
        changes.set(index, { index, impact, from: a.option.label, to: b.option.label, tie });
    }
  return {
    common,
    best,
    winners,
    worst,
    leastRisk: worst.filter((p) => p.amount === Math.min(...worst.map((w) => w.amount))),
    changes: [...changes.values()].sort(
      (a, b) => Number(a.tie) - Number(b.tie) || b.impact - a.impact,
    ),
  };
}
