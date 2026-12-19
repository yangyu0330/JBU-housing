import { rules } from "@/config";
import { attendance } from "@/domain/calendar";
import type { ComparisonInput, Plan, RouteInput } from "@/domain/types";

// Keep an explicit mixed-plan pass confirmation while editing unrelated fields.
function scope(input: ComparisonInput, plan: Plan, routeId: string) {
  const roomFor = (id: string) => input.rent.choices.find((r) => r.id === id);
  const room = roomFor(routeId.startsWith("gap/") ? routeId.slice(4) : routeId);
  const route: RouteInput | undefined =
    routeId === "home"
      ? input.home
      : routeId.startsWith("gap/")
        ? room?.gapTrip === "home"
          ? undefined
          : room?.gapTrip
        : room;
  const ranges = plan.terms.map((leg) => {
    const stay = leg.kind === "dorm" ? leg.fallback : leg;
    const rent = stay?.kind === "rent" ? roomFor(stay.roomId) : undefined;
    return [
      leg,
      rent?.spans,
      rent?.gapTrip === "home",
      rent?.overrides?.filter((o) => o.use === "home").map((o) => o.when),
    ];
  });
  const calendar = attendance(input.schedule, rules);
  const months = [...new Set(calendar.byTerm.flatMap((t) => t.dates.map((d) => d.slice(0, 7))))];
  return JSON.stringify([
    route?.pass?.months,
    ranges,
    months,
    plan.terms.some((l) => l.kind === "dorm")
      ? input.dorm?.overrides?.filter((o) => o.use === "home").map((o) => o.when)
      : null,
  ]);
}
export function checkPassScope(previous: ComparisonInput, next: ComparisonInput) {
  for (const plan of next.plans) {
    if (!plan.passMonths) continue;
    const before = previous.plans.find((p) => p.id === plan.id);
    if (!before?.passMonths) continue;
    for (const id of Object.keys(plan.passMonths)) {
      if (before.passMonths[id] && scope(previous, before, id) !== scope(next, plan, id)) {
        delete plan.passMonths[id];
      }
    }
  }
}
