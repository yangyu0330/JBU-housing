import { integer, nonnegative, sum } from "./amounts";
import { weekday } from "./calendar";
import {
  directions,
  selectShuttle,
  serves,
  type ClassDay,
  type Direction,
  type Ride,
  type ShuttleTrip,
  type Stop,
} from "./shuttle";
import type { Point, TermNo, Schedule } from "./types";

export type Segment = {
  fareKrw: number | null;
  durationMin: number | null;
  passKrw?: number | null;
  manual?: { fareKrw: number | null; durationMin: number | null };
  corrected?: { fareKrw?: boolean; durationMin?: boolean };
  estimate?: {
    fareKrw: number;
    durationMin: number;
    walkMin?: number;
    transfers?: number;
    source: "odsay";
  };
};
export type Departure = {
  year: number;
  term: TermNo | "both";
  weekdays: number[];
  departMin: number | null;
  durationMin: number | null;
  fareKrw: number | null;
  via?: boolean;
};
export type Shuttle = {
  stop: Stop;
  link: Segment;
  services: Departure[];
  // Used only for current notices that have no published arrival or ride time.
  estimatedRideMin?: number | null;
};
export type JourneyLeg = { direct: Segment; shuttle?: Shuttle };
export type ClassTimes = { [K in Exclude<keyof ClassDay, "date">]: number | null };
export type Journey = Record<Direction, JourneyLeg> & {
  origin?: Point & { label: string };
  classes: ClassTimes;
  byWeekday?: Record<number, Partial<ClassTimes>>;
  preferRouteEnd?: boolean;
};
type Amounts = { fareKrw: number | null; durationMin: number | null };
export type LegResult = Amounts &
  (
    | { kind: "direct" }
    | { kind: "fallback"; reason: "unknown" | "unavailable" | "missed"; extraKrw: number | null }
    | {
        kind: "shuttle";
        ride: Ride;
        beforeMin: number | null;
        afterMin: number | null;
        savedKrw: number | null;
      }
  );
export type JourneyDay = Amounts & Record<Direction, LegResult> & { date: string };

export const emptySegment = (): Segment => ({ fareKrw: null, durationMin: null });
export const emptyJourney = (): Journey => ({
  toSchool: { direct: emptySegment() },
  fromSchool: { direct: emptySegment() },
  classes: {
    firstClassMin: null,
    lastClassMin: null,
    reachStopMin: null,
    walkToClassMin: null,
    walkToStopMin: null,
    bufferMin: null,
  },
});

function minutes(value: number | null, max = 1440) {
  if (value !== null && (integer(value, "시간") < 0 || value > max))
    throw new Error("입력한 시간을 확인해 주세요.");
}
function checkSegment(segment: Segment) {
  nonnegative(segment.fareKrw, "편도 운임");
  nonnegative(segment.passKrw ?? null, "추가 운임");
  minutes(segment.durationMin);
}
export function validateJourney(journey: Journey) {
  for (const direction of directions) {
    const { direct, shuttle } = journey[direction];
    checkSegment(direct);
    if (!shuttle) continue;
    checkSegment(shuttle.link);
    if (shuttle.stop === "대곡" && direction === "toSchool")
      throw new Error("대곡역은 하교편만 이용할 수 있어요.");
    if (shuttle.estimatedRideMin != null) {
      minutes(shuttle.estimatedRideMin);
      if (!shuttle.estimatedRideMin) throw new Error("셔틀 승차시간은 1분 이상으로 입력해 주세요.");
    }
    const departures = new Set<string>();
    for (const service of shuttle.services) {
      if (!serves(shuttle.stop, direction, service.via))
        throw new Error("원흥역을 경유하는 편인지 확인해 주세요.");
      if (
        !service.weekdays.length ||
        service.weekdays.some((w) => !Number.isInteger(w) || w < 1 || w > 7)
      )
        throw new Error("예상 운행 요일을 골라 주세요.");
      if (service.departMin === null) throw new Error("셔틀 출발 시각을 입력해 주세요.");
      minutes(service.departMin, 1439);
      for (const term of service.term === "both" ? [1, 2] : [service.term]) {
        for (const day of service.weekdays) {
          const key = [service.year, term, day, service.departMin].join("/");
          if (departures.has(key))
            throw new Error("같은 학기·요일에 출발 시각이 겹치는 예상편이 있어요.");
          departures.add(key);
        }
      }
      minutes(service.durationMin);
      if (
        service.durationMin !== null &&
        (service.durationMin === 0 || service.departMin + service.durationMin >= 1440)
      )
        throw new Error("승차시간과 당일 도착 시각을 확인해 주세요.");
      nonnegative(service.fareKrw, "셔틀 운임");
    }
  }
  for (const changes of [{}, ...Object.values(journey.byWeekday ?? {})]) {
    const times = { ...journey.classes, ...changes };
    for (const [key, n] of Object.entries(times))
      minutes(n, key.startsWith("walk") || key === "bufferMin" ? 1440 : 1439);
    if (
      journey.toSchool.shuttle &&
      journey.fromSchool.shuttle &&
      times.firstClassMin !== null &&
      times.lastClassMin !== null &&
      times.firstClassMin > times.lastClassMin
    )
      throw new Error("첫 수업과 마지막 수업의 시각을 확인해 주세요.");
  }
}
export function personalTrips(shuttle: Shuttle, direction: Direction, term: TermNo): ShuttleTrip[] {
  return shuttle.services.flatMap((s) =>
    s.departMin === null || (s.term !== "both" && s.term !== term)
      ? []
      : [
          {
            ...s,
            stop: shuttle.stop,
            direction,
            term,
            departMin: s.departMin,
            arriveMin: null,
            basis: "estimate" as const,
            sourceUrl: "",
          },
        ],
  );
}
const fare = (s: Segment, pass: boolean) => (pass ? (s.passKrw ?? null) : s.fareKrw);
const delta = (a: number | null, b: number | null) =>
  a === null || b === null ? null : integer(a - b);

