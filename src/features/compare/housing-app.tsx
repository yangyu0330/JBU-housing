"use client";
import { AccountProvider } from "../account";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { CircleAlert, RefreshCw } from "lucide-react";
import { AssistLink, type Page } from "../assist/launch";
import { studentDemo } from "../assist/visit-math";
import { Button } from "@/components/ui/button";
import { Confirmation } from "@/components/ui/dialog";
import { rules, snapshotPath } from "@/config";
import { filterDeals } from "@/domain/deals";
import { compare } from "@/domain/compare";
import type { Filtered, RentalChoice, RentalData, RouteInput } from "@/domain/types";
import { DataVersionError, parseRentalData } from "@/lib/rental-data";
import { Explorer } from "@/features/areas/explorer";
import { Builder } from "./builder";
import {
  type Change,
  type Snapshot,
  copyName,
  deleteRoom,
  freshInput,
  initialState,
  manualSource,
  newRoom,
  nextRoomName,
  reducer,
  roomLabel,
  rowName,
  saveRoom,
  selectedInput,
  uniqueId,
} from "./model";
import { Header, Sources, Start } from "./start";
import { Results } from "./results";
import { type RoomDraft, RoomEditor } from "./room-editor";
import { checkPassScope } from "./pass-review";
import { CandidateFilters, usePreferences } from "@/features/mobility/analysis";
import { ScheduleContext } from "@/features/mobility/route-button";
import { usePlanning } from "@/features/planning/state";
import { PublicNotices } from "@/features/planning/notices";
import { defaultRouteView, type RouteView } from "@/lib/route-offers";
import { useRouteView } from "../rooms/use-route-view";
import { defaultNearby, type Neighborhood } from "@/lib/room-address";
import { RoomBoard, type BoardTab } from "@/features/rooms/room-board";
import { useRoomAlerts } from "@/features/rooms/use-room-alerts";
import { DecisionLinks, type View } from "../decision/navigation";
import { DecisionPanel } from "../decision/decision-panel";
import { AreaRides } from "../decision/area-rides";
import { decisionExample } from "../decision/example";
import type { PickDeal } from "../decision/fallback-panel";

const Assistant = dynamic(() => import("../assist/assistant"), { ssr: false });
type Download =
  { status: "loading" | "error" | "version"; data: null } | { status: "ready"; data: RentalData };
function useRentals() {
  const [state, setState] = useState<Download>({ status: "loading", data: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 10000);
    async function load() {
      try {
        const res = await fetch(snapshotPath, {
          signal: controller.signal,
          cache: attempt ? "reload" : "default",
        });
        if (!res.ok) throw new Error("자료 응답 오류");
        const data = parseRentalData(await res.json());
        if (active) setState({ status: "ready", data });
      } catch (e) {
        if (active)
          setState({ status: e instanceof DataVersionError ? "version" : "error", data: null });
      } finally {
        clearTimeout(timeout);
      }
    }
    // Defer until React has finished mounting so a discarded effect issues no request.
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [attempt]);
  function retry() {
    setState({ status: "loading", data: null });
    setAttempt((n) => n + 1);
  }
  return { ...state, retry };
}
function deals(w: Snapshot | null, data: RentalData | null): Filtered | null {
  if (!w || !data || w.input.filter.minSqm > w.input.filter.maxSqm) return null;
  return { snapshotId: data.snapshotId, deals: filterDeals(data.deals, w.input.filter) };
}
function validateResult(w: Snapshot, data: RentalData | null) {
  const input = selectedInput(w);
  if (!input.plans.length) throw new Error("비교할 계획이나 자취방을 하나 이상 추가해 주세요.");
  if (
    input.plans.some((p) =>
      p.terms.some(
        (l, i) =>
          (l.kind === "rent" && !l.roomId) ||
          (l.kind === "dorm" &&
            l.fallback?.kind === "rent" &&
            !l.fallback.roomId &&
            input.dorm?.terms[i].status !== "selected"),
      ),
    )
  )
    throw new Error("추가 예정인 방을 저장한 다음 비교해 주세요.");
  if (input.filter.minSqm > input.filter.maxSqm)
    throw new Error("최소 면적과 최대 면적을 확인해 주세요.");
  compare(input, rules, deals(w, data));
}

