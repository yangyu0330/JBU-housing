import { rules } from "@/config";
import { attendance } from "@/domain/calendar";
import { confirmedMonths, resolvePlan, scenarios, selectionKey } from "@/domain/plans";
import { itinerary } from "@/domain/travel";
import type { ComparisonInput, Plan } from "@/domain/types";

export function passReviews(input: ComparisonInput, plan: Plan) {
  const calendar = attendance(input.schedule, rules);
  const options = [[], ...scenarios({ ...input, plans: [plan] })];
  return options.flatMap((selected) => {
    const legs = resolvePlan(input, plan, selected);
    const key = selectionKey(plan, selected);
    return itinerary(input, legs, calendar)
      .passes.filter(({ full }) => !full)
      .map(({ id, pass, activeMonths }) => ({
        key,
        id,
        activeMonths,
        pending: options.length > 1,
        actual: confirmedMonths(plan, key)?.[id],
        suggested: pass.months.filter((ym) => activeMonths.includes(ym)),
        scope: JSON.stringify([legs, activeMonths, [...new Set(pass.months)].sort()]),
      }));
  });
}

export function setPassMonths(plan: Plan, key: string, id: string, months?: string[]) {
  if (months) {
    if (key) {
      plan.selectedPassMonths ??= {};
      plan.selectedPassMonths[key] ??= {};
    } else plan.passMonths ??= {};
    confirmedMonths(plan, key)![id] = months;
  } else {
    const map = confirmedMonths(plan, key);
    if (!map) return;
    delete map[id];
    if (!Object.keys(map).length) {
      if (key && plan.selectedPassMonths) delete plan.selectedPassMonths[key];
      else delete plan.passMonths;
    }
  }
}

// Keep unrelated fares, times, and weekday changes that do not change the months in use.
export function checkPassScope(previous: ComparisonInput, next: ComparisonInput) {
  for (const plan of next.plans) {
    if (!plan.passMonths && !plan.selectedPassMonths) continue;
    const before = previous.plans.find((p) => p.id === plan.id);
    if (!before?.passMonths && !before?.selectedPassMonths) continue;
    const old = passReviews(previous, before);
    const current = passReviews(next, plan);
    for (const key of ["", ...Object.keys(plan.selectedPassMonths ?? {})]) {
      for (const id of Object.keys(confirmedMonths(plan, key) ?? {})) {
        if (!confirmedMonths(before, key)?.[id]) continue;
        const match = (r: (typeof old)[number]) => r.key === key && r.id === id;
        const review = current.find(match);
        if (!review || review.scope !== old.find(match)?.scope) setPassMonths(plan, key, id);
      }
    }
  }
}
