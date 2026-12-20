import { demoInput, firstYm, rules } from "@/config";
import type { CourseDraft } from "@/domain/schedule-options";
import { defaultFilter } from "@/domain/deals";
import { addMonths, monthsFrom, plusDays } from "@/domain/calendar";
import { scenarios } from "@/domain/plans";
import type {
  Area,
  ComparisonInput,
  CostRow,
  Leg,
  Plan,
  RentalChoice,
  ResolvedLeg,
  RouteInput,
  Source,
  Stay,
} from "@/domain/types";

export type Mode = "home" | "dorm" | "rent";
export type Snapshot = {
  study?: import("../assist/state").Study;
  decisions?: Partial<Record<1 | 2, CourseDraft>>;
  example?: boolean;
  input: ComparisonInput;
  modes: Mode[];
  hidden: string[];
};
export type Change = (recipe: (draft: Snapshot) => void) => void;
export type Screen = "start" | "schedule" | "dorm" | "rooms" | "result" | "areas";
export type Pair = [string, string];
export type State = {
  screen: Screen;
  history: Screen[];
  saved: Snapshot | null;
  draft: Snapshot | null;
  demo: boolean;
  changed: boolean;
  scenario: string;
  pairs: Partial<Record<string, Pair>>;
  termPairs: Partial<Record<string, Pair>>;
};
export const initialState: State = {
  screen: "start",
  history: [],
  saved: null,
  draft: null,
  demo: false,
  changed: false,
  scenario: "",
  pairs: {},
  termPairs: {},
};
export const yearMonths = monthsFrom(firstYm);
export const emptyTrip = () => ({ dailyKrw: null, dailyMin: null });
export const blankLeg = (): Stay => ({ kind: "unknown" });
export const defaultPlan = (kind: "home" | "dorm"): Plan => ({
  id: kind,
  terms: [{ kind }, { kind }],
});
export function freshInput(): Snapshot {
  const dormTerm = { status: "pending" as const, scholarship: false };
  return {
    input: {
      schedule: { weekdays: [], add: [], remove: [] },
      plans: [defaultPlan("home"), defaultPlan("dorm")],
      home: emptyTrip(),
      dorm: { terms: [{ ...dormTerm }, { ...dormTerm }], dailyMin: null },
      rent: { monthlyBillsKrw: null, choices: [] },
      filter: { ...defaultFilter },
    },
    modes: [],
    hidden: [],
  };
}

export function planEnabled(w: Snapshot, p: Plan) {
  if (w.hidden.includes(p.id)) return false;
  if (p.id.startsWith("mix/")) return true;
  if (p.id === "home" || p.id === "dorm") return w.modes.includes(p.id);
  return w.modes.includes("rent");
}
export function selectedInput(w: Snapshot): ComparisonInput {
  return { ...w.input, plans: w.input.plans.filter((p) => planEnabled(w, p)) };
}
export const usesDorm = (w: Snapshot) =>
  selectedInput(w).plans.some((p) => p.terms.some((t) => t.kind === "dorm"));
export function allStays(leg: Leg, input: ComparisonInput, i: number): Leg[] {
  if (leg.kind !== "dorm" || input.dorm?.terms[i].status === "selected" || !leg.fallback)
    return [leg];
  return [leg, leg.fallback];
}
export function usesRooms(w: Snapshot) {
  return (
    w.modes.includes("rent") ||
    selectedInput(w).plans.some((p) =>
      p.terms.some((leg, i) => allStays(leg, w.input, i).some((l) => l.kind === "rent")),
    )
  );
}
export const usesHomeRoute = (r?: RouteInput | { overrides?: RouteInput["overrides"] }) =>
  r?.overrides?.some((o) => o.use === "home");