type Confirm = { title: string; description: string; action: string; run: () => void };
export function HousingApp({
  startNearBus,
  startNearby,
}: {
  startNearBus?: RouteView;
  startNearby?: Neighborhood;
}) {
  const [decision, setDecision] = useState<View>({ term: 1 });
  const [quote, setQuote] = useState<Snapshot>();
  const [state, dispatch] = useReducer(reducer, initialState);
  const preferences = usePreferences();
  const planning = usePlanning();
  const [confirm, setConfirm] = useState<Confirm>();
  const [info, setInfo] = useState(false);
  const [notices, setNotices] = useState(false);
  const [board, setBoard] = useState<BoardTab | false>(
    startNearby ? "nearby" : startNearBus ? "route" : false,
  );
  const [nearby, changeNearby] = useState(startNearby ?? defaultNearby);
  const { view: routeView, setView: setRouteView } = useRouteView(startNearBus, board, nearby);
  const alerts = useRoomAlerts(!!board);
  const [assistant, assist] = useState<Page>();
  const [areaSeed, setSeed] = useState<Snapshot>();
  const [areaRevision, refreshExplorer] = useState(0);
  function startStudy() {
    setProblem("");
    setBoard(false);
    setSeed(undefined);
    dispatch({ type: "studyDemo", value: studentDemo(data), pair: ["rent/near", "rent/far"] });
    assist("week");
  }
  const [editor, setEditor] = useState<RoomDraft>();
  const [problem, setProblem] = useState("");
  const [roomProblem, setRoomProblem] = useState("");
  const [notice, setNotice] = useState("");
  const { data, status, retry } = useRentals();
  const areas = data?.areas ?? [];
  const w = state.draft ?? state.saved;
  const filtered = useMemo(() => deals(w, data), [w, data]);
  const view = useMemo(() => {
    if (!w || (state.screen !== "result" && state.screen !== "areas")) return null;
    const input = selectedInput(w);
    try {
      return { input, calculation: compare(input, rules, filtered) };
    } catch (e) {
      return {
        input,
        calculation: null,
        message: e instanceof Error ? e.message : "입력한 조건을 확인해 주세요.",
      };
    }
  }, [w, filtered, state.screen]);
  const chosen = view?.calculation?.alternatives.find(
    (alternative) => alternative.selectedTerms.join("-") === state.scenario,
  );
  const comparison = chosen?.comparison ?? view?.calculation?.base;
  const position = useRef(0);
  const focusPlan = useRef("");
  const lastStep = useRef(state.screen);
  useEffect(() => {
    if (lastStep.current === state.screen) return;
    const from = lastStep.current;
    lastStep.current = state.screen;
    if (focusPlan.current) return;
    if (from === "result" && state.screen === "dorm") {
      const pickers = Array.from(
        document.querySelectorAll<HTMLSelectElement>(
          'main [data-dorm-term] select[aria-label$="미선발 시 대안"]',
        ),
      );
      const selected = state.scenario.split("-");
      const missed = pickers.filter(
        (p) => !selected.includes(p.closest<HTMLElement>("[data-dorm-term]")!.dataset.dormTerm!),
      );
      const missing = (p: HTMLSelectElement) => p.value === "unknown" || p.value === "r:";
      const picker = missed.find(missing) ?? missed[0] ?? pickers.find(missing) ?? pickers[0];
      if (picker) {
        picker.focus({ preventScroll: true });
        picker.scrollIntoView({ block: "center", behavior: "instant" });
        return;
      }
    }
    const top = from === "areas" ? position.current : 0;
    window.scrollTo({ top, behavior: "instant" });
    const heading = document.querySelector("main h1");
    if (heading instanceof HTMLElement) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }, [state.screen, state.scenario]);
  useEffect(() => {
    if (!focusPlan.current || state.screen !== "result" || editor) return;
    const id = focusPlan.current;
    focusPlan.current = "";
    const timer = requestAnimationFrame(() => {
      const row = Array.from(document.querySelectorAll<HTMLElement>("[data-plan]")).find(
        (el) => el.dataset.plan === id,
      );
      row?.scrollIntoView({ block: "center" });
      row?.querySelector<HTMLElement>("summary,button")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(timer);
  }, [state.saved, state.screen, editor]);
  // Save the visible initial pair before sorting, filtering or leaving the results screen.
  function rememberPair() {
    if (state.screen !== "result" || state.pairs[state.scenario]) return;
    const rooms = comparison?.rows.filter((r) => r.terms.some((leg) => leg.kind === "rent"));
    if (rooms && rooms.length >= 2) dispatch({ type: "pair", pair: [rooms[0].id, rooms[1].id] });
  }
  function write(next: Snapshot, apply = false) {
    try {
      if (w && next !== w) checkPassScope(w.input, next.input);
      if (apply || (!state.draft && state.saved)) validateResult(next, data);
      rememberPair();
      setProblem("");
      setNotice("");
      dispatch({ type: apply ? "apply" : "write", value: next });
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "조건을 확인해 주세요.";
      if (editor) setRoomProblem(message);
      else setProblem(message);
      return false;
    }
  }
  const change: Change = (recipe) => {
    if (!w) return;
    const next = structuredClone(w);
    recipe(next);
    write(next);
  };
  function reset() {
    if (state.screen === "start") return;
    setConfirm({
      title: "입력한 조건을 지울까요?",
      description:
        "비교 계획과 저장한 방을 지우고 첫 화면으로 돌아가요. 이 브라우저의 찜은 유지해요.",
      action: "지우기",
      run: () => {
        setProblem("");
        setEditor(undefined);
        setRoomProblem("");
        setNotice("");
        preferences.reset();
        setDecision({ term: 1 });
        setQuote(undefined);
        planning.reset();
        setNotices(false);
        setBoard(false);
        assist(undefined);
        setSeed(undefined);
        setRouteView(defaultRouteView);
        dispatch({ type: "reset" });
        if (status === "loading") retry();
      },
    });
  }
  function explore() {
    if (w && w.input.filter.minSqm > w.input.filter.maxSqm) {
      const el = document.querySelector<HTMLInputElement>('input[aria-label="최소 면적"]');
      el?.focus();
      return;
    }
    position.current = window.scrollY;
    rememberPair();
    setProblem("");
    dispatch({ type: "go", screen: "areas" });
  }
  function openRoom(room: RentalChoice, copy = false, focusFunding = false) {
    setRoomProblem("");
    if (!copy) return setEditor({ room, focusFunding });
    const clone = structuredClone(room);
    clone.id = uniqueId("room");
    clone.name = copyName(room, w?.input.rent.choices ?? [], areas);
    clone.source = manualSource(clone);
    setEditor({ room: clone, copy: true, focusFunding });
  }
  function add() {
    setRoomProblem("");
    const room = newRoom(uniqueId("room"));
    room.name = nextRoomName(w?.input.rent.choices ?? []);
    setEditor({ room, blank: true });
  }
  function pick(room: RentalChoice, blank = false, seed?: Snapshot) {
    setRoomProblem("");
    const existing = w!.input.rent.choices.find(
      (r) => r.areaCode === room.areaCode && r.source.kind !== "manual",
    );
    if (!existing || blank) {
      setSeed(seed);
      return setEditor({ room, blank });
    }
    const name = roomLabel(existing, areas, w!.input.rent.choices);
    setConfirm({
      title: name + " 거래를 교체할까요?",
      description:
        "새 거래로 바꾸면 기존 방의 개별 관리비와 경로가 초기화돼요. 두 조건을 함께 보려면 기존 방에서 조건 복사를 사용하세요.",
      action: "교체",
      run: () => {
        setSeed(seed);
        setEditor({ room: { ...room, id: existing.id }, replacing: true });
      },
    });
  }
  const pickDeal: PickDeal = (room, target, filter) => {
    const next = structuredClone(w!);
    if (filter) next.input.filter = filter;
    if (target) {
      const plan = next.input.plans.find((p) => p.id + "@" + (decision.term - 1) === target);
      const leg = plan?.terms[decision.term - 1];
      if (leg?.kind !== "dorm") return;
      if (leg.fallback?.kind !== "rent") leg.fallback = { kind: "rent", roomId: "" };
    }
    setQuote(next);
    setRoomProblem("");
    setEditor({
      room,
      decisionTarget: target,
      blank: room.source.kind === "manual" && !room.source.reference,
    });
  };
  function jump(view: View) {
    if (assistant) {
      assist(undefined);
      setSeed(undefined);
      setBoard(false);
    }
    setDecision(view);
    if (state.screen === "areas") dispatch({ type: "back" });
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLButtonElement>(".decision-trigger");
        el?.focus({ preventScroll: true });
        el?.scrollIntoView({ block: "start" });
      }),
    );
  }
  function save(
    room: RentalChoice,
    home: RouteInput | undefined,
    standalone: boolean,
    targets: string[],
    relink: boolean,
  ) {
    const next = structuredClone(quote ?? areaSeed ?? w ?? freshInput());
    if (editor?.decisionTarget && !targets.includes(editor.decisionTarget)) {
      setRoomProblem("선택한 미선발 대안에 연결하려면 해당 계획을 체크해 주세요.");
      return;
    }
    if (home) next.input.home = { ...next.input.home, ...home };
    if (relink)
      next.input.common = next.input.common?.map((b) =>
        b.roomId === room.id ? { label: b.label, krw: b.krw } : b,
      );
    if (editor?.replacing) {
      if (next.study?.visits) delete next.study.visits[room.id];
      if (next.study?.commutes) delete next.study.commutes[room.id];
      if (next.study?.walks) delete next.study.walks[room.id];
      if (next.study?.windows) delete next.study.windows[room.id];
    }
    const planId = saveRoom(next, room, standalone, targets);
    if (!w) {
      dispatch({ type: "startWithRoom", value: next });
      assist(undefined);
      setSeed(undefined);
      setBoard(false);
      setEditor(undefined);
      setRoomProblem("");
      return;
    }
    const apply = !state.draft;
    if (!write(next, apply)) return;
    assist(undefined);
    setSeed(undefined);
    setBoard(false);
    if (quote) {
      setQuote(undefined);
      jump({ ...decision, tab: "history", prefer: editor?.decisionTarget?.split("@")[0] });
    } else if (apply) focusPlan.current = planId;
    else if (state.screen === "areas") dispatch({ type: "back" });
    setEditor(undefined);
    setRoomProblem("");
    if (!apply) setNotice(roomLabel(room, areas, next.input.rent.choices) + " 조건을 저장했어요.");
  }
  function removeRoom(room: RentalChoice) {
    setConfirm({
      title: roomLabel(room, areas, w!.input.rent.choices) + " 조건을 지울까요?",
      description:
        "이 방에서 살기로 한 학기는 미정으로 바뀌어요. 연결한 공통 부담은 별도 비용으로 남아요.",
      action: "삭제",
      run: () => {
        const next = structuredClone(w!);
        deleteRoom(next, room.id);
        if (!state.draft && !selectedInput(next).plans.length) {
          dispatch({ type: "edit" });
          dispatch({ type: "write", value: next });
          dispatch({ type: "go", screen: "rooms" });
        } else write(next);
      },
    });
  }
  const actions = {
    change,
    explore,
    openRoom,
    removeRoom,
    add,
    showPublic: () => setNotices(true),
    showBoard: () => setBoard("route"),
  };
  function back() {
    if (
      state.screen === "schedule" &&
      !state.saved &&
      !state.history.length &&
      w?.input.rent.choices.length
    ) {
      reset();
      return;
    }
    setProblem("");
    setNotice("");
    dispatch({ type: "back" });
  }
  const loading = status === "loading";
  const start = state.screen === "start";
  function openAssistant(page: Page) {
    setProblem("");
    assist(page);
  }
  const content = (
    <DecisionLinks value={state.saved && !state.draft ? jump : null}>
      <ScheduleContext value={w?.input.schedule}>
        <div className={start ? "surface start" : "surface"}>
          <Header
            start={start}
            demo={state.demo}
            changed={state.changed}
            reset={reset}
            info={() => setInfo(true)}
          />
          {!!alerts.watch?.events.length && !board && (
            <div className="wrap room-alert-banner" role="status">
              <Button variant="secondary" onClick={() => setBoard("alerts")} aria-haspopup="dialog">
                맞춤 알림 {alerts.watch.events.length}건 보기
              </Button>
            </div>
          )}
          {(status === "error" || status === "version") && !start && (
            <div className="wrap">
              <div className="warn data-warn" role="alert">
                <CircleAlert />
                <p>
                  {status === "version"
                    ? "앱과 월세 자료의 버전이 달라요. 자료를 새로 불러온 뒤 거래를 다시 선택해 주세요."
                    : "월세 자료를 불러오지 못했어요."}{" "}
                  통학·수경재와 직접 입력한 방은 계속 비교할 수 있어요.
                </p>
                <Button variant="outline" size="sm" onClick={retry}>
                  <RefreshCw />
                  월세 자료 다시 읽기
                </Button>
              </div>
            </div>
          )}
          {notice && state.screen === "rooms" && (
            <div role="status" className="wrap">
              <p className="note mt-4">{notice}</p>
            </div>
          )}
          {start && (
            <Start
              showBoard={actions.showBoard}
              decisionDemo={() => {
                setDecision({ term: 1, tab: "cost" });
                dispatch({ type: "decisionDemo", value: decisionExample() });
              }}
              data={data}
              begin={(demo) => dispatch({ type: "start", demo })}
              info={() => setInfo(true)}
            />
          )}
          {state.screen === "result" && view && !view.calculation && (
            <main className="wrap workspace">
              <section className="card stack">
                <h1>비교 조건을 확인해 주세요</h1>
                <p role="alert" className="error">
                  {view.message}
                </p>
                <Button onClick={() => dispatch({ type: "edit" })}>상세 수정</Button>
              </section>
            </main>
          )}
          {state.screen === "result" && view?.calculation && (
            <Results
              configured={w?.decisions}
              decision={
                <DecisionPanel
                  w={state.saved!}
                  data={data}
                  filtered={filtered}
                  change={change}
                  loading={loading}
                  view={decision}
                  setView={setDecision}
                  selected={chosen?.selectedTerms ?? []}
                  scenario={(key) => dispatch({ type: "scenario", key })}
                  edit={() => {
                    rememberPair();
                    setProblem("");
                    dispatch({ type: "edit" });
                  }}
                  pick={pickDeal}
                />
              }
              planning={planning}
              preferences={preferences}
              {...actions}
              input={view.input}
              calculation={view.calculation}
              filtered={filtered}
              chosen={chosen}
              setScenario={(key) => dispatch({ type: "scenario", key })}
              pair={state.pairs[state.scenario]}
              setPair={(pair) => dispatch({ type: "pair", pair })}
              termPair={state.termPairs[state.scenario]}
              setTermPair={(pair) => dispatch({ type: "termPair", pair })}
              loading={loading}
              editFallback={() => {
                rememberPair();
                setProblem("");
                dispatch({ type: "edit", fallback: true });
              }}
              edit={() => {
                rememberPair();
                setProblem("");
                dispatch({ type: "edit" });
              }}
              areas={areas}
              info={() => setInfo(true)}
              error={problem}
            />
          )}
          {w && state.screen === "areas" && (
            <Explorer
              key={areaRevision}
              showBoard={actions.showBoard}
              savedRides={
                state.saved && !state.draft && view && comparison
                  ? (areaCode) => (
                      <AreaRides
                        input={view.input}
                        rows={comparison.rows}
                        areas={areas}
                        areaCode={areaCode}
                      />
                    )
                  : undefined
              }
              candidates={
                view?.calculation &&
                comparison && (
                  <>
                    {!!view.calculation.alternatives.length && (
                      <small>
                        {chosen ? chosen.selectedTerms.join("·") + "학기 선발" : "미선발"} 가정
                      </small>
                    )}
                    <CandidateFilters
                      preferences={preferences}
                      name={(row) => rowName(row, view.input, areas)}
                      rows={comparison.rows.filter((row) =>
                        row.terms.some((l) => l.kind === "rent"),
                      )}
                    />
                    {state.saved && !state.draft && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => jump({ tab: "ride", term: decision.term })}
                      >
                        저장한 방별 첫 수업과 예비편 보기
                      </Button>
                    )}
                  </>
                )
              }
              filter={w.input.filter}
              update={(filter) => change((d) => (d.input.filter = filter))}
              data={data}
              filtered={filtered}
              back={back}
              select={pick}
              add={add}
              loading={loading}
            />
          )}
          {state.draft && ["schedule", "rooms", "dorm"].includes(state.screen) && (
            <Builder
              {...actions}
              key={state.screen}
              w={state.draft}
              areas={areas}
              screen={state.screen}
              error={problem}
              next={(screen) => {
                setNotice("");
                setProblem("");
                dispatch({ type: "go", screen });
              }}
              editing={!!state.saved}
              back={back}
              cancel={() => {
                setProblem("");
                setNotice("");
                dispatch({ type: "cancel" });
              }}
              commit={() => {
                const draft = state.draft!;
                if (
                  write(draft, true) &&
                  !state.saved &&
                  !draft.decisions?.[1]?.courses.length &&
                  draft.decisions?.[2]?.courses.length
                )
                  setDecision({ term: 2, tab: "cost" });
              }}
            />
          )}
          {info && (
            <Sources
              close={() => setInfo(false)}
              demo={state.demo}
              input={w ? selectedInput(w) : undefined}
            />
          )}
          {notices && w && (
            <PublicNotices
              close={() => setNotices(false)}
              choose={(room, blank) => {
                setNotices(false);
                setRoomProblem("");
                setEditor({ room, blank });
              }}
            />
          )}
          {board && (
            <RoomBoard
              tab={board}
              setTab={setBoard}
              nearby={nearby}
              change={changeNearby}
              routeView={routeView}
              onRouteChange={setRouteView}
              alerts={alerts}
              close={() => setBoard(false)}
              rooms={w?.input.rent.choices ?? []}
              choose={(room, blank) => {
                setRoomProblem("");
                const savedRooms = w?.input.rent.choices ?? [];
                let name = room.name;
                if (name && !savedRooms.some((r) => r.id === room.id)) {
                  const names = new Set(savedRooms.map((r) => r.name));
                  for (let n = 2; names.has(name); n++) name = room.name + " " + n;
                }
                setEditor({
                  room: { ...room, name },
                  blank,
                  quick:
                    !room.imported?.months ||
                    room.imported.months === 12 ||
                    room.imported.months > 36,
                });
              }}
            />
          )}
          {assistant && (
            <Assistant
              key={String(!!w)}
              entry={assistant}
              editRoom={openRoom}
              workspace={w}
              data={data}
              pair={state.pairs[state.scenario]}
              setPair={(pair) => {
                if (state.saved && !state.draft) dispatch({ type: "pair", pair });
              }}
              scenario={state.scenario}
              problem={problem}
              pick={(room, seed, blank) => {
                if (w) return pick(room, blank, seed);
                setRoomProblem("");
                setSeed(seed);
                setEditor({ room, quick: true, blank });
              }}
              save={(next) => {
                if (!w) {
                  setBoard(false);
                  assist(undefined);
                  dispatch({ type: "startWithRoom", value: next });
                  return true;
                }
                const saved = write(next);
                if (saved && state.screen === "areas" && next.input.filter !== w.input.filter)
                  refreshExplorer((n) => n + 1);
                return saved;
              }}
              close={() => {
                assist(undefined);
                setProblem("");
                setSeed(undefined);
              }}
              demo={state.demo && !!w?.input.rent.choices.find((r) => r.id === "far")}
              startDemo={startStudy}
            />
          )}
          {editor && (w || board || areaSeed) && (
            <RoomEditor
              {...editor}
              parentError={roomProblem}
              workspace={quote ?? areaSeed ?? w ?? freshInput()}
              areas={areas}
              save={save}
              close={() => {
                setEditor(undefined);
                setQuote(undefined);
                setSeed(undefined);
                setRoomProblem("");
              }}
            />
          )}
          {confirm && (
            <Confirmation
              {...confirm}
              onClose={() => setConfirm(undefined)}
              onConfirm={() => {
                setConfirm(undefined);
                confirm.run();
              }}
            />
          )}
        </div>
      </ScheduleContext>
    </DecisionLinks>
  );
  return (
    <AccountProvider>
      <AssistLink value={{ open: openAssistant }}>{content}</AssistLink>
      <footer className="service-links">
        <Link href="/privacy" target="_blank" rel="noreferrer" prefetch={false}>
          정보 이용과 삭제<span className="sr-only"> (새 탭)</span>
        </Link>
        <a href="/third-party-notices.txt" target="_blank" rel="noreferrer">
          오픈소스 고지<span className="sr-only"> (새 탭)</span>
        </a>
      </footer>
    </AccountProvider>
  );
}
