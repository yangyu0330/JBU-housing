import { attendance, plusDays, weekday } from "./calendar";
import { confirmedMonths, selectionKey } from "./plans";
import { expandTimetables, type CourseDraft, type Lesson } from "./schedule-options";
import { travel, type DailyTravel } from "./travel";
import { sum } from "./amounts";
import type { ComparisonInput, CostRow, Rules, Schedule, TermNo } from "./types";

export type Block = {
  kind: "class" | "shift" | "other";
  weekday: number;
  startMin: number;
  endMin: number;
  nextDay: boolean;
};
export type ExtraBlock = Block & { kind: "shift" | "other" };
export type Walk = { toSchool: number | null; fromSchool: number | null };
export const noWalk: Walk = { toSchool: null, fromSchool: null };

export function mondayOf(day: string) {
  return plusDays(day, 1 - weekday(day));
}
export function termWeeks(term: TermNo, rules: Rules) {
  const { start, end } = rules.terms[term - 1];
  const result: string[] = [];
  for (let monday = mondayOf(start); monday <= end; monday = plusDays(monday, 7))
    result.push(monday);
  return result;
}
export function timeOf(n: number) {
  const m = ((n % 1440) + 1440) % 1440;
  return (
    (n < 0 ? "전날 " : n >= 1440 ? "다음 날 " : "") +
    String(Math.floor(m / 60)).padStart(2, "0") +
    ":" +
    String(m % 60).padStart(2, "0")
  );
}
// Keep the actual next-day finish for display and arrival estimates. Only
// interval comparisons should clip the current day's portion at midnight.
function endOnDay(b: Block) {
  return b.nextDay ? 1440 : b.endMin;
}
function onDay(blocks: Block[], day: number, includeCarry = true) {
  return blocks
    .flatMap((b) => {
      if (b.weekday === day) return [b];
      if (includeCarry && b.nextDay && b.endMin > 0 && (b.weekday % 7) + 1 === day)
        return [{ ...b, weekday: day, startMin: 0, nextDay: false }];
      return [];
    })
    .sort((a, b) => a.startMin - b.startMin);
}
export function checkBlocks(blocks: Block[]) {
  if (blocks.length > 64) throw Error("일정을 64개 이하로 나눠 주세요.");
  for (const b of blocks) {
    if (
      !Number.isInteger(b.weekday) ||
      b.weekday < 1 ||
      b.weekday > 7 ||
      !Number.isInteger(b.startMin) ||
      !Number.isInteger(b.endMin) ||
      b.startMin < 0 ||
      b.startMin >= 1440 ||
      b.endMin < 0 ||
      b.endMin > 1440 ||
      (b.nextDay ? b.endMin >= b.startMin : b.endMin <= b.startMin)
    )
      throw Error("일정의 시작·종료와 다음 날 여부를 확인해 주세요.");
    if (b.kind === "class" && (b.weekday > 5 || b.nextDay))
      throw Error("주말·자정 넘는 수업은 등교 예외 날짜와 시각을 직접 설정해 주세요.");
  }
  for (let i = 1; i <= 7; i++) {
    const list = onDay(blocks, i);
    if (list.some((b, j) => j > 0 && endOnDay(list[j - 1]) > b.startMin))
      throw Error("수업이나 근로 시간이 겹쳐요. 해당 요일을 고쳐 주세요.");
  }
}

// Never invent a gap from first and last class bounds. Check that a previously
// selected course combination still matches the current schedule.
export function activeClasses(
  schedule: Schedule,
  term: TermNo,
  draft: CourseDraft | undefined,
  rules: Rules,
): Lesson[] | null {
  if (!draft) return null;
  let options: ReturnType<typeof expandTimetables>["options"];
  try {
    ({ options } = expandTimetables(schedule, term, draft, rules));
  } catch {
    return null;
  }
  const active = draft.choice
    ? options.find((o) => o.key === draft.choice)
    : options.length === 1
      ? options[0]
      : undefined;
  if (!active || active.incomplete) return null;
  const days = (s: Schedule) =>
    [...(term === 1 ? s.weekdays : (s.secondWeekdays ?? s.weekdays))].sort().join();
  if (days(active.schedule) !== days(schedule)) return null;
  const slots = schedule.classWindows?.[term] ?? {};
  const projected = active.schedule.classWindows?.[term] ?? {};
  for (const day of [1, 2, 3, 4, 5]) {
    if (
      slots[day]?.firstClassMin !== projected[day]?.firstClassMin ||
      slots[day]?.lastClassMin !== projected[day]?.lastClassMin
    )
      return null;
  }
  return [
    ...draft.fixedClasses,
    ...draft.courses.flatMap(
      (c, i) => c.sections.find((s) => s.id === active.choices[i])?.blocks ?? [],
    ),
  ];
}

