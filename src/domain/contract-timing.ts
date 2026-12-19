import { monthsFrom } from "./calendar";
import type { Deal } from "./types";

function median(sample: number[]) {
  if (!sample.length) return null;
  const sorted = [...sample].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

export function compareMonths(first: string, values: (number | null)[], from: number, to: number) {
  if ([from, to].some((m) => !Number.isInteger(m) || m < 1 || m > 12) || from === to)
    throw new Error("서로 다른 두 달을 선택해 주세요.");
  const months = monthsFrom(first, values.length);
  const step = (to - from + 12) % 12;
  const periods = months.flatMap((start, i) => {
    if (Number(start.slice(5)) !== from || i + step >= months.length) return [];
    const a = values[i],
      b = values[i + step];
    if (a === null || b === null || !(a > 0 && b > 0) || !Number.isFinite(a + b)) return [];
    return [{ start, end: months[i + step], a, b, change: ((b - a) / a) * 100 }];
  });
  return {
    periods,
    median: median(periods.map((p) => p.change)),
    up: periods.filter((p) => p.change > 0).length,
    down: periods.filter((p) => p.change < 0).length,
  };
}

export type TimingBasis = "signedOn" | "leaseStartYm";
// Group by the selected field only. The public transaction snapshot is
// bounded by signing date; a lease can start before or after that window.
export function monthSample(deals: Deal[], basis: TimingBasis, month: number) {
  const matching = deals.filter((d) => Number(d[basis]?.slice(5, 7)) === month);
  const ym = [...new Set(matching.map((d) => d[basis]!.slice(0, 7)))].sort();
  return { count: matching.length, median: median(matching.map((d) => d.rentKrw)), ym };
}
