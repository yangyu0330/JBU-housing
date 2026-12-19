import type { Rules, Schedule } from "./types";

export const terms = [1, 2] as const;
export const weekdays = [1, 2, 3, 4, 5];
const dayMs = 86400000;

// Treat a calendar day as an integer. Never convert it through the local time zone.
function ordinal(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("날짜를 확인해 주세요.");
  const t = Date.parse(day + "T00:00:00Z");
  if (!Number.isFinite(t) || iso(t / dayMs) !== day) throw new Error("존재하지 않는 날짜예요.");
  return t / dayMs;
}
function iso(day: number) {
  return new Date(day * dayMs).toISOString().slice(0, 10);
}
export const plusDays = (day: string, n: number) => iso(ordinal(day) + n);
export const weekday = (day: string) => ((((ordinal(day) + 3) % 7) + 7) % 7) + 1;
export function addMonths(day: string, count: number) {
  ordinal(day);
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7)) - 1 + count;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(last, Number(day.slice(-2)))))
    .toISOString()
    .slice(0, 10);
}
export function monthsFrom(first: string, count = 12) {
  return Array.from({ length: count }, (_, i) => addMonths(first + "-01", i).slice(0, 7));
}
export function dateRange(start: string, end: string) {
  const a = ordinal(start),
    b = ordinal(end);
  if (b < a) throw new Error("시작일과 종료일을 확인해 주세요.");
  return Array.from({ length: b - a + 1 }, (_, i) => iso(a + i));
}
export function inTerm(date: string, rules: Rules) {
  ordinal(date);
  return rules.terms.some((t) => t.start <= date && date <= t.end);
}
export function attendance(schedule: Schedule, rules: Rules) {
  const add = new Set(schedule.add.filter((d) => inTerm(d, rules)));
  const remove = new Set(schedule.remove.filter((d) => inTerm(d, rules)));
  if ([...add].some((d) => remove.has(d))) throw new Error("같은 날을 추가하고 제외할 수 없어요.");
  const byTerm = rules.terms.map((term, i) => {
    const selected = i === 1 ? (schedule.secondWeekdays ?? schedule.weekdays) : schedule.weekdays;
    if (selected.some((w) => !weekdays.includes(w))) throw new Error("요일을 확인해 주세요.");
    const closed = new Set(term.closed);
    const all = dateRange(term.start, term.end).filter(
      (d) => !remove.has(d) && (add.has(d) || (weekday(d) <= 5 && !closed.has(d))),
    );
    return {
      dates: all.filter((d) => add.has(d) || selected.includes(weekday(d))),
      max: all.length,
      possibleDates: all,
    };
  });
  const termDays: [number, number] = [byTerm[0].dates.length, byTerm[1].dates.length];
  return {
    byTerm,
    termDays,
    days: termDays[0] + termDays[1],
    maxDays: byTerm[0].max + byTerm[1].max,
  };
}
export type Attendance = ReturnType<typeof attendance>;
