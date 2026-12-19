import { nonnegative, sum } from "./amounts";
import { type Attendance, attendance, terms } from "./calendar";
import { sourceIssue } from "./deals";
import { buildLeaseLedger } from "./lease";
import { cashNeeded, interestSchedule } from "./funding";
import { costBook, type CostBook } from "./cost-book";
import { confirmedMonths, dormCharges, resolvePlan, scenarios, selectionKey } from "./plans";
import { buildDormGraph, rentCap, winners } from "./ranking";
import { travel } from "./travel";
import type {
  Comparison,
  ComparisonInput,
  CostRow,
  Entry,
  Filtered,
  Omission,
  Plan,
  RentalChoice,
  Result,
  Rules,
  TermNo,
} from "./types";

type Legs = CostRow["terms"];
type Ledgers = Comparison["ledgers"][string];
const only = (legs: Legs, kind: "home" | "dorm") => legs.every((l) => l.kind === kind);

function planLedgers(
  rooms: RentalChoice[],
  legs: Legs,
  input: ComparisonInput,
  calendar: Attendance,
  rules: Rules,
  book: CostBook,
) {
  const ledgers: Ledgers = {};
  const linked = new Set<string>();
  for (const room of rooms) {
    const dates = legs.flatMap((l, i) =>
      l.kind === "rent" && l.roomId === room.id ? calendar.byTerm[i].dates : [],
    );
    const ledger = buildLeaseLedger(room, rules.year + "-03", dates, input.rent.monthlyBillsKrw);
    ledgers[room.id] = ledger;
    const shared = input.common?.filter((b) => b.roomId === room.id) ?? [];
    if (!ledger) {
      if (shared.length) throw new Error("공통 부담과 연결한 계약기간을 확인해 주세요.");
      book.split(
        { item: "leaseUnknown", roomId: room.id },
        terms
          .filter((t) => {
            const leg = legs[t - 1];
            return leg.kind === "rent" && leg.roomId === room.id;
          })
          .map((term) => ({ term, krw: null })),
      );
      continue;
    }
    for (const bill of shared) {
      const month = ledger.months.find((m) => m.ym === bill.ym && m.coverage !== "outside");
      const id = room.id + "/" + bill.ym;
      if (
        !month ||
        linked.has(id) ||
        bill.krw === null ||
        bill.krw !== sum([month.rentKrw, month.billsKrw])
      )
        throw new Error("공통 부담으로 연결한 월과 청구 전액을 다시 확인해 주세요.");
      linked.add(id);
      if (month.usesStandardRent) ledger.standardRentMonths--;
    }
    const charged = ledger.months.filter((m) => !linked.has(room.id + "/" + m.ym));
    for (const item of ["rent", "bills"] as const) {
      book.split(
        { item, roomId: room.id },
        charged.map((m) => ({
          term: book.termOf(m.ym),
          krw: item === "rent" ? m.rentKrw : m.billsKrw,
        })),
      );
    }
    if (room.preWindowKrw !== 0)
      book.post({ item: "preWindow", roomId: room.id, krw: nonnegative(room.preWindowKrw) });
  }
  return ledgers;
}

