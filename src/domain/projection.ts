import { integer, nonnegative, sum } from "./amounts";
import { simpleInterest } from "./funding";
import type { Comparison, ComparisonInput, LeaseLedger, Line, MonthBill } from "./types";

export type YearChoice = {
  planId: string;
  once?: "auto" | "include" | "exclude";
  adjustment?: { kind: "add" | "save"; krw: number | null };
};
export type Track = [YearChoice, YearChoice, YearChoice, YearChoice];
export const repeatPlan = (planId: string): Track => [
  { planId },
  { planId },
  { planId },
  { planId },
];

const isOnce = (line: Line) =>
  line.frequency === "once" || line.item === "moving" || line.item === "preWindow";
const periodCost = (line: Line) => ["rent", "bills", "interest"].includes(line.item);
const charges = (months: MonthBill[]) => sum(months.flatMap((m) => [m.rentKrw, m.billsKrw]));
const index = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5));
type Obligation = { origin: number; ledger: LeaseLedger };
function offset({ origin, ledger }: Obligation, ym: string) {
  return origin * 12 + index(ym) - index(ledger.months[0].ym);
}

// For a continuing contract the actual later charges win. Never fill gaps
// between known spans. Only model an extension *after* the final charge.
function laterYear(
  obligation: Obligation,
  year: number,
  active: boolean,
  input: ComparisonInput,
  id: string,
) {
  const { ledger } = obligation;
  const start = year * 12;
  const actual = ledger.allCharges.filter((m) => {
    const t = offset(obligation, m.ym);
    return t >= start && t < start + 12;
  });
  const last = offset(obligation, ledger.allCharges.at(-1)!.ym);
  const extension = active
    ? ledger.months.filter((m, i) => start + i > last && m.coverage !== "outside")
    : [];
  // Only the projected pattern repeats the first year's shared bill exclusions.
  // A held deposit still accrues interest in a shared month.
  const payable = extension.filter(
    (m) => !input.common?.some((b) => b.roomId === id && b.ym === m.ym),
  );
  const months = [...actual, ...extension];
  const f = input.rent.choices.find((r) => r.id === id)?.financing;
  let interest: number | null = 0;
  if (f?.loan && months.length) {
    const selected = f.months;
    const count =
      selected === undefined
        ? months.length
        : months.filter((m) => selected.some((ym) => ym.slice(5) === m.ym.slice(5))).length;
    interest = simpleInterest(
      f.loan.principalKrw,
      f.loan.rateBps,
      selected && !selected.length ? null : count,
    );
  }
  return {
    amount: sum([charges(actual), charges(payable), interest]),
    months: actual.length,
    extended: extension.length,
  };
}

export function projectTrack(input: ComparisonInput, comparison: Comparison, track: Track) {
  const obligations = new Map<string, Obligation>();
  let previousRooms = new Set<string>();
  let cumulativeKrw: number | null = 0;
  const years = track.map((choice, year) => {
    const row = comparison.rows.find((r) => r.id === choice.planId);
    const active = row ? comparison.ledgers[row.id] : {};
    const entries = Object.entries(active);
    const parts: (number | null)[] = [];
    let committedMonths = 0,
      projectedMonths = 0;
    const carry: (number | null)[] = [];
    const lines = row?.lines ?? [];
    const oneTimeKrw = sum(
      lines
        .filter((line) => {
          if (!isOnce(line)) return false;
          if (!year || choice.once === "include") return true;
          if (choice.once === "exclude") return false;
          return line.roomId
            ? !previousRooms.has(line.roomId)
            : track[year - 1].planId !== choice.planId;
        })
        .map((l) => l.krw),
    );
    const otherKrw = sum(lines.filter((l) => !periodCost(l) && !isOnce(l)).map((l) => l.krw));
    for (const [id, ledger] of entries) {
      if (!ledger) {
        parts.push(null);
        continue;
      }
      const prior = obligations.get(id);
      if (prior && offset(prior, prior.ledger.allCharges.at(-1)!.ym) >= year * 12) continue;
      // A new lease is anchored to the first year it is used. Its first
      // year's lines already exclude months linked to common obligations.
      obligations.set(id, { origin: year, ledger });
      parts.push(...lines.filter((l) => l.roomId === id && periodCost(l)).map((l) => l.krw));
      if (year) projectedMonths += ledger.months.filter((m) => m.coverage !== "outside").length;
    }
    for (const [id, obligation] of obligations) {
      if (obligation.origin === year) continue;
      const selected = Object.hasOwn(active, id);
      const later = laterYear(obligation, year, selected, input, id);
      committedMonths += later.months;
      projectedMonths += later.extended;
      (selected ? parts : carry).push(later.amount);
    }
    const housingKrw = sum(parts);
    const carryKrw = sum(carry);
    const adjustment = year ? choice.adjustment : undefined;
    const change = adjustment ? nonnegative(adjustment.krw) : 0;
    const adjustmentKrw = change === null ? null : adjustment?.kind === "save" ? -change : change;
    const annualKrw = row ? sum([otherKrw, oneTimeKrw, housingKrw, carryKrw, adjustmentKrw]) : null;
    cumulativeKrw = sum([cumulativeKrw, annualKrw]);
    previousRooms = new Set(Object.keys(active));
    return {
      planId: choice.planId,
      annualKrw,
      cumulativeKrw,
      oneTimeKrw,
      otherKrw,
      housingKrw,
      carryKrw,
      adjustmentKrw,
      committedMonths,
      projectedMonths,
    };
  });
  const after = Array.from(obligations.values()).flatMap((ob) =>
    ob.ledger.allCharges.filter((m) => offset(ob, m.ym) >= track.length * 12),
  );
  return {
    years,
    totalKrw: years.at(-1)!.cumulativeKrw,
    remainingKrw: charges(after),
    remainingMonths: after.length,
  };
}
export function compareTracks(
  a: ReturnType<typeof projectTrack>,
  b: ReturnType<typeof projectTrack>,
) {
  return a.totalKrw === null || b.totalKrw === null ? null : integer(b.totalKrw - a.totalKrw);
}
