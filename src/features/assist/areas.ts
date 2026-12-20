import { rules } from "@/config";
import { attendance, weekday } from "@/domain/calendar";
import { coversDate } from "@/domain/lease";
import { filterDeals, groupMarkers, sourceIssue, summarize } from "@/domain/deals";
import { activeClasses, gapsBetween, homeBreak, type Walk } from "@/domain/student-week";
import type { Filter, RentalChoice, RentalData } from "@/domain/types";
import { roomLabel, type Snapshot } from "../compare/model";
import { selectedDeals, type Preference } from "./state";

export function knownWalk(room: RentalChoice, w: Snapshot): Walk {
  return w.study?.walks?.[room.id] ?? knownCommute(room, w);
}
export function knownCommute(room: RentalChoice, w: Snapshot): Walk {
  const saved = w.study?.commutes?.[room.id];
  if (
    !room.journey &&
    saved?.fromSchool != null &&
    saved.toSchool != null &&
    saved.fromSchool + saved.toSchool === room.dailyMin
  )
    return saved;
  const j = room.journey;
  const direct = j && !j.toSchool.shuttle && !j.fromSchool.shuttle ? j : null;
  return {
    toSchool: direct?.toSchool.direct.durationMin ?? null,
    fromSchool: direct?.fromSchool.direct.durationMin ?? null,
  };
}
function studyBreaks(w: Snapshot) {
  const { schedule } = w.input;
  let calendar: ReturnType<typeof attendance>;
  try {
    calendar = attendance(schedule, rules);
  } catch {
    return [];
  }
  return ([1, 2] as const)
    .flatMap((term) => {
      const lessons = activeClasses(schedule, term, w.decisions?.[term], rules);
      if (!lessons) return [];
      const dates = calendar.byTerm[term - 1].dates.filter(
        (d) => !schedule.add.includes(d) && !schedule.classWindows?.[term]?.[d],
      );
      return [1, 2, 3, 4, 5].flatMap((day) => {
        const active = dates.filter((d) => weekday(d) === day);
        const slots = gapsBetween(lessons, w.study?.extras?.[term] ?? [], day);
        return active.length && slots ? slots.map((g) => ({ ...g, term, day, active })) : [];
      });
    })
    .sort((a, b) => b.minutes - a.minutes);
}
export function recommendAreas(w: Snapshot, data: RentalData, filter: Filter, pref: Preference) {
  const filtered = selectedDeals(data, filter)!;
  const base = summarize(data.areas, filterDeals(data.deals, { ...filter, maxRentKrw: null }));
  const groups = summarize(data.areas, filtered.deals).filter((g) => g.count);
  const markers = groupMarkers(data.areas, groups);
  const mapped = markers.reduce((n, g) => n + g.count, 0);
  const gaps = studyBreaks(w);
  const widest = gaps[0];
  const commuteLimit =
    widest && pref.restMinutes !== null
      ? {
          term: widest.term,
          day: widest.day,
          minutes: widest.minutes,
          roundTrip: widest.minutes - pref.restMinutes - 10,
        }
      : null;
  const rows = groups.map((g) => {
    const area = data.areas.find((a) => a.areaCode === g.areaCode)!;
    const initial = base.find((x) => x.areaCode === g.areaCode)!;
    const rooms = w.input.rent.choices
      .filter(
        (r) =>
          r.areaCode === g.areaCode &&
          !sourceIssue(r, filtered) &&
          (filter.maxDepositKrw === null || r.depositKrw <= filter.maxDepositKrw) &&
          (filter.maxRentKrw === null || r.rentKrw <= filter.maxRentKrw),
      )
      .map((r) => {
        const directions = knownWalk(r, w);
        const { toSchool } = knownCommute(r, w);
        const usable = gaps
          .filter((g) => g.active.some((date) => coversDate(r, date)))
          .map((x) => homeBreak(x, directions, pref.restMinutes ?? 0, 10))
          .filter((x) => x !== null);
        const best = usable.length ? Math.max(...usable.map((x) => x.available)) : null;
        const rest =
          pref.restMinutes === null || best === null ? null : usable.some((x) => x.feasible);
        const commute =
          pref.doorMinutes === null || toSchool === null ? null : toSchool <= pref.doorMinutes;
        const window = w.study?.windows?.[r.id];
        const conflict =
          (pref.window === "required" && window === false) ||
          (rest === false && pref.restPriority === "required") ||
          (commute === false && pref.doorPriority === "required");
        const confirmed =
          (rest === true || commute === true) &&
          !conflict &&
          (pref.window !== "required" || window === true) &&
          (pref.restPriority !== "required" || rest === true) &&
          (pref.doorPriority !== "required" || commute === true);
        return {
          name: roomLabel(r, data.areas, w.input.rent.choices),
          best,
          window,
          commute,
          toSchool,
          rest,
          confirmed,
          conflict,
        };
      });
    return {
      area,
      group: g,
      base: initial.count,
      median: initial.rentQuartilesKrw?.[1] ?? null,
      rooms,
      match: rooms.find((x) => x.confirmed),
      conflict: rooms.length > 0 && rooms.every((x) => x.conflict),
    };
  });
  const picks: { reason: string; row: (typeof rows)[number] }[] = [];
  const choose = (reason: string, sorted: typeof rows) => {
    const row = sorted.find((x) => !picks.some((p) => p.row === x));
    if (row) picks.push({ reason, row });
  };
  choose(
    "저장한 방의 동선",
    rows.filter((x) => x.match),
  );
  const sizable = rows.filter((x) => x.group.count >= 10 && !x.conflict);
  if (filter.maxRentKrw !== null)
    choose(
      "월세 조건에 맞은 비율",
      sizable
        .slice()
        .sort(
          (a, b) =>
            b.group.count * a.base - a.group.count * b.base ||
            b.base - a.base ||
            a.area.areaCode.localeCompare(b.area.areaCode, "en"),
        ),
    );
  choose("비교할 계약 수", sizable);
  return { rows, picks, commuteLimit, mapped, markers, count: filtered.deals.length, filtered };
}
