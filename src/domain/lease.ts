import { addMonths, monthsFrom, plusDays } from "./calendar";
import { nonnegative, sum } from "./amounts";
import type { Charge, LeaseLedger, LeaseSpan, MonthBill, MonthEdit, RentalChoice } from "./types";

type Period = LeaseSpan & { full: boolean };
export const chargeKeys = ["rent", "bills"] as const;

export function chargePeriods(spans: LeaseSpan[]) {
  const groups = new Map<string, Period[]>();
  let previousEnd = "";
  for (const { start, end, cycle } of [...spans].sort((a, b) => a.start.localeCompare(b.start))) {
    plusDays(start, 0);
    plusDays(end, 0);
    if (end < start) throw new Error("계약 종료일이 시작일보다 빨라요.");
    if (start <= previousEnd) throw new Error("같은 방의 계약 구간이 겹쳐요.");
    previousEnd = end;
    const anchor = cycle === "calendar" ? start.slice(0, 7) + "-01" : start;
    for (let i = 0, due = anchor; due <= end; i++) {
      // Start from the original day every time so Jan 31 -> Feb 29 -> Mar 31.
      const next = addMonths(anchor, i + 1);
      if (next <= due) throw new Error("계약 날짜 범위를 확인해 주세요.");
      const through = plusDays(next, -1);
      const ym = due.slice(0, 7);
      const parts = groups.get(ym) ?? [];
      parts.push({
        cycle,
        start: due < start ? start : due,
        end: through > end ? end : through,
        full: due >= start && through <= end,
      });
      groups.set(ym, parts);
      due = next;
    }
  }
  return groups;
}

// Keep the old choice available in the draft for an explicit "유지" action.
export function refreshEdits(before: RentalChoice, after: RentalChoice) {
  const prev = chargePeriods(before.spans);
  const next = chargePeriods(after.spans);
  const edits: MonthEdit[] = [];
  for (const edit of before.edits ?? []) {
    if (!next.has(edit.ym)) continue;
    if (
      before.id === after.id &&
      JSON.stringify(prev.get(edit.ym)) === JSON.stringify(next.get(edit.ym))
    ) {
      edits.push(structuredClone(edit));
      continue;
    }
    const changed: MonthEdit = { ym: edit.ym, previous: {} };
    for (const key of chargeKeys) {
      if (edit[key] === undefined) continue;
      changed.previous![key] = edit.previous?.[key] ?? edit[key];
      changed[key] = null;
    }
    edits.push(changed);
  }
  return edits;
}

export function setCharge(
  edits: MonthEdit[],
  ym: string,
  key: (typeof chargeKeys)[number],
  value: Charge,
) {
  const updated = structuredClone(edits);
  let edit = updated.find((e) => e.ym === ym);
  if (!edit) {
    edit = { ym };
    updated.push(edit);
  }
  edit[key] = value;
  if (edit.previous) {
    delete edit.previous[key];
    if (!Object.keys(edit.previous).length) delete edit.previous;
  }
  return updated;
}

export function buildLeaseLedger(
  room: RentalChoice,
  windowStartYm: string,
  schoolDates: string[],
  commonBillsKrw: number | null,
): LeaseLedger | null {
  if (!room.spans.length) return null;
  const window = monthsFrom(windowStartYm);
  const lastYm = window.at(-1)!;
  const groups = chargePeriods(room.spans);
  if (!room.spans.some((s) => s.start.slice(0, 7) <= lastYm && s.end.slice(0, 7) >= windowStartYm))
    throw new Error("비교 기간과 겹치도록 계약 날짜를 확인해 주세요.");
  const edits = new Map(room.edits?.map((e) => [e.ym, e]));
  if (edits.size !== (room.edits?.length ?? 0)) throw new Error("같은 청구월이 중복됐어요.");
  const bills = room.monthlyBillsKrw === undefined ? commonBillsKrw : room.monthlyBillsKrw;
  const charges = new Map<string, MonthBill>();
  for (const [ym, parts] of groups) {
    const full = parts.length === 1 && parts[0].full;
    const edit = edits.get(ym);
    function charge(key: "rent" | "bills") {
      return edit?.[key] === undefined ? (full ? "standard" : null) : edit[key];
    }
    const rent = charge("rent"),
      maintenance = charge("bills");
    const reconfirm = chargeKeys.filter((key) => edit?.previous?.[key] !== undefined);
    charges.set(ym, {
      ym,
      coverage: full ? "full" : "partial",
      periods: parts.map(({ start, end }) => ({ start, end })),
      ...(reconfirm.length ? { reconfirm } : {}),
      rentKrw: nonnegative(rent === "standard" ? room.rentKrw : rent),
      billsKrw: nonnegative(maintenance === "standard" ? bills : maintenance),
      usesStandardRent: rent === "standard",
    });
  }
  const months = window.map(
    (ym): MonthBill =>
      charges.get(ym) ?? {
        ym,
        coverage: "outside",
        periods: [],
        rentKrw: 0,
        billsKrw: 0,
        usesStandardRent: false,
      },
  );
  // Totals are also rendered while the lease editor is open. Validate all known
  // amounts even if an earlier, unconfirmed item would mask an overflow.
  sum(months.flatMap((m) => [m.rentKrw ?? 0, m.billsKrw ?? 0]));
  const allCharges = [...charges.values()];
  const future = allCharges.filter((m) => m.ym > lastYm);
  return {
    months,
    allCharges,
    standardRentMonths: months.filter((m) => m.usesStandardRent).length,
    standardRentKrw: room.rentKrw,
    remainingRentKrw: sum(future.map((m) => m.rentKrw)),
    remainingBillsKrw: sum(future.map((m) => m.billsKrw)),
    uncoveredDates: schoolDates.filter((d) => !room.spans.some((s) => s.start <= d && d <= s.end)),
  };
}

export function entryDue(room: RentalChoice, ledger: LeaseLedger | null, moving: number | null) {
  if (room.entry === "existing") return 0;
  if (!ledger) return null;
  const first = ledger.allCharges[0];
  const due = sum([
    nonnegative(room.depositKrw),
    first.rentKrw,
    first.billsKrw,
    moving,
    -Number(nonnegative(room.paidAtEntryKrw ?? 0)),
  ]);
  if (due !== null && due < 0) throw new Error("이미 낸 입주 금액이 입주 자금보다 커요.");
  return due;
}
