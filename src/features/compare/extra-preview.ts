import { rules } from "@/config";
import { attendance } from "@/domain/calendar";
import { resolvePlan, scenarios } from "@/domain/plans";
import { extraBasis, itinerary } from "@/domain/travel";
import type { Area, ComparisonInput } from "@/domain/types";
import { rowName } from "./model";

export function extraPreview(input: ComparisonInput, areas: Area[], id?: string) {
  const calendar = attendance(input.schedule, rules);
  return input.plans.flatMap((plan) =>
    [[], ...scenarios({ ...input, plans: [plan] })].flatMap((selected) => {
      const legs = resolvePlan(input, plan, selected);
      const departures = itinerary(input, legs, calendar).days;
      const { days, active } = extraBasis(legs, departures, id);
      if (!active.length) return [];
      return [
        {
          label: rowName({ terms: legs }, input, areas),
          days: days[0] + days[1],
          termCount: active.length,
        },
      ];
    }),
  );
}
