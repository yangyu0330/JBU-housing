import { integer, sum } from "./amounts";
import { weekday } from "./calendar";
import type { JourneyDay } from "./journey";
import { directions, type Direction } from "./shuttle";
import type { CostRow } from "./types";

type ServiceDay = {
  days: number;
  toSchool: number;
  fromSchool: number;
  both: number;
  unverified: Record<Direction | "both", number>;
  estimates: number;
};
export type Mobility = {
  days: number;
  resolvedDays: number;
  longestMin: number | null;
  unknownTime: boolean;
  rides: number;
  estimatedRides: number;
  fallbacks: number;
  missed: number;
  savedKrw: number | null;
  fallbackKrw: number | null;
  missedExtraKrw: number | null;
  weekdays: Record<number, ServiceDay>;
};

export function emptyMobility(): Mobility {
  return {
    days: 0,
    resolvedDays: 0,
    longestMin: null,
    unknownTime: false,
    rides: 0,
    estimatedRides: 0,
    fallbacks: 0,
    missed: 0,
    savedKrw: 0,
    fallbackKrw: 0,
    missedExtraKrw: 0,
    weekdays: {},
  };
}

export function recordDay(summary: Mobility, date: string, journey?: JourneyDay) {
  const day = (summary.weekdays[weekday(date)] ??= {
    days: 0,
    toSchool: 0,
    fromSchool: 0,
    both: 0,
    unverified: { toSchool: 0, fromSchool: 0, both: 0 },
    estimates: 0,
  });
  summary.days++;
  day.days++;
  if (!journey) {
    // A round-trip duration is not evidence about either one-way duration.
    summary.unknownTime = true;
    day.unverified.toSchool++;
    day.unverified.fromSchool++;
    day.unverified.both++;
    return;
  }
  summary.resolvedDays++;
  let missed = false,
    estimated = false;
  for (const direction of directions) {
    const leg = journey[direction];
    if (leg.durationMin === null) summary.unknownTime = true;
    else summary.longestMin = Math.max(summary.longestMin ?? 0, leg.durationMin);
    if (leg.kind === "shuttle") {
      summary.rides++;
      day[direction]++;
      if (leg.ride.basis === "estimate") {
        summary.estimatedRides++;
        estimated = true;
      }
      summary.savedKrw = sum([summary.savedKrw, leg.savedKrw]);
    } else if (leg.kind === "fallback") {
      summary.fallbacks++;
      summary.fallbackKrw = sum([summary.fallbackKrw, leg.fareKrw]);
      if (leg.reason === "missed") {
        missed = true;
        summary.missed++;
        summary.missedExtraKrw = sum([summary.missedExtraKrw, leg.extraKrw]);
      } else day.unverified[direction]++;
    } else day.unverified[direction]++;
  }
  if (journey.toSchool.kind === "shuttle" && journey.fromSchool.kind === "shuttle") day.both++;
  else if (!missed) day.unverified.both++;
  if (estimated) day.estimates++;
}

export type RouteCriteria = {
  maxMin: number | null;
  weekdays: number[];
  direction: Direction | "both";
};
export type Match = "match" | "unknown" | "excluded";
export function satisfies(summary: Mobility | undefined, criteria: RouteCriteria): Match {
  if (criteria.maxMin === null && !criteria.weekdays.length) return "match";
  if (!summary?.days) return "unknown";
  let unknown = false;
  if (criteria.maxMin !== null) {
    if (summary.longestMin !== null && summary.longestMin > criteria.maxMin) return "excluded";
    if (summary.unknownTime || summary.longestMin === null) unknown = true;
  }
  for (const n of criteria.weekdays) {
    const day = summary.weekdays[n];
    if (!day) {
      unknown = true;
      continue;
    }
    if (day[criteria.direction] === day.days) continue;
    if (day[criteria.direction] + day.unverified[criteria.direction] < day.days) return "excluded";
    unknown = true;
  }
  return unknown ? "unknown" : "match";
}

// Compare exact won-minutes before rounding to whole won for display.
export function timeRanking(
  rows: Pick<CostRow, "id" | "annualKrw" | "annualMin">[],
  hourlyKrw: number,
) {
  if (integer(hourlyKrw) < 0) throw new Error("시간 가치는 0원 이상으로 입력해 주세요.");
  const scores = rows
    .flatMap((row) => {
      if (row.annualMin === null || row.annualKrw === null) return [];
      const value = BigInt(row.annualKrw) * 60n + BigInt(row.annualMin) * BigInt(hourlyKrw);
      return [{ id: row.id, value }];
    })
    .sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
  let rank = 0;
  return scores.map(({ id, value }, index) => {
    if (scores[index - 1]?.value !== value) rank = index + 1;
    const rounded = value >= 0n ? (value + 30n) / 60n : (value - 29n) / 60n;
    return { id, rank, adjustedKrw: integer(Number(rounded), "환산액") };
  });
}
