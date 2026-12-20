import { firstYm, rules } from "@/config";
import { attendance, weekday } from "@/domain/calendar";
import { compare } from "@/domain/compare";
import { filterDeals, sourceIssue } from "@/domain/deals";
import { coversDate } from "@/domain/lease";
import { expandTimetables, initialDraft, type CourseDraft } from "@/domain/schedule-options";
import {
  activeClasses,
  checkBlocks,
  gapsBetween,
  homeBreak,
  type Block,
  type ExtraBlock,
  type Walk,
} from "@/domain/student-week";
import { matchingOverride } from "@/domain/travel";
import type { Filter, Filtered, RentalChoice, RentalData, TermNo } from "@/domain/types";
import type { SearchFields } from "@/lib/ai";
import {
  freshInput,
  newRoom,
  presetSpan,
  saveRoom,
  selectedInput,
  type Snapshot,
} from "../compare/model";
import type { VisitRecord } from "./visit-math";

export type Preference = Pick<
  SearchFields,
  "doorMinutes" | "doorPriority" | "restMinutes" | "restPriority" | "window"
>;
export type Study = {
  preferences?: Preference;
  extras?: Partial<Record<TermNo, ExtraBlock[]>>;
  // Directions for the normal commute and for optional trips between classes may differ.
  commutes?: Record<string, Walk>;
  walks?: Record<string, Walk>;
  windows?: Record<string, boolean>;
  visits?: Record<string, VisitRecord>;
};
export const noPreference: Preference = {
  doorMinutes: null,
  doorPriority: "unknown",
  restMinutes: null,
  restPriority: "unknown",
  window: "unknown",
};
export function selectedDeals(data: RentalData | null, filter: Filter): Filtered | null {
  return data ? { snapshotId: data.snapshotId, deals: filterDeals(data.deals, filter) } : null;
}
export function incompatible(w: Snapshot, data: RentalData | null, filter: Filter) {
  const after = selectedDeals(data, filter),
    before = selectedDeals(data, w.input.filter);
  return w.input.rent.choices.filter((x) => !sourceIssue(x, before) && sourceIssue(x, after));
}
export function comparisonFor(w: Snapshot, filtered: Filtered | null, scenario: string) {
  const result = compare(selectedInput(w), rules, filtered);
  if (!scenario) return result.base;
  const alternative = result.alternatives.find((x) => x.selectedTerms.join("-") === scenario);
  if (!alternative) throw Error("비교 중인 학기 선택이 달라졌어요. 결과에서 다시 골라 주세요.");
  return alternative.comparison;
}
export function singleRooms(w: Snapshot) {
  const available = selectedInput(w).plans;
  return w.input.rent.choices.flatMap((room) => {
    const plan = available.find(
      (p) =>
        p.terms.every((t) => t.kind === "rent" && t.roomId === room.id) && !p.id.startsWith("mix/"),
    );
    return plan ? [{ room, planId: plan.id }] : [];
  });
}

