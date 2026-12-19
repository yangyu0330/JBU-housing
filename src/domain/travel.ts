import { integer, nonnegative, sum } from "./amounts";
import { type Attendance, terms, weekday, plusDays } from "./calendar";
import type {
  ComparisonInput,
  LeaseLedger,
  Line,
  Plan,
  RentalChoice,
  ResolvedLeg,
  RouteInput,
  RouteOverride,
  RouteSummary,
  TermNo,
  Trip,
} from "./types";

import { journeyDay, validateJourney } from "./journey";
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

function overrideFor(route: RouteInput, date: string, term: TermNo) {
  if (!route.overrides?.length) return;
  const keys = [date, term + "/" + weekday(date), date.slice(0, 7), term + "/"];
  for (const key of keys) {
    const found = route.overrides.find((o) => whenKey(o.when) === key);
    if (found) return found.use;
  }
}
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
) {
  const trip = override ?? route;
  if (!trip.journey) return { fare: fareAt(route, months, date, override), minutes: trip.dailyMin };
  // A specific override already describes the out-of-pocket journey on that day.
  const pass = !override && !!route.pass && !!months?.includes(date.slice(0, 7));
  const journey = journeyDay(trip.journey, date, term, notices, pass);
  return { fare: journey.fareKrw, minutes: journey.durationMin, journey };
}

// An unselected weekday can still appear in a projection from 1 to D days.
// With different rates on those dates there is no single break-even day.
function projectionFare(
  route: RouteInput,
  months: string[] | undefined,
  calendar: Attendance,
  notices: readonly ShuttleTrip[],
) {
  if (!route.journey && !route.pass && !route.overrides?.length) return route.dailyKrw;
  let first: number | undefined;
  for (const term of terms) {
    for (const date of calendar.byTerm[term - 1].possibleDates) {
      const override = overrideFor(route, date, term);
      if (override === "home") return null;
      const { fare } = valuesOn(route, months, override, date, term, notices);
      if (fare === null || (first !== undefined && first !== fare)) return null;
      first = fare;
    }
  }
  return first ?? null;
}
const unknown: RouteInput = { dailyKrw: null, dailyMin: null };

export function travel(
  input: ComparisonInput,
  plan: Plan,
  legs: ResolvedLeg[],
  calendar: Attendance,
  rooms: RentalChoice[],
  ledgers: Record<string, LeaseLedger | null>,
  notices: readonly ShuttleTrip[] = [],
) {
  const mobility = emptyMobility();
  const routes = new Map<string, RouteInput>([
    ["home", input.home ?? unknown],
    [
      "dorm",
      { dailyKrw: 0, dailyMin: input.dorm?.dailyMin ?? null, overrides: input.dorm?.overrides },
    ],
  ]);
  for (const room of rooms) {
    routes.set(room.id, room);
    if (room.gapTrip && room.gapTrip !== "home") routes.set("gap/" + room.id, room.gapTrip);
  }
  const summaries = new Map<string, RouteSummary>();
  const passes: (Line & { months?: string[] })[] = [];
  const gaps = new Map(rooms.map((r) => [r.id, new Set(ledgers[r.id]?.uncoveredDates)]));
  function startId(leg: ResolvedLeg, date: string) {
    if (leg.kind !== "rent") return leg.kind;
    if (!ledgers[leg.roomId]) return "unknown";
    if (!gaps.get(leg.roomId)?.has(date)) return leg.roomId;
    return rooms.find((r) => r.id === leg.roomId)?.gapTrip === "home"
      ? "home"
      : "gap/" + leg.roomId;
  }
  const validated = new Set<string>();
  for (const term of terms) {
    const leg = legs[term - 1];
    const dates = calendar.byTerm[term - 1].dates;
    if (dates.length && leg.kind === "inactive")
      throw new Error(term + "학기 등교일에 살 곳을 선택해 주세요.");
    for (const date of dates) {
      let id = startId(leg, date);
      let route = routes.get(id) ?? unknown;
      let override = overrideFor(route, date, term);
      if (!validated.has(id)) {
        checkRoute(route, id === "home");
        validated.add(id);
      }
      if (override === "home") {
        id = "home";
        route = routes.get(id)!;
        if (!validated.has(id)) {
          checkRoute(route, true);
          validated.add(id);
        }
        override = overrideFor(route, date, term);
      }
      if (override === "home") throw new Error("본가 경로는 직접 입력해 주세요.");
      const key = term + "/" + id;
      const current = summaries.get(key) ?? { term, routeId: id, days: 0, krw: 0, minutes: 0 };
      current.days++;
      const months = plan.passMonths?.[id] ?? route.pass?.months;
      const { fare, minutes, journey } = valuesOn(route, months, override, date, term, notices);
      recordDay(mobility, date, journey);
      if (minutes !== null && minutes > 1440) throw new Error("왕복 시간은 하루를 넘을 수 없어요.");
      current.krw = sum([current.krw, fare]);
      current.minutes = sum([current.minutes, minutes]);
      summaries.set(key, current);
    }
  }
  const rows = [...summaries.values()];
  for (const [id, route] of routes) {
    if (!route.pass || !rows.some((r) => r.routeId === id)) continue;
    const full =
      legs.every((l) =>
        l.kind === "home" ? id === "home" : l.kind === "rent" && l.roomId === id,
      ) && rows.every((r) => r.routeId === id);
    const months = plan.passMonths?.[id] ?? (full ? route.pass.months : undefined);
    const count = months ? new Set(months).size : undefined;
    const unitKrw = route.pass.monthlyKrw;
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
      ? projectionFare(route, plan.passMonths?.[id] ?? route.pass?.months, calendar, notices)
      : null;
  return {
    rows,
    passes,
    mobility,
    daily,
    minutes: sum(rows.map((r) => r.minutes)),
  };
}