export function usesHome(w: Snapshot) {
  return hasHomeRoute(selectedInput(w));
}
export function hasHomeRoute(input: ComparisonInput) {
  return input.plans.some((p) =>
    p.terms.some((leg, i) =>
      allStays(leg, input, i).some((l) => {
        if (l.kind === "home") return true;
        if (l.kind === "dorm") return usesHomeRoute(input.dorm);
        if (l.kind !== "rent") return false;
        const room = input.rent.choices.find((r) => r.id === l.roomId);
        return room?.gapTrip === "home" || usesHomeRoute(room) || usesHomeRoute(room?.gapTrip);
      }),
    ),
  );
}
export function steps(w: Snapshot): Screen[] {
  const screens: Screen[] = ["schedule"];
  if (usesDorm(w)) screens.push("dorm");
  if (usesRooms(w)) screens.push("rooms");
  return screens;
}
export function bothTerms(roomId: string): [Leg, Leg] {
  return [
    { kind: "rent", roomId },
    { kind: "rent", roomId },
  ];
}
// A room can belong to an annual plan, specific semesters, or a dorm fallback.
export function roomTargets(w: Snapshot) {
  return selectedInput(w).plans.flatMap((plan, i) =>
    plan.terms.flatMap((leg, index) => {
      const fallback = leg.kind === "dorm";
      if (!fallback && !plan.id.startsWith("mix/")) return [];
      if (fallback && w.input.dorm?.terms[index].status === "selected") return [];
      const stay = fallback ? leg.fallback : leg;
      if (stay?.kind !== "rent") return [];
      return [
        {
          key: plan.id + "@" + index,
          plan,
          index,
          stay,
          label:
            (plan.id === "dorm" ? "수경재" : "계획 " + (i + 1)) +
            " · " +
            (index + 1) +
            "학기" +
            (fallback ? " 미선발 시" : ""),
        },
      ];
    }),
  );
}
export const isRoomPlan = (p: Plan, id: string) =>
  !p.id.startsWith("mix/") && p.terms.every((l) => l.kind === "rent" && l.roomId === id);
export function deleteRoom(w: Snapshot, id: string) {
  if (w.study?.walks) delete w.study.walks[id];
  if (w.study?.commutes) delete w.study.commutes[id];
  if (w.study?.visits) delete w.study.visits[id];
  if (w.study?.windows) delete w.study.windows[id];
  const { input } = w;
  input.rent.choices = input.rent.choices.filter((r) => r.id !== id);
  input.plans = input.plans.filter((p) => !isRoomPlan(p, id));
  for (const p of input.plans) {
    for (const [i, l] of p.terms.entries()) {
      if (l.kind === "rent" && l.roomId === id) p.terms[i] = blankLeg();
      if (l.kind === "dorm" && l.fallback?.kind === "rent" && l.fallback.roomId === id)
        l.fallback = blankLeg();
    }
    if (p.passMonths) {
      delete p.passMonths[id];
      delete p.passMonths["gap/" + id];
    }
  }
  // Deleting a quote does not cancel a cost the user marked unavoidable.
  input.common = input.common?.map((b) => (b.roomId === id ? { label: b.label, krw: b.krw } : b));
}
export function saveRoom(w: Snapshot, room: RentalChoice, standalone: boolean, targets: string[]) {
  const { input } = w;
  const index = input.rent.choices.findIndex((r) => r.id === room.id);
  if (index < 0) input.rent.choices.push(room);
  else {
    const previous = input.rent.choices[index];
    if (
      w.study?.windows &&
      (previous.areaCode !== room.areaCode ||
        previous.rentKrw !== room.rentKrw ||
        previous.depositKrw !== room.depositKrw ||
        JSON.stringify([previous.source, previous.post]) !==
          JSON.stringify([room.source, room.post]))
    )
      delete w.study.windows[room.id];
    if (
      previous.areaCode !== room.areaCode ||
      previous.dailyMin !== room.dailyMin ||
      JSON.stringify([previous.source, previous.post, previous.journey]) !==
        JSON.stringify([room.source, room.post, room.journey])
    ) {
      if (w.study?.walks) delete w.study.walks[room.id];
      if (w.study?.commutes) delete w.study.commutes[room.id];
    }
    input.rent.choices[index] = room;
  }
  let plan = input.plans.find((p) => isRoomPlan(p, room.id));
  if (!plan) {
    plan = { id: "rent/" + room.id, terms: bothTerms(room.id) };
    input.plans.push(plan);
  }
  const planId = plan.id;
  w.hidden = w.hidden.filter((id) => id !== planId);
  if (!standalone) w.hidden.push(planId);
  else if (!w.modes.includes("rent")) w.modes.push("rent");
  let focusId = planId;
  for (const { key, plan: target, stay } of roomTargets(w)) {
    if (targets.includes(key)) {
      if (stay.roomId !== room.id) delete target.passMonths;
      stay.roomId = room.id;
      if (!standalone) focusId = target.id;
    } else if (stay.roomId === room.id) {
      stay.roomId = "";
      delete target.passMonths;
    }
  }
  return focusId;
}