// Extra activities do not add attendance or wages. Only accepted classes can
// change weekdays. Date-specific exceptions survive timetable expansion.
export function importWeek(w: Snapshot, term: TermNo, blocks: Block[], mode: "append" | "replace") {
  if (!blocks.length || blocks.length > 32) throw Error("일정을 1~32개씩 확인해 주세요.");
  checkBlocks(blocks);
  const next = structuredClone(w),
    s = next.input.schedule;
  const old = next.decisions?.[term] ?? initialDraft(s, term);
  const classes = blocks
    .filter((x) => x.kind === "class")
    .map(({ weekday, startMin, endMin }) => ({ weekday, startMin, endMin }));
  const extra = blocks.filter((x): x is ExtraBlock => x.kind !== "class");
  const activities = [...(mode === "append" ? (next.study?.extras?.[term] ?? []) : []), ...extra];
  if (classes.length) {
    const base: CourseDraft =
      mode === "append"
        ? old
        : { ...old, courses: [], fixed: [], fixedClasses: [], choice: undefined };
    const draft: CourseDraft = {
      ...base,
      fixed: [...new Set([...base.fixed, ...classes.map((x) => x.weekday)])].sort(),
      fixedClasses: [...base.fixedClasses, ...classes],
    };
    const { options, conflicts } = expandTimetables(s, term, draft, rules);
    const current = base.choice
      ? options.find((o) => o.key === base.choice)
      : options.length === 1
        ? options[0]
        : undefined;
    if (!current) throw Error(conflicts[0] ?? "수강신청 화면에서 적용할 분반을 먼저 골라 주세요.");
    if (current.incomplete) throw Error("기존 수업 시각을 먼저 확인해 주세요.");
    draft.choice = current.key;
    next.input.schedule = current.schedule;
    next.decisions = { ...next.decisions, [term]: draft };
  }
  const active = activeClasses(next.input.schedule, term, next.decisions?.[term], rules);
  const existing = active ?? initialDraft(next.input.schedule, term).fixedClasses;
  checkBlocks([
    ...activities,
    ...existing.flatMap((c) =>
      c.startMin === null || c.endMin === null
        ? []
        : [
            {
              kind: "class" as const,
              weekday: c.weekday,
              startMin: c.startMin,
              endMin: c.endMin,
              nextDay: false,
            },
          ],
    ),
  ]);
  next.study = { ...next.study, extras: { ...next.study?.extras, [term]: activities } };
  return next;
}
export function shiftDates(w: Snapshot, room: RentalChoice, term: TermNo) {
  const shifts = w.study?.extras?.[term]?.filter((x) => x.kind === "shift") ?? [];
  return attendance(w.input.schedule, rules).byTerm[term - 1].dates.filter(
    (date) =>
      shifts.some((x) => x.weekday === weekday(date)) &&
      coversDate(room, date) &&
      !matchingOverride(room.overrides, date, term) &&
      !w.input.schedule.add.includes(date),
  );
}
export function shiftQuote(
  w: Snapshot,
  id: string,
  term: TermNo,
  dates: string[],
  dailyKrw: number,
  dailyMin: number,
) {
  const next = structuredClone(w),
    room = next.input.rent.choices.find((x) => x.id === id);
  if (!room || room.pass || room.journey || room.gapTrip)
    throw Error("상세 경로·정기권은 방 수정에서 날짜별로 설정해 주세요.");
  const eligible = shiftDates(w, room, term);
  if (
    !dates.length ||
    new Set(dates).size !== dates.length ||
    dates.some((d) => !eligible.includes(d))
  )
    throw Error("기존 예외와 겹치지 않는 등교일을 골라 주세요.");
  if (
    !Number.isSafeInteger(dailyKrw) ||
    dailyKrw < 0 ||
    !Number.isInteger(dailyMin) ||
    dailyMin < 0 ||
    dailyMin > 1440
  )
    throw Error("그날의 총 왕복비와 왕복 시간을 확인해 주세요.");
  room.overrides = [
    ...(room.overrides ?? []),
    ...dates.map((date) => ({ when: { date }, use: { dailyKrw, dailyMin } })),
  ];
  return next;
}
export function savedMidday(room: RentalChoice, date: string) {
  const entry = room.overrides?.find((o) => "date" in o.when && o.when.date === date);
  if (
    !entry?.midday ||
    entry.use === "home" ||
    entry.use.journey ||
    entry.use.dailyMin === null ||
    entry.use.dailyKrw === null
  )
    return;
  return { ...entry.midday, dailyMin: entry.use.dailyMin, dailyKrw: entry.use.dailyKrw };
}

export function changeMidday(w: Snapshot, id: string, date: string, action: "keep" | "remove") {
  const next = structuredClone(w);
  const room = next.input.rent.choices.find((x) => x.id === id);
  if (!room || !savedMidday(room, date)) throw Error("공강에 추가한 왕복만 바꿀 수 있어요.");
  const overrides = room.overrides!;
  const index = overrides.findIndex((o) => "date" in o.when && o.when.date === date);
  if (action === "keep") overrides[index].midday!.fixed = true;
  else overrides.splice(index, 1);
  return next;
}

export function middayQuote(
  w: Snapshot,
  roomId: string,
  term: TermNo,
  date: string,
  walk: Walk,
  rest: number,
  extraKrw: number,
) {
  const next = structuredClone(w);
  const room = next.input.rent.choices.find((x) => x.id === roomId);
  const s = next.input.schedule;
  if (
    !room ||
    room.journey ||
    room.pass ||
    room.gapTrip ||
    room.dailyKrw === null ||
    room.dailyMin === null ||
    !coversDate(room, date) ||
    !attendance(s, rules).byTerm[term - 1].dates.includes(date) ||
    matchingOverride(room.overrides, date, term) ||
    s.add.includes(date) ||
    s.classWindows?.[term]?.[date]
  )
    throw Error("기본 왕복비와 시간이 확인된 정규 등교일만 추가할 수 있어요.");
  const slots = activeClasses(s, term, next.decisions?.[term], rules);
  const breaks = gapsBetween(slots, next.study?.extras?.[term] ?? [], weekday(date));
  const gap = breaks?.find((g) => {
    const h = homeBreak(g, walk, rest, 10);
    return h?.feasible && h.available > 0;
  });
  if (!gap) throw Error("집에서 쉴 시간이 부족하거나 수업 시각이 미정이에요.");
  if (!Number.isSafeInteger(extraKrw) || extraKrw < 0 || extraKrw > 1_000_000_000)
    throw Error("추가 왕복비를 확인해 주세요.");
  const dailyMin = room.dailyMin + walk.fromSchool! + walk.toSchool!;
  if (dailyMin > 1440) throw Error("하루 왕복 시간 합계는 24시간 이내여야 해요.");
  const dailyKrw = room.dailyKrw + extraKrw;
  room.overrides = [
    ...(room.overrides ?? []),
    {
      when: { date },
      use: { dailyMin, dailyKrw, walking: !!room.walking && extraKrw === 0 },
      midday: {
        extraKrw,
        fromSchool: walk.fromSchool!,
        toSchool: walk.toSchool!,
        rest,
        gapStart: gap.end,
        gapEnd: gap.next,
      },
    },
  ];
  return next;
}

