import { sourceIssue } from "@/domain/deals";
import type { Filtered, RentalChoice } from "@/domain/types";
import type { AnswerFields, Focus } from "@/lib/ai";
import type { Snapshot } from "../compare/model";
import { basicLease, comparisonFor, singleRooms, studyExample } from "./state";
import type { RentalData } from "@/domain/types";

export type VisitCosts = {
  base: number | null; // management fee excluding any separately payable Internet charge
  internet: number | null;
  desk: number | null;
  internetOption: number | null;
  deskOption: number | null;
};
export type VisitRecord = {
  stamp: string;
  costs: VisitCosts;
  trackInternet: boolean;
  trackDesk: boolean;
};
const deskLine = "책상 구매 · 현장 확인";
function stamp(room: RentalChoice) {
  return JSON.stringify([
    room.id,
    room.source,
    room.areaCode,
    room.depositKrw,
    room.rentKrw,
    room.post?.id,
    room.post?.price,
    room.spans,
    room.monthlyBillsKrw,
    room.extras,
  ]);
}
export function knownCosts(w: Snapshot, room: RentalChoice) {
  const old = w.study?.visits?.[room.id];
  if (old?.stamp !== stamp(room)) return;
  return room.monthlyBillsKrw === undefined
    ? { ...old.costs, base: w.input.rent.monthlyBillsKrw }
    : old.costs;
}
export function visitDefaults(w: Snapshot, room: RentalChoice): VisitCosts {
  return (
    knownCosts(w, room) ?? {
      base:
        room.monthlyBillsKrw === undefined ? w.input.rent.monthlyBillsKrw : room.monthlyBillsKrw,
      internet: null,
      desk: null,
      internetOption: null,
      deskOption: null,
    }
  );
}
export function editableVisit(w: Snapshot, room: RentalChoice) {
  if (!basicLease(room, w)) return false;
  const managed = !!knownCosts(w, room);
  // A changed lease invalidates the evidence. Do not read the old all-in
  // amount as a new base and charge its separate Internet fee twice.
  const old = w.study?.visits?.[room.id]?.costs;
  if (
    !managed &&
    old?.internet &&
    old.base !== null &&
    room.monthlyBillsKrw === old.base + old.internet
  )
    return false;
  return !room.extras?.some(
    (x) => /책상|인터넷|와이파이|관리비/.test(x.label) && !(managed && x.label === deskLine),
  );
}
function money(n: number | null) {
  if (n !== null && (!Number.isSafeInteger(n) || n < 0 || n > 1_000_000_000))
    throw Error("금액을 원 단위로 확인해 주세요.");
}
export function updateCosts(w: Snapshot, id: string, c: VisitCosts, requireAnswers = false) {
  const next = structuredClone(w),
    room = next.input.rent.choices.find((x) => x.id === id);
  if (!room || !editableVisit(w, room))
    throw Error("기존 비용과 겹칠 수 있어요. 방 수정에서 입력해 주세요.");
  for (const n of Object.values(c)) money(n);
  // Never add an unrelated missing charge when a visitor checks just one field.
  // An explicit pending cost, as in the two-room example, must stay unknown.
  const prior = knownCosts(w, room) ? w.study?.visits?.[id] : undefined;
  const trackInternet =
    requireAnswers || !!prior?.trackInternet || c.internet !== null || c.internetOption !== null;
  const trackDesk =
    requireAnswers || !!prior?.trackDesk || c.desk !== null || c.deskOption !== null;
  if (trackInternet)
    room.monthlyBillsKrw = c.base === null || c.internet === null ? null : c.base + c.internet;
  else if (room.monthlyBillsKrw !== undefined || w.input.rent.monthlyBillsKrw !== c.base)
    room.monthlyBillsKrw = c.base;
  if (trackDesk) {
    const other = room.extras?.filter((x) => x.label !== deskLine) ?? [];
    if (c.desk !== 0)
      other.push({ label: deskLine, kind: "expense", frequency: "once", unitKrw: c.desk });
    room.extras = other;
  }
  next.study = {
    ...next.study,
    visits: {
      ...next.study?.visits,
      [id]: { stamp: stamp(room), costs: { ...c }, trackInternet, trackDesk },
    },
  };
  return next;
}
export function studentDemo(data: RentalData | null) {
  return updateCosts(
    studyExample(data),
    "far",
    {
      base: 40000,
      internet: null,
      desk: null,
      internetOption: 20000,
      deskOption: 60000,
    },
    true,
  );
}
export function costPatch(focus: Focus, answer: AnswerFields): Partial<VisitCosts> | null {
  if (answer.field !== focus || answer.issue !== "none" || !answer.excerpt) return null;
  if (focus === "desk" && answer.claim === "provided" && answer.amountKrw === null)
    return { desk: 0 };
  if (focus === "internet" && answer.claim === "included" && answer.amountKrw === null)
    return { internet: 0 };
  if (answer.claim !== "priced" || answer.amountKrw === null || answer.amountKrw < 0) return null;
  if (focus === "desk" && answer.frequency === "once" && answer.scope === "person")
    return { desk: answer.amountKrw };
  if (answer.frequency === "month" && answer.scope === "room") {
    if (focus === "bills") return { base: answer.amountKrw };
    if (focus === "internet") return { internet: answer.amountKrw };
  }
  return null;
}

