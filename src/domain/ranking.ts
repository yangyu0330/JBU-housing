import type { Comparison, CostRow, DormGraph, LeaseLedger, RentalComparison } from "./types";
import { integer } from "./amounts";

export function winners(rows: CostRow[], key: "annualKrw" | "annualMin") {
  const known = rows.filter((row) => row[key] !== null);
  if (known.length < 2) return [];
  const best = Math.min(...known.map((row) => row[key]!));
  return known
    .filter((row) => row[key] === best)
    .map((row) => row.id)
    .sort();
}
export function buildDormGraph(
  maxDays: number,
  home: { fixedKrw: number; dailyKrw: number },
  dormAnnualKrw: number,
): DormGraph {
  const { fixedKrw, dailyKrw } = home;
  const points = Array.from({ length: maxDays }, (_, i) => ({
    days: i + 1,
    homeKrw: integer(fixedKrw + (i + 1) * dailyKrw),
    dormKrw: dormAnnualKrw,
  }));
  if (dailyKrw === 0)
    return {
      points,
      equalDay: null,
      cheaperFrom: null,
      flatWinner: fixedKrw === dormAnnualKrw ? "tie" : fixedKrw < dormAnnualKrw ? "home" : "dorm",
    };
  return {
    points,
    flatWinner: null,
    equalDay: points.find((p) => p.homeKrw === p.dormKrw)?.days ?? null,
    cheaperFrom: points.find((p) => p.dormKrw < p.homeKrw)?.days ?? null,
  };
}

function singleRoom(ledgers: Record<string, LeaseLedger | null>) {
  const all = Object.values(ledgers);
  return all.length === 1 ? all[0] : null;
}

export function rentCap(
  row: CostRow,
  ledgers: Record<string, LeaseLedger | null>,
  budget: number | null,
) {
  const room = singleRoom(ledgers);
  if (row.annualKrw === null || budget === null || !room?.standardRentMonths) return null;
  const count = BigInt(room.standardRentMonths);
  const fixed = BigInt(row.annualKrw) - BigInt(room.standardRentKrw) * count;
  const rest = BigInt(budget) - fixed;
  const cap = Number((rest < 0n ? rest - count + 1n : rest) / count);
  return Number.isSafeInteger(cap) ? cap : null;
}

function savedHourRate(delta: number | null, minutes: number | null) {
  if (!delta || !minutes || Math.sign(delta) !== Math.sign(minutes)) return null;
  const duration = BigInt(Math.abs(minutes));
  const rate = Number((BigInt(Math.abs(delta)) * 60n + duration / 2n) / duration);
  return Number.isSafeInteger(rate) ? rate : null;
}

export function compareRentals(
  result: Comparison,
  referenceId: string,
  targetId: string,
): RentalComparison | null {
  const rental = (id: string) =>
    result.rows.find((r) => r.id === id && r.terms.some((l) => l.kind === "rent"));
  const a = rental(referenceId),
    b = rental(targetId);
  if (!a || !b || a === b) return null;
  const annualDeltaKrw =
    a.annualKrw === null || b.annualKrw === null ? null : b.annualKrw - a.annualKrw;
  const savedMin = a.annualMin === null || b.annualMin === null ? null : a.annualMin - b.annualMin;
  const limit = rentCap(b, result.ledgers[b.id], a.annualKrw);
  const reference = singleRoom(result.ledgers[a.id]);
  const premium = reference && limit !== null ? limit - reference.standardRentKrw : null;
  return {
    referenceId,
    targetId,
    annualDeltaKrw,
    savedMin,
    monthlyPremiumKrw: Number.isSafeInteger(premium) ? premium : null,
    krwPerSavedHour: savedHourRate(annualDeltaKrw, savedMin),
  };
}
