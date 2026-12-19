import type { ComparisonInput, Extra, Leg, Line, Plan, ResolvedLeg, TermNo } from "./types";
import { integer, nonnegative } from "./amounts";
import { terms } from "./calendar";

export function scenarios(input: ComparisonInput) {
  const pending = terms.filter(
    (t) =>
      input.dorm?.terms[t - 1].status === "pending" &&
      input.plans.some((p) => p.terms[t - 1].kind === "dorm"),
  );
  return pending.length === 2 ? ([[1], [2], [1, 2]] as TermNo[][]) : pending.map((n) => [n]);
}

export function resolvePlan(
  input: ComparisonInput,
  plan: Plan,
  selected: TermNo[],
): [ResolvedLeg, ResolvedLeg] {
  function leg(l: Leg, t: TermNo): ResolvedLeg {
    if (l.kind !== "dorm") return l;
    const status = input.dorm?.terms[t - 1].status;
    return status === "selected" || (status === "pending" && selected.includes(t))
      ? { kind: "dorm" }
      : (l.fallback ?? { kind: "unknown" });
  }
  return [leg(plan.terms[0], 1), leg(plan.terms[1], 2)];
}

export function selectionKey(plan: Plan, selected: TermNo[]) {
  return selected.filter((term) => plan.terms[term - 1].kind === "dorm").join("-");
}

export function confirmedMonths(plan: Plan, key: string) {
  return key ? plan.selectedPassMonths?.[key] : plan.passMonths;
}

export function extraLine(item: Extra, days: number, termCount: number): Line {
  const count =
    item.frequency === "manual"
      ? item.count
      : item.frequency === "schoolDay"
        ? days
        : item.frequency === "month"
          ? new Set(item.months).size
          : item.frequency === "term"
            ? termCount
            : 1;
  if (count === undefined || (item.frequency === "manual" && integer(count) < 1))
    throw new Error("비용을 적용할 횟수는 1 이상이어야 해요.");
  const unitKrw = nonnegative(item.unitKrw);
  const krw =
    item.frequency === "month" && !item.months
      ? null
      : count === 0
        ? 0
        : unitKrw === null
          ? null
          : integer(unitKrw * count * (item.kind === "saving" ? -1 : 1));
  return { item: "extra/" + item.label, count, unitKrw, krw };
}

export function dormCharges(
  input: NonNullable<ComparisonInput["dorm"]>["terms"][number],
  rule: { feeKrw: number; scholarshipKrw: number },
) {
  const fee = input.feeKrw ?? rule.feeKrw;
  const award = input.scholarship ? (input.scholarshipKrw ?? rule.scholarshipKrw) : 0;
  const paid = input.paidAtEntryKrw ?? 0;
  nonnegative(fee);
  nonnegative(award);
  nonnegative(paid);
  if (paid > fee) throw new Error("이미 낸 금액이 학기 입사비보다 커요.");
  return { fee, award, paid, net: fee - award, due: fee - paid };
}