function cost(
  input: ComparisonInput,
  plan: Plan,
  legs: Legs,
  rooms: RentalChoice[],
  calendar: Attendance,
  rules: Rules,
) {
  const book = costBook(rules);
  const { lines } = book;
  const entries: Entry[] = [];
  const skipped: string[] = [];
  const optional = (item: string, value?: number | null | "skip", roomId?: string) => {
    if (value === "skip" || value === undefined) {
      skipped.push(item);
      return 0;
    }
    book.post({ item, krw: nonnegative(value), ...(roomId ? { roomId } : {}) });
    return value;
  };
  const dormTerms = terms.filter((t) => legs[t - 1].kind === "dorm");
  for (const term of dormTerms) {
    const rule = rules.terms[term - 1];
    const { fee, award, due } = dormCharges(input.dorm!.terms[term - 1], rule);
    book.post({ item: "dorm/" + term, krw: fee }, term);
    if (award) book.post({ item: "award/" + term, krw: -award }, term);
    entries.push({ placeId: "dorm", start: rule.start, dueKrw: due, depositKrw: 0 });
  }
  const unknown = legs.some((l) => l.kind === "unknown");
  if (unknown)
    book.split(
      { item: "unknown" },
      terms.filter((t) => legs[t - 1].kind === "unknown").map((term) => ({ term, krw: null })),
    );
  const ledgers = planLedgers(rooms, legs, input, calendar, rules, book);
  const trips = travel(input, plan, legs, calendar, rules.shuttles);
  book.split({ item: "travel" }, trips.rows);
  for (const { months, ...line } of trips.passes) book.monthly(line, months);
  if (only(legs, "home")) optional("fixed", input.home?.fixedKrw);
  if (dormTerms.length) optional("dormVisits", input.dorm?.visitsKrw);
  if (rooms.length) {
    if (rooms.every((r) => r.visitsKrw === undefined)) optional("visits", input.rent.visitsKrw);
    else
      for (const room of rooms) {
        // Per-room costs in a move must be confirmed for every room before ranking.
        optional("visits", room.visitsKrw ?? null, room.id);
      }
  }
  let currentDeposit = 0;
  for (const room of rooms) {
    const isNew = room.entry === "new";
    const moving = isNew
      ? optional(
          "moving",
          room.movingKrw === undefined ? input.rent.movingKrw : room.movingKrw,
          room.id,
        )
      : 0;
    const start = ledgers[room.id]?.allCharges[0].periods[0].start ?? "";
    const { depositKrw, dueKrw, funding } = cashNeeded(room, ledgers[room.id], moving);
    if (!isNew) currentDeposit += depositKrw;
    if (funding && room.financing?.loan) {
      const payments = interestSchedule(funding, room.financing.loan.rateBps);
      const line = { item: "interest", roomId: room.id };
      if (payments) {
        book.split(
          line,
          payments.map(({ ym, krw }) => ({ term: book.termOf(ym), krw })),
        );
      } else book.post({ ...line, krw: funding.interestKrw });
    }
    entries.push({ placeId: room.id, start, dueKrw, depositKrw, ...(funding ? { funding } : {}) });
  }
  const active = (id: string) => trips.rows.filter((r) => r.routeId === id);
  function addExtras(extras: Plan["extras"], id: string, usedTerms: TermNo[]) {
    const days = terms.map((t) => active(id).find((r) => r.term === t)?.days ?? 0);
    const roomId = rooms.some((r) => r.id === id) ? id : undefined;
    for (const item of extras ?? []) book.extra(item, days, usedTerms, roomId);
  }
  const homeTerms = terms.filter(
    (n) => legs[n - 1].kind === "home" || active("home").some((r) => r.term === n),
  );
  if (homeTerms.length) addExtras(input.home?.extras, "home", homeTerms);
  if (dormTerms.length) addExtras(input.dorm?.extras, "dorm", dormTerms);
  for (const room of rooms)
    addExtras(
      room.extras,
      room.id,
      terms.filter((t) => {
        const l = legs[t - 1];
        return l.kind === "rent" && l.roomId === room.id;
      }),
    );
  const usedTerms = terms.filter((t) => !["inactive", "unknown"].includes(legs[t - 1].kind));
  for (const item of plan.extras ?? []) book.extra(item, calendar.termDays, usedTerms);
  entries.sort((a, b) => a.start.localeCompare(b.start));
  const first = entries.find(
    (e) => e.placeId === "dorm" || rooms.some((r) => r.id === e.placeId && r.entry === "new"),
  );
  const all = Object.values(ledgers);
  const row: CostRow = {
    id: plan.id,
    terms: legs,
    entries,
    lines,
    timing: book.timing(),
    skipped,
    routes: trips.rows,
    mobility: trips.mobility,
    annualKrw: sum(lines.map((l) => l.krw)),
    annualMin: unknown ? null : trips.minutes,
    upfrontKrw: first ? first.dueKrw : 0,
    refundableKrw: first?.depositKrw ?? currentDeposit,
    remainingRentKrw: sum(all.map((l) => l?.remainingRentKrw ?? null)),
    remainingBillsKrw: sum(all.map((l) => l?.remainingBillsKrw ?? null)),
  };
  const variable = [
    ...(plan.extras ?? []),
    ...(only(legs, "home") ? (input.home?.extras ?? []) : (input.dorm?.extras ?? [])),
  ].some((item) => item.frequency === "schoolDay");
  return { row, ledgers, daily: variable ? null : trips.daily };
}

