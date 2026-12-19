import { classOn, personalTrips, type Journey } from "./journey";
import { arrival, runsOn, serves, type ShuttleTrip } from "./shuttle";
import { attendance } from "./calendar";
import { itinerary } from "./travel";
import type { ComparisonInput, ResolvedLeg, Rules, Schedule, TermNo } from "./types";

export type Status = "backup" | "single" | "none" | "unknown" | "direct";
export type Slot = {
  depart: number;
  arrive: number | null;
  classroom: number | null;
  margin: number | null;
  fits: boolean;
  estimate: boolean;
};
export type Assessment = {
  status: Status;
  reason?: string;
  slots: Slot[];
  last?: Slot;
  safe?: Slot;
  next?: Slot;
  reserve?: Slot;
  earlierBy?: number;
  first?: number;
  reach?: number;
  buffer?: number;
  unknown?: boolean;
  stop?: string;
};
export function assessBackup(
  journey: Journey | undefined,
  date: string,
  term: TermNo,
  notices: readonly ShuttleTrip[],
  schedule?: Schedule,
  includeEstimates = true,
  planned?: number,
): Assessment {
  const unverified = (reason: string): Assessment => ({ status: "unknown", reason, slots: [] });
  if (!journey) return unverified("정류장과 편도 경로를 입력해 주세요.");
  const shuttle = journey.toSchool.shuttle;
  if (!shuttle) return { status: "direct", slots: [], reason: "셔틀을 이용하지 않는 경로예요." };
  const { stop } = shuttle;
  const {
    firstClassMin: first,
    reachStopMin: reach,
    bufferMin: buffer,
    walkToClassMin: walk,
  } = classOn(journey, date, term, schedule);
  if (first === null || reach === null || buffer === null || walk === null)
    return unverified("첫 수업, 정류장 도착, 하차 후 이동시간과 여유를 확인해 주세요.");
  const candidates = [
    ...notices,
    ...(includeEstimates ? personalTrips(shuttle, "toSchool", term) : []),
  ].filter(
    (t) =>
      t.stop === stop &&
      t.direction === "toSchool" &&
      t.term === term &&
      t.year === Number(date.slice(0, 4)) &&
      serves(stop, t.direction, t.via) &&
      (!t.start || date >= t.start) &&
      (!t.end || date <= t.end),
  );
  if (!candidates.length)
    return unverified(
      date.slice(0, 4) +
        "년 " +
        term +
        "학기 운행표 미확인" +
        (!includeEstimates ? " · 예상편 제외" : ""),
    );
  const byMinute = new Map<number, ShuttleTrip[]>();
  for (const trip of candidates) {
    if (!runsOn(trip, date, term)) continue;
    const set = byMinute.get(trip.departMin) ?? [];
    set.push(trip);
    byMinute.set(trip.departMin, set);
  }
  const slots: Slot[] = [...byMinute]
    .sort(([a], [b]) => a - b)
    .map(([depart, group]) => {
      const official = group.filter((t) => t.basis !== "estimate");
      const times = (official.length ? official : group).map((t) =>
        arrival(t, includeEstimates ? shuttle.estimatedRideMin : null),
      );
      const time = times.every((t) => t?.at === times[0]?.at) ? times[0] : null;
      const arrive = time?.at ?? null;
      const classroom = arrive === null ? null : arrive + walk;
      const margin = classroom === null ? null : first - classroom;
      return {
        depart,
        arrive,
        classroom,
        margin,
        fits: margin !== null && margin >= buffer,
        estimate: !!time && !time.published,
      };
    });
  const ready = slots.filter((s) => s.depart >= reach);
  const unknown = ready.some((s) => s.margin === null && s.depart + 1 + walk + buffer <= first);
  const feasible = ready.filter((s) => s.fits);
  const last = feasible.at(-1),
    safe = feasible.at(-2);
  const target = planned ?? last?.depart;
  const later = target === undefined ? [] : ready.filter((s) => s.depart > target);
  const earlier = slots.filter((s) => s.fits).at(-2);
  const status = safe ? "backup" : unknown ? "unknown" : last ? "single" : "none";
  return {
    slots,
    status,
    first,
    reach,
    buffer,
    stop,
    unknown,
    last,
    safe,
    next: later[0],
    reserve: planned === undefined ? (safe ? last : undefined) : later.find((s) => s.fits),
    earlierBy: earlier && earlier.depart < reach ? reach - earlier.depart : undefined,
    reason:
      status === "unknown"
        ? "도착 시각이 없는 편이 있어요."
        : status === "none"
          ? slots.length
            ? "정류장 도착 또는 수업 시각에 맞지 않아요."
            : "등록된 운행표에 이 요일의 편이 없어요."
          : undefined,
  };
}
export type AssessedDay = { date: string; routeId: string; assessment: Assessment };
export function planDays(
  input: ComparisonInput,
  legs: ResolvedLeg[],
  term: TermNo,
  rules: Rules,
  includeEstimates: boolean,
): AssessedDay[] {
  return itinerary(input, legs, attendance(input.schedule, rules))
    .days.filter((d) => d.term === term)
    .map(({ date, id, route, override }) => ({
      date,
      routeId: id,
      assessment:
        id === "dorm" && !override
          ? { status: "direct" as const, slots: [], reason: "수경재 거주일" }
          : !(override ?? route).journey && (override ?? route).walking
            ? { status: "direct" as const, slots: [], reason: "걸어서 등교하는 날이에요." }
            : assessBackup(
                (override ?? route).journey,
                date,
                term,
                rules.shuttles ?? [],
                input.schedule,
                includeEstimates,
              ),
    }));
}
export function coverage(days: AssessedDay[]) {
  const counts: Record<Status, number> = { backup: 0, single: 0, none: 0, unknown: 0, direct: 0 };
  for (const d of days) counts[d.assessment.status]++;
  const total = days.length - counts.direct;
  return {
    ...counts,
    total,
    all: total > 0 && counts.backup === total,
    estimated: days.some((d) => d.assessment.safe?.estimate || d.assessment.last?.estimate),
  };
}