export function presetSpan(
  start: string,
  months: number,
  cycle: "calendar" | "anniversary" = "calendar",
) {
  return { start, end: plusDays(addMonths(start, months), -1), cycle };
}
export const schoolSpans = () =>
  rules.terms.map(({ start, end }) => ({ start, end, cycle: "calendar" as const }));
export function newRoom(id: string): RentalChoice {
  return {
    id,
    areaCode: null,
    source: { kind: "manual" },
    entry: "new",
    preWindowKrw: 0,
    spans: [presetSpan(firstYm + "-01", 12)],
    depositKrw: 0,
    rentKrw: 0,
    ...emptyTrip(),
  };
}
let nextId = 0;
export const uniqueId = (prefix: string) => prefix + "/" + ++nextId;
export function manualSource({ source, spans, rentKrw, depositKrw }: RentalChoice): Source {
  if (source.kind === "manual") return source;
  return { kind: "manual", reference: { source, spans, rentKrw, depositKrw } };
}

export function quoteNote(room: RentalChoice): string | null {
  if (room.source.kind !== "manual" || !room.source.reference) return null;
  const { source, spans, depositKrw, rentKrw } = room.source.reference;
  const samePrice = depositKrw === room.depositKrw && rentKrw === room.rentKrw;
  const periodsChanged = JSON.stringify(spans) !== JSON.stringify(room.spans);
  const description = !samePrice
    ? "가격을 직접 바꾼 가정"
    : periodsChanged && spans.length
      ? "같은 월세로 기간만 바꾼 가정"
      : "과거 거래를 참고한 직접 견적";
  const origin =
    source.kind === "mode" ? source.months + "개월 대표 조합" : "거래 " + source.dealId;
  return (
    description +
    "이에요. 이 조건으로 계약할 수 있는지 확인해 주세요. 참고한 자료 · " +
    origin +
    " · " +
    source.snapshotId
  );
}

export function nextRoomName(rooms: RentalChoice[]) {
  const names = new Set(rooms.map((room) => room.name?.trim()));
  let i = 1;
  while (names.has("자취방 " + i)) i++;
  return "자취방 " + i;
}

export function copyName(room: RentalChoice, rooms: RentalChoice[], areas: Area[]) {
  const names = new Set(rooms.map((r) => roomName(r, areas)));
  const base = roomName(room, areas);
  for (let i = 1; ; i++) {
    const suffix = " 복사본" + (i > 1 ? " " + i : "");
    const name = base.slice(0, 28 - suffix.length).trimEnd() + suffix;
    if (!names.has(name)) return name;
  }
}