type Variable = "internet" | "desk";
export type Corner = { internet: number; desk: number; target: number; reference: number };
const axes = ["internet", "desk"] as const;
export function questionPlan(rows: Corner[], unresolved: Variable[]) {
  if (!rows.length || rows.length > 4) return null;
  if (
    !rows.every(
      (r) =>
        [r.internet, r.desk, r.target, r.reference].every(
          (n) => Number.isSafeInteger(n) && n >= 0,
        ) && r.reference === rows[0].reference,
    )
  )
    return null;
  const expected = axes.map((k) => (unresolved.includes(k) ? 2 : 1));
  if (
    axes.some((k, i) => new Set(rows.map((r) => r[k])).size !== expected[i]) ||
    rows.length !== expected[0] * expected[1] ||
    new Set(rows.map((r) => r.internet + "/" + r.desk)).size !== rows.length
  )
    return null;
  function loss(cases: Corner[]) {
    const values = cases.map((x) => x.target - x.reference);
    const min = Math.min(...values),
      max = Math.max(...values);
    const ifReference = Math.max(0, -min),
      ifTarget = Math.max(0, max);
    return { min, max, ifReference, ifTarget, risk: Math.min(ifReference, ifTarget) };
  }
  const before = loss(rows);
  const choices = unresolved
    .map((key) => {
      const values = [...new Set(rows.map((r) => r[key]))];
      const after = Math.max(...values.map((v) => loss(rows.filter((r) => r[key] === v)).risk));
      return { key, after, reduction: before.risk - after };
    })
    .sort((a, b) => a.after - b.after || axes.indexOf(a.key) - axes.indexOf(b.key));
  const outcome =
    before.min > 0
      ? "reference"
      : before.max < 0
        ? "target"
        : before.min === 0 && before.max === 0
          ? "tie"
          : before.min === 0
            ? "referenceOrTie"
            : before.max === 0
              ? "targetOrTie"
              : "depends";
  const reference = rows[0].reference;
  return {
    ...before,
    rows,
    choices,
    reference,
    low: reference + before.min,
    high: reference + before.max,
    question: before.risk > 0 ? choices[0]?.key : null,
    outcome,
  };
}

export function askFirst(
  w: Snapshot,
  filtered: Filtered | null,
  scenario: string,
  targetId: string,
  otherPlan: string,
  c: VisitCosts,
) {
  const target = singleRooms(w).find((t) => t.room.id === targetId);
  if (!target || target.planId === otherPlan || !singleRooms(w).some((t) => t.planId === otherPlan))
    throw Error("서로 다른 두 자취 계획을 선택해 주세요.");
  if (sourceIssue(target.room, filtered)) throw Error("조건에서 제외된 방은 비교할 수 없어요.");
  if (c.base === null) throw Error("먼저 인터넷 별도분을 뺀 월 관리비를 확인해 주세요.");
  const unresolved = axes.filter((k) => c[k] === null);
  function options(k: Variable) {
    if (c[k] !== null) return [c[k]];
    const value = k === "internet" ? c.internetOption : c.deskOption;
    if (!value)
      throw Error(
        (k === "internet" ? "인터넷 월 추가액" : "책상 구매액") + "의 비교 가정을 입력해 주세요.",
      );
    return [0, value];
  }
  const rows: Corner[] = [];
  for (const internet of options("internet"))
    for (const desk of options("desk")) {
      const next = updateCosts(w, targetId, { ...c, internet, desk });
      const compare = comparisonFor(next, filtered, scenario);
      const a = compare.rows.find((r) => r.id === otherPlan);
      const b = compare.rows.find((r) => r.id === target.planId);
      if (!a || !b) throw Error("비교에서 제외된 방이나 중복된 계획이 있어요.");
      if (a.annualKrw === null) throw Error("기준 방의 미정 비용을 먼저 확인해 주세요.");
      if (b.annualKrw === null) throw Error("이 방의 왕복비 등 남은 비용을 먼저 입력해 주세요.");
      rows.push({ internet, desk, target: b.annualKrw, reference: a.annualKrw });
    }
  const plan = questionPlan(rows, unresolved);
  if (!plan) throw Error("모든 가정의 비용을 확인할 수 없어요.");
  return plan;
}
