import { demoInput, firstYm, rules } from "@/config";
import { defaultFilter } from "@/domain/deals";
import { addMonths, monthsFrom, plusDays } from "@/domain/calendar";
import type {
  Area,
  ComparisonInput,
  CostRow,
  Leg,
  Plan,
  RentalChoice,
  ResolvedLeg,
  RouteInput,
  Stay,
} from "@/domain/types";

export type Mode = "home" | "dorm" | "rent";
export type Snapshot = {
  input: ComparisonInput;
  modes: Mode[];
  hidden: string[];
};
export type Change = (recipe: (draft: Snapshot) => void) => void;
export type Screen = "start" | "schedule" | "dorm" | "rooms" | "result" | "areas";
export type State = {
  screen: Screen;
  history: Screen[];
  saved: Snapshot | null;
  draft: Snapshot | null;
  demo: boolean;
  changed: boolean;
};
export const initialState: State = {
  screen: "start",
  history: [],
  saved: null,
  draft: null,
  demo: false,
  changed: false,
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
  else input.rent.choices[index] = room;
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
export function roomLabel(room: RentalChoice | undefined, areas: Area[]) {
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
export function legLabel(leg: ResolvedLeg, input: ComparisonInput, areas: Area[]) {
  if (leg.kind === "rent")
    return roomLabel(
      input.rent.choices.find((r) => r.id === leg.roomId),
      areas,
    );
  return { home: "통학", dorm: "수경재", unknown: "미정", inactive: "거주 없음" }[leg.kind];
}
export function rowName({ terms }: Pick<CostRow, "terms">, input: ComparisonInput, areas: Area[]) {
  const [first, last] = terms.map((l) => legLabel(l, input, areas));
  return first === last ? first : first + " → " + last;
}

type Action =
  | { type: "start"; demo: boolean }
  | { type: "go"; screen: Screen }
  | { type: "back" | "edit" | "cancel" | "reset" }
  | { type: "write" | "apply"; value: Snapshot };
export function reducer(state: State, action: Action): State {
  switch (action.type) {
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
    case "edit":
      return { ...state, screen: "schedule", history: [], draft: structuredClone(state.saved) };
    case "cancel":
      return { ...state, screen: "result", history: [], draft: null };
    case "write":
      return state.draft
        ? { ...state, draft: action.value }
        : { ...state, saved: action.value, changed: true };
    case "apply":
      return {
        ...state,
        screen: "result",
        history: [],
        saved: action.value,
        draft: null,
        changed: true,
      };
    case "reset":
      return initialState;
  }
}