function legResult(
  leg: JourneyLeg,
  direction: Direction,
  day: ClassTimes,
  date: string,
  term: TermNo,
  notices: readonly ShuttleTrip[],
  pass: boolean,
): LegResult {
  const direct = { durationMin: leg.direct.durationMin, fareKrw: fare(leg.direct, pass) };
  const { shuttle } = leg;
  if (!shuttle) return { ...direct, kind: "direct" };
  const inbound = direction === "toSchool";
  const { firstClassMin, lastClassMin, reachStopMin, walkToClassMin, walkToStopMin, bufferMin } =
    day;
  const fallback = (
    reason: "unknown" | "missed" | "unavailable",
    extraKrw: number | null = null,
  ): LegResult => ({
    ...direct,
    kind: "fallback",
    reason,
    extraKrw,
  });
  if (
    inbound
      ? firstClassMin === null ||
        reachStopMin === null ||
        walkToClassMin === null ||
        bufferMin === null
      : lastClassMin === null || walkToStopMin === null
  )
    return fallback("unknown");

  // The other direction's fields are never used in this selection.
  const choice = selectShuttle(
    [...notices, ...personalTrips(shuttle, direction, term)],
    {
      date,
      firstClassMin: firstClassMin ?? 0,
      lastClassMin: lastClassMin ?? 0,
      reachStopMin: reachStopMin ?? 0,
      walkToClassMin: walkToClassMin ?? 0,
      walkToStopMin: walkToStopMin ?? 0,
      bufferMin: bufferMin ?? 0,
    },
    term,
    shuttle.stop,
    direction,
    shuttle.estimatedRideMin,
  );
  const rideCost = (trip: ShuttleTrip) => sum([fare(shuttle.link, pass), trip.fareKrw]);
  if (choice.status === "missed")
    return fallback("missed", delta(direct.fareKrw, rideCost(choice.trip)));
  if (choice.status !== "matched") return fallback(choice.status);

  const { ride } = choice;
  const beforeMin = inbound ? shuttle.link.durationMin : walkToStopMin;
  const afterMin = inbound ? walkToClassMin : shuttle.link.durationMin;
  const fareKrw = rideCost(ride.trip);
  return {
    kind: "shuttle",
    ride,
    beforeMin,
    afterMin,
    fareKrw,
    savedKrw: delta(direct.fareKrw, fareKrw),
    durationMin: sum([beforeMin, ride.waitMin, ride.rideMin, afterMin]),
  };
}
export function classTiming(journey: Journey, date: string, term: TermNo, schedule?: Schedule) {
  const dow = weekday(date);
  const base = { ...journey.classes, ...journey.byWeekday?.[dow] };
  const windows = schedule?.classWindows?.[term];
  const window = windows?.[date] ?? windows?.[dow];
  const routeEnd = base.lastClassMin;
  const routeSource = journey.byWeekday?.[dow]?.lastClassMin != null ? "요일별 경로" : "공통 경로";
  if (!window) return { classes: base, source: routeSource, routeEnd, timetableEnd: undefined };
  const earlier =
    window.includeBase &&
    base.firstClassMin !== null &&
    window.firstClassMin !== null &&
    base.firstClassMin <= window.firstClassMin;
  const timetableEnd = window.lastClassMin;
  const useRoute = journey.preferRouteEnd && routeEnd !== null;
  const classes = {
    ...base,
    firstClassMin:
      window.includeBase && base.firstClassMin === null
        ? null
        : earlier
          ? base.firstClassMin
          : window.firstClassMin,
    lastClassMin: useRoute
      ? routeEnd
      : window.includeBase
        ? routeEnd === null || timetableEnd === null
          ? null
          : Math.max(routeEnd, timetableEnd)
        : timetableEnd,
    walkToClassMin:
      earlier || window.walkToClassMin === undefined ? base.walkToClassMin : window.walkToClassMin,
  };
  const source = useRoute ? routeSource : window.includeBase ? "시간표와 경로 종합" : "시간표";
  return { classes, source, routeEnd, timetableEnd };
}
export function classOn(journey: Journey, date: string, term: TermNo, schedule?: Schedule) {
  return classTiming(journey, date, term, schedule).classes;
}
export function journeyDay(
  journey: Journey,
  date: string,
  term: TermNo,
  notices: readonly ShuttleTrip[] = [],
  pass = false,
  schedule?: Schedule,
): JourneyDay {
  const day = classOn(journey, date, term, schedule);
  const leg = (direction: Direction) =>
    legResult(journey[direction], direction, day, date, term, notices, pass);
  const toSchool = leg("toSchool"),
    fromSchool = leg("fromSchool");
  return {
    date,
    toSchool,
    fromSchool,
    fareKrw: sum([toSchool.fareKrw, fromSchool.fareKrw]),
    durationMin: sum([toSchool.durationMin, fromSchool.durationMin]),
  };
}
