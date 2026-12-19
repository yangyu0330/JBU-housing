import { weekday } from "./calendar";
import type { TermNo } from "./types";

export const stops = ["삼송", "원흥", "백석", "대곡"] as const;
export type Stop = (typeof stops)[number];
export const directions = ["toSchool", "fromSchool"] as const;
export type Direction = (typeof directions)[number];

export type ShuttleTrip = {
  year: number;
  term: TermNo;
  start?: string;
  end?: string;
  weekdays: number[];
  direction: Direction;
  stop: Stop;
  // A time at the passenger's stop, not the origin of a multi-stop line.
  via?: boolean;
  departMin: number;
  arriveMin: number | null;
  durationMin: number | null;
  fareKrw: number | null;
  basis: "notice" | "estimate" | "unknown";
  sourceUrl: string;
};
export type ClassDay = {
  date: string;
  firstClassMin: number;
  lastClassMin: number;
  reachStopMin: number;
  walkToClassMin: number;
  walkToStopMin: number;
  bufferMin: number;
};
export type Ride = {
  trip: ShuttleTrip;
  arriveMin: number;
  waitMin: number;
  rideMin: number;
  basis: "estimate" | "notice";
};
export type ShuttleChoice =
  | { status: "matched"; ride: Ride }
  | { status: "unknown" | "unavailable" }
  | { status: "missed"; trip: ShuttleTrip };

export function serves(stop: Stop, direction: Direction, via?: boolean) {
  if (stop === "대곡") return direction === "fromSchool";
  return stop !== "원흥" || via === true;
}

export function runsOn(trip: ShuttleTrip, date: string, term: TermNo) {
  return (
    trip.year === Number(date.slice(0, 4)) &&
    trip.term === term &&
    (!trip.start || trip.start <= date) &&
    (!trip.end || trip.end >= date) &&
    trip.weekdays.includes(weekday(date)) &&
    serves(trip.stop, trip.direction, trip.via)
  );
}

// A published departure alone does not establish an arrival. A user-provided
// ride duration is always an estimate unless the timetable supplies it.
export function arrival(trip: ShuttleTrip, estimate?: number | null) {
  const duration = trip.durationMin ?? estimate;
  const at = trip.arriveMin ?? (duration == null ? null : trip.departMin + duration);
  if (at === null || at <= trip.departMin || at >= 1440) return null;
  const published =
    trip.basis === "notice" && (trip.arriveMin !== null || trip.durationMin !== null);
  if (trip.basis === "unknown" && trip.arriveMin !== null && trip.durationMin === null) return null;
  return { at, published };
}

export function selectShuttle(
  trips: readonly ShuttleTrip[],
  day: ClassDay,
  term: TermNo,
  stop: Stop,
  direction: Direction,
  estimate?: number | null,
): ShuttleChoice {
  const inbound = direction === "toSchool";
  const ready = inbound ? day.reachStopMin : day.lastClassMin + day.walkToStopMin;
  const matching = trips.filter(
    (t) => t.stop === stop && t.direction === direction && runsOn(t, day.date, term),
  );
  // Keep a notice ahead of a personal estimate for the same departure.
  matching.sort(
    (a, b) =>
      (inbound ? b.departMin - a.departMin : a.departMin - b.departMin) ||
      Number(b.basis === "notice") - Number(a.basis === "notice"),
  );
  let unknown = false;
  let missed: ShuttleTrip | undefined;
  for (const trip of matching) {
    if (trip.departMin < ready) {
      if (!missed || trip.departMin > missed.departMin) missed = trip;
      continue;
    }
    const time = arrival(trip, estimate);
    if (!time) {
      unknown = true;
      continue;
    }
    if (inbound && time.at + day.walkToClassMin + day.bufferMin > day.firstClassMin) {
      missed = trip;
      continue;
    }
    return {
      status: "matched",
      ride: {
        trip,
        arriveMin: time.at,
        waitMin: trip.departMin - ready,
        rideMin: time.at - trip.departMin,
        basis: time.published ? "notice" : "estimate",
      },
    };
  }
  if (unknown) return { status: "unknown" };
  return missed ? { status: "missed", trip: missed } : { status: "unavailable" };
}