export function checkWindow(w: Snapshot, id: string, openable: boolean | null) {
  if (!w.input.rent.choices.some((r) => r.id === id)) throw Error("확인할 방을 선택해 주세요.");
  const windows = { ...w.study?.windows };
  if (openable === null) delete windows[id];
  else windows[id] = openable;
  return { ...w, study: { ...w.study, windows } };
}

export function fareQuote(w: Snapshot, id: string, dailyKrw: number) {
  const next = structuredClone(w);
  const room = next.input.rent.choices.find((r) => r.id === id);
  if (!room || room.pass || room.journey || room.gapTrip)
    throw Error("상세 경로나 정기권을 사용하는 방은 방 수정에서 확인하세요.");
  if (!Number.isSafeInteger(dailyKrw) || dailyKrw < 0 || dailyKrw > 1_000_000_000)
    throw Error("한 사람의 하루 왕복 교통비를 원 단위로 확인해 주세요.");
  room.dailyKrw = dailyKrw;
  if (dailyKrw > 0 && room.walking) room.walking = false;
  return next;
}

export function basicLease(room: RentalChoice, w: Snapshot) {
  const standard = presetSpan(firstYm + "-01", 12);
  const span = room.spans[0];
  return (
    !!span &&
    room.spans.length === 1 &&
    span.start === standard.start &&
    span.end === standard.end &&
    span.cycle === standard.cycle &&
    room.entry === "new" &&
    !room.sharing &&
    !room.edits?.length &&
    !room.financing &&
    !room.gapTrip &&
    !room.pass &&
    !w.input.common?.some((x) => x.roomId === room.id)
  );
}

export function studyExample(data: RentalData | null) {
  const example = freshInput();
  example.input.schedule.weekdays = [1, 2, 3, 4];
  const classes: Block[] = [
    [1, 550, 900],
    [2, 610, 960],
    [3, 610, 780],
    [3, 850, 960],
    [4, 670, 1020],
  ].map(([weekday, startMin, endMin]) => ({
    kind: "class",
    weekday,
    startMin,
    endMin,
    nextDay: false,
  }));
  const w = importWeek(
    example,
    1,
    [...classes, { kind: "shift", weekday: 4, startMin: 1080, endMin: 1290, nextDay: false }],
    "replace",
  );
  w.input.filter = { ...w.input.filter, maxDepositKrw: 5_000_000, maxRentKrw: 500_000 };
  w.input.rent.movingKrw = 0;
  w.input.rent.visitsKrw = 0;
  w.study = {
    ...w.study,
    preferences: { ...noPreference, restMinutes: 30, restPriority: "preferred" },
    commutes: {
      near: { toSchool: 10, fromSchool: 10 },
      far: { toSchool: 30, fromSchool: 30 },
    },
  };
  for (const isNear of [true, false]) {
    const id = isNear ? "near" : "far",
      price = isNear ? 450000 : 420000,
      code = isNear ? "campus_front" : "goyang";
    const record = data?.deals.find(
      (d) =>
        d.id === "20261219-41281-C-" + (isNear ? "00022" : "00010") &&
        d.areaCode === code &&
        d.depositKrw === 5000000 &&
        d.rentKrw === price,
    );
    const room: RentalChoice = {
      ...newRoom(id),
      name: isNear ? "A · 학교 앞" : "B · 고양동",
      areaCode: code,
      depositKrw: 5000000,
      rentKrw: price,
      walking: isNear,
      dailyMin: isNear ? 20 : 60,
      dailyKrw: isNear ? 0 : 3000,
      monthlyBillsKrw: isNear ? 50000 : null,
      source:
        data && record
          ? { kind: "deal", snapshotId: data.snapshotId, dealId: record.id }
          : { kind: "manual" },
    };
    saveRoom(w, room, true, []);
  }
  return w;
}