function scenario(
  input: ComparisonInput,
  rules: Rules,
  filtered: Filtered | null,
  calendar: Attendance,
  selected: TermNo[],
): Comparison {
  const omitted: Omission[] = [];
  const rows: CostRow[] = [];
  const ledgers: Comparison["ledgers"] = {};
  const seen = new Map<string, string>();
  const daily = new Map<string, number | null>();
  for (const plan of input.plans) {
    const legs = resolvePlan(input, plan, selected);
    if (
      legs.every((l) => l.kind === "unknown" || l.kind === "inactive") &&
      plan.terms.some((l) => l.kind === "dorm")
    ) {
      const pending = plan.terms.some(
        (l, i) => l.kind === "dorm" && input.dorm?.terms[i].status === "pending",
      );
      omitted.push({ id: plan.id, reason: pending ? "pending" : "dormExcluded" });
      continue;
    }
    const ids = new Set(legs.flatMap((l) => (l.kind === "rent" ? [l.roomId] : [])));
    const rooms = input.rent.choices.filter((r) => ids.has(r.id));
    if (ids.size !== rooms.length) throw new Error("계획에 사용할 방을 선택해 주세요.");
    const issue = rooms
      .map((r) => ({ roomId: r.id, reason: sourceIssue(r, filtered) }))
      .find((r) => r.reason);
    if (issue?.reason) {
      omitted.push({ id: plan.id, reason: issue.reason, roomId: issue.roomId });
      continue;
    }
    const passMonths = confirmedMonths(plan, selectionKey(plan, selected));
    const key = JSON.stringify([legs, passMonths ?? {}, plan.extras ?? []]);
    if (seen.has(key)) {
      omitted.push({ id: plan.id, reason: "duplicate", equivalentId: seen.get(key) });
      continue;
    }
    seen.set(key, plan.id);
    const result = cost(input, { ...plan, passMonths }, legs, rooms, calendar, rules);
    rows.push(result.row);
    ledgers[plan.id] = result.ledgers;
    daily.set(plan.id, result.daily);
  }
  rows.sort(
    (a, b) =>
      (a.annualKrw ?? Infinity) - (b.annualKrw ?? Infinity) || a.id.localeCompare(b.id, "en"),
  );
  const bases = rows.filter((r) => only(r.terms, "home") || only(r.terms, "dorm"));
  const budget =
    bases.length && bases.every((r) => r.annualKrw !== null)
      ? Math.min(...bases.map((r) => r.annualKrw!))
      : null;
  const rentCapsKrw = Object.fromEntries(
    rows
      .filter((r) => r.terms.some((l) => l.kind === "rent"))
      .map((r) => [r.id, rentCap(r, ledgers[r.id], budget)]),
  );
  const home = bases.find((r) => only(r.terms, "home"));
  const dorm = bases.find((r) => only(r.terms, "dorm"));
  const dailyKrw = home && daily.get(home.id);
  let dormGraph = null;
  if (
    home?.annualKrw != null &&
    dorm?.annualKrw != null &&
    dailyKrw != null &&
    daily.get(dorm.id) === 0
  ) {
    dormGraph = buildDormGraph(
      calendar.maxDays,
      { dailyKrw, fixedKrw: home.annualKrw - dailyKrw * calendar.days },
      dorm.annualKrw,
    );
  }
  return {
    rows,
    ledgers,
    omitted,
    cheapestIds: winners(rows, "annualKrw"),
    fastestIds: winners(rows, "annualMin"),
    dormGraph,
    rentCapsKrw,
  };
}
export function compare(input: ComparisonInput, rules: Rules, filtered: Filtered | null): Result {
  const calendar = attendance(input.schedule, rules);
  const { days, termDays, maxDays } = calendar;
  if (!days) throw new Error("등교일을 하루 이상 선택해 주세요.");
  if (
    new Set(input.plans.map((p) => p.id)).size !== input.plans.length ||
    new Set(input.rent.choices.map((c) => c.id)).size !== input.rent.choices.length
  )
    throw new Error("계획 또는 방 ID가 중복됐어요.");
  for (const bill of input.common ?? []) {
    nonnegative(bill.krw);
    if (
      !!bill.roomId !== !!bill.ym ||
      (bill.roomId && !input.rent.choices.some((r) => r.id === bill.roomId))
    )
      throw new Error("공통 부담의 방과 청구월을 확인해 주세요.");
  }
  const sharedKrw = sum((input.common ?? []).map((b) => b.krw));
  const run = (terms: TermNo[]) => {
    const result = scenario(input, rules, filtered, calendar, terms);
    // The cash view includes common obligations even though the rank does not.
    for (const r of result.rows) sum([r.annualKrw, sharedKrw]);
    return result;
  };
  return {
    days,
    termDays,
    maxDays,
    common: input.common ?? [],
    base: run([]),
    alternatives: scenarios(input).map((selectedTerms) => ({
      selectedTerms,
      comparison: run(selectedTerms),
    })),
  };
}
export { compareRentals, buildDormGraph } from "./ranking";
