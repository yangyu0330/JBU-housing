import { attendance } from "./calendar";
import type { ClassWindow, Rules, Schedule, TermNo } from "./types";

export type Lesson = {
  weekday: number;
  startMin: number | null;
  endMin: number | null;
  room?: string;
  walkMin?: number | null;
};
export type Course = {
  id: string;
  label: string;
  optional: boolean;
  sections: { id: string; label: string; blocks: Lesson[] }[];
};
export type CourseDraft = {
  fixed: number[];
  courses: Course[];
  fixedClasses: Lesson[];
  visits: number | null;
  fixedCost: number | null;
  choice?: string;
  scholarship?: boolean;
};
export type Timetable = {
  key: string;
  label: string;
  choices: string[];
  schedule: Schedule;
  days: number;
  incomplete: boolean;
};
export function initialDraft(schedule: Schedule, term: TermNo): CourseDraft {
  const fixed = [
    ...(term === 2 ? (schedule.secondWeekdays ?? schedule.weekdays) : schedule.weekdays),
  ];
  const fixedClasses = fixed.flatMap((weekday) => {
    const v = schedule.classWindows?.[term]?.[weekday];
    return v
      ? [
          {
            weekday,
            startMin: v.firstClassMin,
            endMin: v.lastClassMin,
            room: v.room,
            walkMin: v.walkToClassMin,
          },
        ]
      : [];
  });
  return { fixed, fixedClasses, courses: [], visits: null, fixedCost: null };
}
const limit = 32;
export function expandTimetables(base: Schedule, term: TermNo, draft: CourseDraft, rules: Rules) {
  const choices = draft.courses.map((c) => [
    ...(c.optional ? [{ id: "off", label: c.label + " 미수강", blocks: [] as Lesson[] }] : []),
    ...c.sections.map((s) => ({
      ...s,
      label: c.label + (c.sections.length > 1 ? " " + s.label : " 수강"),
    })),
  ]);
  const total = choices.reduce((n, x) => n * x.length, 1);
  if (!total) throw new Error("수강할 분반을 추가해 주세요.");
  if (total > limit)
    throw new Error(
      "가능한 조합이 " + total + "개예요. 32개 이하가 되도록 확정 수업을 먼저 정해 주세요.",
    );
  const options: Timetable[] = [];
  const conflicts = new Set<string>();
  function visit(i: number, path: (typeof choices)[number]) {
    if (i < choices.length) {
      for (const option of choices[i]) visit(i + 1, [...path, option]);
      return;
    }
    const blocks = [
      ...draft.fixedClasses.map((b) => ({ ...b, name: "확정 수업" })),
      ...path.flatMap((v) => v.blocks.map((b) => ({ ...b, name: v.label }))),
    ];
    const days = [...new Set([...draft.fixed, ...blocks.map((b) => b.weekday)])].sort();
    const previous = base.classWindows?.[term] ?? {};
    const windows: Record<string, ClassWindow> = Object.fromEntries(
      Object.entries(previous).filter(([k]) => k.includes("-")),
    );
    let incomplete = false;
    for (const day of days) {
      const list = blocks.filter((b) => b.weekday === day);
      if (!list.length) continue;
      for (const [j, b] of list.entries()) {
        const { startMin: start, endMin: end } = b;
        if (start === null || end === null) {
          incomplete = true;
          continue;
        }
        if (start >= end) {
          conflicts.add(b.name + "의 종료 시각이 시작보다 늦어야 해요.");
          return;
        }
        const clash = list
          .slice(0, j)
          .find(
            (x) => x.startMin !== null && x.endMin !== null && start < x.endMin && end > x.startMin,
          );
        if (clash) {
          conflicts.add(clash.name + " · " + b.name + " 시간이 겹쳐요.");
          return;
        }
      }
      const first = list.reduce((a, b) => ((a.startMin ?? -1) <= (b.startMin ?? -1) ? a : b));
      const last = list.some((x) => x.endMin === null)
        ? null
        : Math.max(...list.map((b) => b.endMin!));
      windows[day] = {
        firstClassMin: first.startMin,
        lastClassMin: last,
        room: first.room,
        walkToClassMin: first.room?.trim() ? (first.walkMin ?? null) : first.walkMin,
        includeBase:
          draft.fixed.includes(day) && !draft.fixedClasses.some((b) => b.weekday === day),
      };
    }
    const schedule: Schedule = {
      ...base,
      weekdays: term === 1 ? days : base.weekdays,
      secondWeekdays: term === 2 ? days : [...(base.secondWeekdays ?? base.weekdays)],
      classWindows: { ...base.classWindows, [term]: windows },
    };
    const ids = path.map((v) => v.id);
    const n = attendance(schedule, rules).termDays[term - 1];
    options.push({
      key: JSON.stringify(ids),
      choices: ids,
      label: path.map((v) => v.label).join(" · ") || "현재 시간표",
      days: n,
      schedule,
      incomplete,
    });
  }
  visit(0, []);
  return { total, options, conflicts: [...conflicts] };
}
