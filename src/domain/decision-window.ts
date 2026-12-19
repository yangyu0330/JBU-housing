import { z } from "zod";
import raw from "../config/decision-dates.json";
import { filterDeals } from "./deals";
import type { Deal, Filter, RentalData, Rules } from "./types";

const date = z.iso.date(),
  instant = z.iso.datetime({ offset: true }),
  positive = z.int().nonnegative();
const source = z.object({ title: z.string(), url: z.url({ protocol: /^https$/ }) });
const schema = z.object({
  campus: z.string(),
  checkedOn: date,
  timezone: z.literal("Asia/Seoul"),
  sources: z.object({
    dorm27: source,
    winter26: source,
    spring27: source,
    dorm26: source,
    spring26: source,
    rent: source,
    flight26: source,
    shuttle26: source,
  }),
  current: z.object({
    term: z.string(),
    dorm: z.object({
      applyFrom: date,
      applyBefore: instant,
      resultsFrom: instant,
      paymentBefore: instant,
      paymentFrom: date,
      vacancyReviewFrom: date,
      vacancyReviewConditional: z.literal(true),
      feeKrw: positive,
      conditionalAwardKrw: positive,
      moveIn: z.tuple([date, date]),
    }),
    registration: z.object({ start: date, end: date }),
    calendar: z.object({
      classStart: date,
      classEnd: date,
      correction: z.tuple([date, date]),
      closedWeekdays: z.array(date),
    }),
  }),
  history: z.object({
    term: z.string(),
    results: date,
    deadline: date,
    extra: date,
    start: date,
    months: z.array(z.string().regex(/^\d{4}-\d{2}$/)).nonempty(),
  }),
});
export const notices = schema.parse(raw);
export const history = notices.history;
export const current = notices.current;
export type Milestone = "results" | "deadline" | "extra";
export const milestones: Record<Milestone, string> = {
  results: "최초 발표",
  deadline: "납부 마감",
  extra: "추가 선발",
};
export function matchesAcademic(rules: Rules) {
  const r = rules.terms[0],
    { dorm: d, calendar: c } = current;
  return (
    current.term === rules.year + "-1" &&
    notices.campus === "중부대학교 고양창의캠퍼스" &&
    r.start === c.classStart &&
    r.end === c.classEnd &&
    r.feeKrw === d.feeKrw &&
    r.scholarshipKrw === d.conditionalAwardKrw &&
    r.closed.join() === c.closedWeekdays.join() &&
    d.applyBefore < d.resultsFrom &&
    d.resultsFrom < d.paymentBefore &&
    d.paymentBefore.slice(0, 10) < d.vacancyReviewFrom &&
    d.vacancyReviewFrom < c.classStart
  );
}
const koreanDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: notices.timezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function timeline(now: number) {
  const today = koreanDate.format(now),
    { dorm, calendar } = current;
  const phase =
    today < dorm.applyFrom
      ? "before"
      : now < Date.parse(dorm.applyBefore)
        ? "apply"
        : now < Date.parse(dorm.resultsFrom)
          ? "result"
          : now < Date.parse(dorm.paymentBefore)
            ? "pay"
            : today < dorm.vacancyReviewFrom
              ? "closed"
              : today < calendar.classStart
                ? "vacancy"
                : today <= calendar.correction[1]
                  ? "change"
                  : "after";
  return { today, phase, days: (Date.parse(calendar.classStart) - Date.parse(today)) / 86400000 };
}
export type Buckets = [Deal[], Deal[], Deal[], Deal[]];
export function contractWindow(
  data: RentalData,
  filter: Filter,
  milestone: Milestone,
  months = history.months,
) {
  const m = history[milestone];
  if (
    !(
      history.results < history.deadline &&
      history.deadline < history.extra &&
      history.extra < history.start
    ) ||
    data.from > history.results ||
    data.to < history.start
  )
    throw new Error("해당 연도의 발표 전후가 자료 범위 밖이에요.");
  const eligible = filterDeals(data.deals, filter);
  const all: Buckets = [[], [], [], []];
  const groups = new Map<string, Buckets>();
  let missing = 0;
  for (const d of eligible) {
    if (!d.leaseStartYm) {
      missing++;
      continue;
    }
    if (!months.includes(d.leaseStartYm)) continue;
    const i = d.signedOn < m ? 0 : d.signedOn === m ? 1 : d.signedOn < history.start ? 2 : 3;
    const area: Buckets = groups.get(d.areaCode) ?? [[], [], [], []];
    area[i].push(d);
    all[i].push(d);
    groups.set(d.areaCode, area);
  }
  const areas = data.areas
    .map((a) => ({ ...a, counts: groups.get(a.areaCode) ?? ([[], [], [], []] as Buckets) }))
    .sort((a, b) => b.counts[2].length - a.counts[2].length || a.name.localeCompare(b.name, "ko"));
  return { all, areas, missing, eligible: eligible.length, date: m, from: data.from, to: data.to };
}
