import { integer, nonnegative, sum } from "./amounts";
import { type Attendance, terms, weekday, plusDays } from "./calendar";
import type {
  ComparisonInput,
  Line,
  Plan,
  ResolvedLeg,
  RouteInput,
  RouteOverride,
  RouteSummary,
  Schedule,
  TermNo,
  Trip,
} from "./types";

import { journeyDay, validateJourney } from "./journey";
import { coversDate } from "./lease";
import { emptyMobility, recordDay } from "./mobility";
import type { ShuttleTrip } from "./shuttle";

type When = RouteOverride["when"];

export function whenKey(when: When) {
  if ("date" in when) return plusDays(when.date, 0);
  if ("ym" in when) return when.ym;
  return when.term + "/" + (when.weekday ?? "");
}
function validateTrip(trip: Trip) {
  if (trip.journey) validateJourney(trip.journey);
  nonnegative(trip.dailyKrw, "왕복비");
  if (trip.dailyMin !== null && (integer(trip.dailyMin) < 0 || trip.dailyMin > 1440))
    throw new Error("왕복 시간은 0~1,440분으로 입력해 주세요.");
}

export function checkRoute(route: RouteInput, isHome = false) {
  validateTrip(route);
  const keys = new Set<string>();
  for (const { when, use } of route.overrides ?? []) {
    const key = whenKey(when);
    if (keys.has(key)) throw new Error("한 경로에 같은 조건의 예외를 두 번 넣을 수 없어요.");
    keys.add(key);
    if (use === "home" && isHome) throw new Error("본가 경로는 직접 입력해 주세요.");
    if (use !== "home") validateTrip(use);
  }
  if (route.pass) {
    nonnegative(route.pass.monthlyKrw);
    if (route.pass.regularKrw !== undefined) nonnegative(route.pass.regularKrw);
  }
}

export function matchingOverride(overrides: RouteInput["overrides"], date: string, term: TermNo) {
  if (!overrides?.length) return;
  const keys = [date, term + "/" + weekday(date), date.slice(0, 7), term + "/"];
  for (const key of keys) {
    const found = overrides.find(
      ({ when }) => ("date" in when ? when.date : whenKey(when)) === key,
    );
    if (found) return found;
  }
}
const overrideFor = (route: RouteInput, date: string, term: TermNo) =>
  matchingOverride(route.overrides, date, term)?.use;
function fareAt(route: RouteInput, months: string[] | undefined, date: string, override?: Trip) {
  if (override) return override.dailyKrw;
  if (!route.pass || months?.includes(date.slice(0, 7))) return route.dailyKrw;
  // Editors collect both fares. A legacy input with a confirmed pass may
  // explicitly provide one daily rate for every month.
  if (route.pass.regularKrw !== undefined) return route.pass.regularKrw;
  return months?.length ? route.dailyKrw : null;
}

function valuesOn(
  route: RouteInput,
  months: string[] | undefined,
  override: Trip | undefined,
  date: string,
  term: TermNo,
  notices: readonly ShuttleTrip[],
  schedule: Schedule,
) {
  const trip = override ?? route;
  if (!trip.journey) return { fare: fareAt(route, months, date, override), minutes: trip.dailyMin };
  // A specific override already describes the out-of-pocket journey on that day.
  const pass = !override && !!route.pass && !!months?.includes(date.slice(0, 7));
  const journey = journeyDay(trip.journey, date, term, notices, pass, schedule);
  return { fare: journey.fareKrw, minutes: journey.durationMin, journey };
}

// An unselected weekday can still appear in a projection from 1 to D days.
// With different rates on those dates there is no single break-even day.
function projectionFare(
  route: RouteInput,
  months: string[] | undefined,
  calendar: Attendance,
  notices: readonly ShuttleTrip[],
  schedule: Schedule,
) {
  if (!route.journey && !route.pass && !route.overrides?.length) return route.dailyKrw;
  let first: number | undefined;
  for (const term of terms) {
    for (const date of calendar.byTerm[term - 1].possibleDates) {
      const override = overrideFor(route, date, term);
      if (override === "home") return null;
      const { fare } = valuesOn(route, months, override, date, term, notices, schedule);
      if (fare === null || (first !== undefined && first !== fare)) return null;
      first = fare;
    }
  }
  return first ?? null;
}
const unknown: RouteInput = { dailyKrw: null, dailyMin: null };

// The editor and calculator must agree on departure days, including gaps and home overrides.
type Departure = { term: TermNo; date: string; id: string; route: RouteInput; override?: Trip };