export function gapsBetween(classes: Lesson[] | null, extras: ExtraBlock[], day: number) {
  if (!classes) return null;
  const lessons = classes
    .filter((c) => c.weekday === day)
    .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0));
  if (lessons.some((c) => c.startMin === null || c.endMin === null)) return null;
  const busy = onDay(extras, day);
  if (lessons.some((c) => busy.some((b) => b.startMin < c.endMin! && endOnDay(b) > c.startMin!)))
    return null;
  const gaps: { end: number; next: number; minutes: number }[] = [];
  for (let i = 1; i < lessons.length; i++) {
    const end = lessons[i - 1].endMin!,
      next = lessons[i].startMin!;
    if (end > next) return null;
    if (next > end && !busy.some((b) => b.startMin < next && endOnDay(b) > end))
      gaps.push({ end, next, minutes: next - end });
  }
  return gaps;
}

export function homeBreak(
  gap: { end: number; next: number },
  walk: Walk,
  rest: number,
  buffer: number,
) {
  const { toSchool, fromSchool } = walk;
  if (toSchool === null || fromSchool === null) return null;
  for (const t of [toSchool, fromSchool, rest, buffer])
    if (!Number.isInteger(t) || t < 0 || t > 1440) throw Error("이동시간은 분으로 입력해 주세요.");
  const reach = gap.end + fromSchool;
  const leave = gap.next - buffer - toSchool;
  return {
    reach,
    leave,
    available: Math.max(0, leave - reach),
    feasible: leave - reach >= rest,
    deficit: Math.max(0, rest + reach - leave),
  };
}

export function weekPlan(
  input: ComparisonInput,
  row: CostRow | undefined,
  selected: TermNo[],
  rules: Rules,
  term: TermNo,
  monday: string,
  classes: Lesson[] | null,
  extras: ExtraBlock[],
) {
  if (!termWeeks(term, rules).includes(monday)) throw Error("학기 안의 주를 선택해 주세요.");
  const cal = attendance(input.schedule, rules);
  const dates = cal.byTerm[term - 1].dates;
  const daily = new Map<string, DailyTravel>();
  const plan = input.plans.find((p) => p.id === row?.id);
  if (row && plan) {
    const passMonths = confirmedMonths(plan, selectionKey(plan, selected));
    travel(input, { ...plan, passMonths }, row.terms, cal, rules.shuttles, (d) => {
      if (d.term === term) daily.set(d.date, d);
    });
  }
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = plusDays(monday, index),
      d = index + 1;
    const school = dates.includes(date);
    const special =
      input.schedule.add.includes(date) || !!input.schedule.classWindows?.[term]?.[date];
    const range = rules.terms[term - 1];
    const other =
      date < range.start || date > range.end ? [] : onDay(extras, d, date !== range.start);
    const times = input.schedule.classWindows?.[term] ?? {};
    const slot = school ? (times[date] ?? times[d]) : undefined;
    const known = school && !special ? classes?.filter((x) => x.weekday === d) : undefined;
    const conflict = other.some((b) =>
      (known ?? []).some(
        (x) =>
          x.startMin !== null &&
          x.endMin !== null &&
          x.startMin < endOnDay(b) &&
          x.endMin > b.startMin,
      ),
    );
    const gaps = school && !special && !conflict ? gapsBetween(classes, extras, d) : null;
    const end = slot?.lastClassMin;
    const start = slot?.firstClassMin;
    // Morning campus work can require leaving earlier. A continuation from
    // yesterday is not a second journey beginning at midnight.
    const since =
      start == null
        ? undefined
        : Math.min(
            start,
            ...extras
              .filter((b) => b.weekday === d && !b.nextDay && b.endMin <= start)
              .map((b) => b.startMin),
          );
    const out = other.filter((b) => b.startMin >= (end ?? 1441));
    const until = out.reduce(
      (max, b) => Math.max(max, b.nextDay ? 1440 + b.endMin : b.endMin),
      end ?? 0,
    );
    return {
      date,
      d,
      school,
      special,
      other,
      known,
      conflict,
      gaps,
      trip: daily.get(date),
      start,
      since,
      end,
      until,
      holiday: range.closed.includes(date),
      removed: input.schedule.remove.includes(date),
    };
  });
  const attended = days.filter((d) => d.school);
  return {
    days,
    count: attended.length,
    minutes: row ? sum(attended.map((d) => d.trip?.minutes ?? null)) : null,
    cost: row ? sum(attended.map((d) => d.trip?.krw ?? null)) : null,
  };
}