export function roomName(room: RentalChoice | undefined, areas: Area[]) {
  return (
    room?.name?.trim() ||
    (room?.areaCode === "campus_front"
      ? "학교 앞"
      : room?.areaCode === "goyang"
        ? "고양동"
        : areas.find((a) => a.areaCode === room?.areaCode)?.name) ||
    "자취방"
  );
}
// Keep the user's editable name intact. Number matches in workspace order,
// independent of price, ranking, filters or which two rooms are being compared.
export function roomLabel(room: RentalChoice | undefined, areas: Area[], rooms: RentalChoice[]) {
  const name = roomName(room, areas);
  const names = rooms.map((r) => roomName(r, areas));
  const matches = rooms.filter((_, i) => names[i] === name);
  const index = matches.findIndex((r) => r.id === room?.id);
  if (matches.length < 2 || index < 0) return name;
  let n = 0;
  for (let i = 0; i <= index; i++) {
    do {
      n++;
    } while (names.includes(name + " · " + n + "번"));
  }
  return name + " · " + n + "번";
}
export function legLabel(leg: ResolvedLeg, input: ComparisonInput, areas: Area[]) {
  if (leg.kind === "rent")
    return roomLabel(
      input.rent.choices.find((r) => r.id === leg.roomId),
      areas,
      input.rent.choices,
    );
  return { home: "통학", dorm: "수경재", unknown: "미정", inactive: "거주 없음" }[leg.kind];
}
export function rowName({ terms }: Pick<CostRow, "terms">, input: ComparisonInput, areas: Area[]) {
  const [first, last] = terms.map((l) => legLabel(l, input, areas));
  return first === last ? first : first + " → " + last;
}

type Action =
  | { type: "startWithRoom"; value: Snapshot }
  | { type: "decisionDemo"; value: Snapshot }
  | { type: "studyDemo"; value: Snapshot; pair: Pair }
  | { type: "scenario"; key: string }
  | { type: "pair"; pair: Pair }
  | { type: "termPair"; pair: Pair }
  | { type: "start"; demo: boolean }
  | { type: "go"; screen: Screen }
  | { type: "edit"; fallback?: boolean }
  | { type: "back" | "cancel" | "reset" }
  | { type: "write" | "apply"; value: Snapshot };

function commit(state: State, saved: Snapshot): State {
  const pending = scenarios(selectedInput(saved));
  const keep =
    state.saved &&
    JSON.stringify(scenarios(selectedInput(state.saved))) === JSON.stringify(pending);
  const remaining = new Set(pending.flat().map(String));
  const scenario = state.scenario
    .split("-")
    .filter((n) => remaining.has(n))
    .join("-");
  return {
    ...state,
    saved,
    changed: true,
    scenario,
    pairs: keep ? state.pairs : { [scenario]: state.pairs[state.scenario] },
    termPairs: keep ? state.termPairs : { [scenario]: state.termPairs[state.scenario] },
  };
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "startWithRoom":
      return { ...initialState, screen: "schedule", draft: action.value };
    case "studyDemo":
      return {
        ...initialState,
        screen: "result",
        demo: true,
        saved: action.value,
        pairs: { "": action.pair },
      };
    case "decisionDemo":
      return { ...initialState, screen: "result", saved: action.value, demo: true, scenario: "1" };
    case "scenario":
      return { ...state, scenario: action.key };
    case "pair":
      return { ...state, pairs: { ...state.pairs, [state.scenario]: action.pair } };
    case "termPair":
      return { ...state, termPairs: { ...state.termPairs, [state.scenario]: action.pair } };
    case "start":
      return action.demo
        ? {
            ...initialState,
            demo: true,
            screen: "result",
            saved: { input: demoInput(), modes: ["home", "dorm", "rent"], hidden: [] },
          }
        : { ...initialState, screen: "schedule", draft: freshInput() };
    case "go":
      return { ...state, screen: action.screen, history: [...state.history, state.screen] };
    case "back": {
      const previous = state.history.at(-1);
      if (!previous)
        return state.saved ? { ...state, screen: "result", draft: null } : initialState;
      return { ...state, screen: previous, history: state.history.slice(0, -1) };
    }
    case "edit": {
      const dorm = action.fallback && state.saved && usesDorm(state.saved);
      return {
        ...state,
        screen: dorm ? "dorm" : "schedule",
        history: dorm ? ["schedule"] : [],
        draft: structuredClone(state.saved),
      };
    }
    case "cancel":
      return { ...state, screen: "result", history: [], draft: null };
    case "write":
      return state.draft ? { ...state, draft: action.value } : commit(state, action.value);
    case "apply":
      return {
        ...commit(state, action.value),
        screen: "result",
        history: [],
        draft: null,
      };
    case "reset":
      return initialState;
  }
}