// Per-day costs follow departures, while per-term costs follow residence.
// A home departure during a dorm or rental term also activates home expenses.
export function extraBasis(
  legs: ResolvedLeg[],
  departures: Pick<Departure, "term" | "id">[],
  id?: string,
) {
  const days = terms.map(
    (term) => departures.filter((day) => day.term === term && (!id || day.id === id)).length,
  );
  const active = terms.filter((term) => {
    const leg = legs[term - 1];
    if (!id) return leg.kind !== "inactive" && leg.kind !== "unknown";
    if (id === "home" && days[term - 1]) return true;
    return leg.kind === "rent" ? leg.roomId === id : leg.kind === id;
  });
  return { days, active };
}
export function itinerary(
  input: ComparisonInput,
  legs: ResolvedLeg[],
  calendar: Attendance,
  validate = false,
) {
  const routes = new Map<string, RouteInput>([
    ["home", input.home ?? unknown],
    [
      "dorm",
      { dailyKrw: 0, dailyMin: input.dorm?.dailyMin ?? null, overrides: input.dorm?.overrides },
    ],
  ]);
  const rooms = new Map(input.rent.choices.map((room) => [room.id, room]));
  for (const room of rooms.values()) {
    routes.set(room.id, room);
    if (room.gapTrip && room.gapTrip !== "home") routes.set("gap/" + room.id, room.gapTrip);
  }
  function startId(leg: ResolvedLeg, date: string) {
    if (leg.kind !== "rent") return leg.kind;
    const room = rooms.get(leg.roomId);
    if (!room?.spans.length) return "unknown";
    if (coversDate(room, date)) return room.id;
    return room.gapTrip === "home" ? "home" : "gap/" + room.id;
  }
  const checked = new Set<string>();
  function read(id: string) {
    const route = routes.get(id) ?? unknown;
    if (validate && !checked.has(id)) {
      checkRoute(route, id === "home");
      checked.add(id);
    }
    return route;
  }
  const days: Departure[] = [];
  for (const term of terms) {
    const leg = legs[term - 1];
    const dates = calendar.byTerm[term - 1].dates;
    if (validate && dates.length && leg.kind === "inactive")
      throw new Error(term + "학기 등교일에 살 곳을 선택해 주세요.");
    for (const date of dates) {
      let id = startId(leg, date);
      let route = read(id);
      let override = overrideFor(route, date, term);
      if (override === "home") {
        id = "home";
        route = read(id);
        override = overrideFor(route, date, term);
      }
      if (override === "home") throw new Error("본가 경로는 직접 입력해 주세요.");
      days.push({ term, date, id, route, override });
    }
  }
  const passes = [...new Set(days.map((day) => day.id))].flatMap((id) => {
    const pass = routes.get(id)?.pass;
    if (!pass) return [];
    const full =
      legs.every((l) =>
        l.kind === "home" ? id === "home" : l.kind === "rent" && l.roomId === id,
      ) && days.every((day) => day.id === id);
    const active = days.filter((day) => day.id === id && !day.override);
    const activeMonths = [...new Set(active.map(({ date }) => date.slice(0, 7)))];
    return [{ id, pass, full, activeMonths }];
  });
  return { days, routes, passes };
}

export type DailyTravel = {
  date: string;
  term: TermNo;
  id: string;
  minutes: number | null;
  krw: number | null;
  toSchool?: number | null;
  fromSchool?: number | null;
  custom: boolean;
};
export function travel(
  input: ComparisonInput,
  plan: Plan,
  legs: ResolvedLeg[],
  calendar: Attendance,
  notices: readonly ShuttleTrip[] = [],
  observe?: (value: DailyTravel) => void,
) {
  const mobility = emptyMobility();
  const summaries = new Map<string, RouteSummary>();
  const passes: (Line & { months?: string[] })[] = [];
  const { days, routes, passes: uses } = itinerary(input, legs, calendar, true);
  const confirmed = new Map(
    uses.map(({ id, full, pass }) => [
      id,
      plan.passMonths?.[id] ?? (full ? pass.months : undefined),
    ]),
  );
  for (const { id, route, override, date, term } of days) {
    const key = term + "/" + id;
    const months = confirmed.get(id);
    const current: RouteSummary = summaries.get(key) ?? {
      term,
      routeId: id,
      days: 0,
      krw: 0,
      minutes: 0,
      defaultDates: [],
      ...(route.pass && { passMonths: months ?? null }),
    };
    current.days++;
    if (!override) current.defaultDates.push(date);
    const { fare, minutes, journey } = valuesOn(
      route,
      months,
      override,
      date,
      term,
      notices,
      input.schedule,
    );
    recordDay(mobility, date, journey);
    if (minutes !== null && minutes > 1440) throw new Error("왕복 시간은 하루를 넘을 수 없어요.");
    const paid = route.pass && !months && !override ? null : fare;
    observe?.({
      date,
      term,
      id,
      minutes,
      krw: paid,
      toSchool: journey?.toSchool.durationMin,
      fromSchool: journey?.fromSchool.durationMin,
      custom: !!override,
    });
    current.krw = sum([current.krw, paid]);
    current.minutes = sum([current.minutes, minutes]);
    summaries.set(key, current);
  }
  const rows = [...summaries.values()];
  for (const { id, pass } of uses) {
    const months = confirmed.get(id);
    const count = months ? new Set(months).size : undefined;
    const unitKrw = pass.monthlyKrw;
    passes.push({
      item: "pass/" + id,
      months,
      frequency: "month",
      count,
      unitKrw,
      krw:
        count === undefined
          ? null
          : count === 0
            ? 0
            : unitKrw === null
              ? null
              : integer(unitKrw * count),
    });
  }
  const id = legs[0].kind;
  const route = routes.get(id);
  const daily =
    route && (id === "home" || id === "dorm") && legs.every((l) => l.kind === id)
      ? projectionFare(route, confirmed.get(id), calendar, notices, input.schedule)
      : null;
  return {
    rows,
    passes,
    departures: days,
    mobility,
    daily,
    minutes: sum(rows.map((r) => r.minutes)),
  };
}
