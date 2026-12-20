import {
  Award,
  BookOpen,
  BusFront,
  Check,
  ChevronDown,
  Clock3,
  Coins,
  House,
  Landmark,
  MapPinned,
  Plus,
  Route,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { StudyLinks } from "../assist/launch";
import { Select } from "@/components/ui/fields";
import { terms } from "@/domain/calendar";
import { sum } from "@/domain/amounts";
import { resolvePlan } from "@/domain/plans";
import type { Area, ComparisonInput, CostRow, DormTerm, Filtered, Result } from "@/domain/types";
import { cn, dayRange, duration, particle, shortWon, spokenWon, won } from "@/lib/format";
import { type Change, type Pair, roomLabel, rowName, allStays, hasHomeRoute } from "./model";
import { Weekdays } from "./schedule";
import { GraphPanel, PairPanel, TermPanel } from "./analysis-panels";
import { type RoomActions, RowDetails } from "./row-details";
import { lineLabel, missing, omittedText, summary } from "./results-format";
import { Shuttle } from "./campus";
import { Analysis, type Preferences } from "@/features/mobility/analysis";
import { RouteButton, routeScope, type Target } from "@/features/mobility/route-button";
import { PlanningTools } from "@/features/planning/tools";
import { MissingRoomCosts } from "@/features/rooms/missing-costs";
import type { Planning } from "@/features/planning/state";

type Actions = RoomActions & {
  configured?: Partial<Record<1 | 2, unknown>>;
  edit: () => void;
  editFallback: () => void;
  change: Change;
  explore: () => void;
  add: () => void;
  showPublic: () => void;
  showBoard: () => void;
  info: () => void;
};
type Props = Actions & {
  decision: React.ReactNode;
  planning: Planning;
  preferences: Preferences;
  input: ComparisonInput;
  areas: Area[];
  calculation: Result;
  chosen?: Result["alternatives"][number];
  setScenario: (key: string) => void;
  pair?: Pair;
  setPair: (pair: Pair) => void;
  termPair?: Pair;
  setTermPair: (pair: Pair) => void;
  filtered: Filtered | null;
  loading: boolean;
  error: string;
};
const statusChoices = [
  ["selected", "입사 확정"],
  ["pending", "선발 대기"],
  ["excluded", "미선발"],
] as const;
function QuickConditions({
  configured,
  input,
  rows,
  areas,
  change,
  edit,
  explore,
  showBoard,
  add,
}: Pick<
  Props,
  "input" | "areas" | "change" | "edit" | "explore" | "showBoard" | "add" | "configured"
> & {
  rows: CostRow[];
}) {
  const involved = terms.filter((t) => input.plans.some((p) => p.terms[t - 1].kind === "dorm"));
  const dorm = input.dorm;
  const targets: Target[] = [];
  const used = new Set(
    input.plans
      .flatMap((p) => p.terms.flatMap((leg, i) => allStays(leg, input, i)))
      .map((leg) => (leg.kind === "rent" ? leg.roomId : leg.kind)),
  );
  if (input.home && hasHomeRoute(input)) {
    targets.push({
      id: "home",
      label: "본가 통학",
      route: input.home,
      ...routeScope(rows, "home"),
      apply: (journey) =>
        change((w) => {
          w.input.home!.journey = journey;
        }),
    });
  }
  for (const room of input.rent.choices) {
    if (!used.has(room.id)) continue;
    targets.push({
      id: room.id,
      label: roomLabel(room, areas, input.rent.choices) + " · " + shortWon(room.rentKrw),
      route: room,
      ...routeScope(rows, room.id),
      apply: (journey) =>
        change((w) => {
          w.input.rent.choices.find((r) => r.id === room.id)!.journey = journey;
        }),
    });
  }
  return (
    <section className="card stack quick">
      <div className="row">
        <h2>
          <SlidersHorizontal />내 조건
        </h2>
        <Button variant="ghost" size="sm" onClick={edit}>
          상세 수정
        </Button>
      </div>
      <Weekdays schedule={input.schedule} change={change} short configured={configured} />
      <RouteButton quick targets={targets} />
      {involved.length > 0 && dorm && (
        <>
          <div className="rule-line" />
          <div className="substack">
            <strong className="icon-text">
              <Award />
              수경재 장학금
            </strong>
            <div className="actions">
              {involved.map((t) => {
                const term = dorm.terms[t - 1];
                return (
                  <Toggle
                    key={t}
                    pressed={term.scholarship && term.status !== "excluded"}
                    disabled={term.status === "excluded"}
                    aria-label={t + "학기 장학금"}
                    onClick={() =>
                      change((w) => {
                        w.input.dorm!.terms[t - 1].scholarship = !term.scholarship;
                        if (w.decisions?.[t]) delete w.decisions[t].scholarship;
                      })
                    }
                  >
                    {term.scholarship && term.status !== "excluded" && <Check />}
                    {t}학기
                  </Toggle>
                );
              })}
            </div>
            <small>만기 퇴사 등 수령 조건 충족 가정 · 2학기 금액 추정</small>
            <div className="fields quick-status">
              {involved.map((t) => (
                <Select<DormTerm["status"]>
                  key={t}
                  label={t + "학기 입사"}
                  options={statusChoices}
                  value={dorm.terms[t - 1].status}
                  onValue={(status) =>
                    change((w) => {
                      w.input.dorm!.terms[t - 1].status = status;
                    })
                  }
                />
              ))}
            </div>
          </div>
        </>
      )}
      <div className="rule-line" />
      <div className="substack">
        <Button onClick={showBoard} aria-haspopup="dialog">
          <House />
          최근 자취방 보기
        </Button>
        <Button variant="outline" onClick={explore}>
          <MapPinned />
          자취 지역 찾기
        </Button>
        <Button variant="outline" onClick={add}>
          <Plus />
          자취방 직접 입력
        </Button>
      </div>
    </section>
  );
}
function RowBadge({ row }: { row: CostRow }) {
  const [one, two] = row.terms;
  const icon = one.kind !== two.kind ? "mix" : one.kind;
  const Icon =
    icon === "home" ? BusFront : icon === "dorm" ? Landmark : icon === "rent" ? House : Route;
  return (
    <i className={"kind-icon " + icon}>
      <Icon />
    </i>
  );
}
export function Results({
  decision,
  input,
  areas,
  calculation,
  chosen,
  setScenario,
  pair,
  setPair,
  termPair,
  setTermPair,
  planning,
  preferences,
  filtered,
  loading,
  error,
  ...actions
}: Props) {
  const { days, base, alternatives, common } = calculation;
  const scenario = chosen?.selectedTerms.join("-") ?? "";
  const result = chosen?.comparison ?? base;
  const { rows, cheapestIds, fastestIds, dormGraph } = result;
  const { lead, highlight, gap } = summary(result, input, areas);
  const name = (row: CostRow) => rowName(row, input, areas);
  const pending = alternatives.map((a) => a.selectedTerms);
  const { schedule } = input;
  const awards = input.dorm?.terms.filter(
    (term, i) => term.scholarship && rows.some((r) => r.terms[i].kind === "dorm"),
  ).length;
  const choiceLabel = (terms: number[]) =>
    pending.length === 3
      ? !terms.length
        ? "모두 미선발"
        : terms.length === 2
          ? "모두 선발"
          : terms[0] + "학기만 선발"
      : pending[0]?.[0] + "학기 " + (terms.length ? "선발" : "미선발");
  const differingCosts = Array.from(
    new Set(
      rows
        .flatMap((r) => r.lines.map((l) => l.item))
        .filter((l) => l.startsWith("extra/") || l === "visits" || l === "dormVisits"),
    ),
  ).filter((key) => rows.some((r) => !r.lines.some((l) => l.item === key)));
  const waiting = result.omitted.some((o) => o.reason === "noData");
  const partial = waiting || rows.some((row) => row.annualKrw === null);
  const showGraphFallback =
    !dormGraph &&
    ((rows.some((r) => r.terms.some((l) => l.kind === "dorm")) &&
      rows.some((r) => r.terms.some((l) => l.kind === "home"))) ||
      rows.some(
        (r) => new Set(r.terms.map((l) => (l.kind === "rent" ? l.roomId : l.kind))).size > 1,
      ));
  return (
    <main className="wrap workspace results">
      <div className="headline">
        <div aria-live="polite" aria-atomic="true">
          <div className="summary-kicker">
            2027학년도 · 입력한 항목 기준{scenario && " · 선발 가정"}
            {partial &&
              (waiting && loading ? " · 월세 자료 확인 중" : " · 비용 확인한 계획만 비교")}
          </div>
          <h1>
            {lead} <em>{highlight}</em>
          </h1>
          <p>
            {schedule.secondWeekdays ? "학기별 시간표" : dayRange(schedule.weekdays)} {days}일 등교
            {!!awards && " · " + (awards === 2 ? "두 학기" : "한 학기") + " 장학금 수령 가정"}
          </p>
          {gap !== null && cheapestIds.length <= 2 && (
            <div className="headline-costs">
              {rows.slice(0, 2).map((row) => (
                <span key={row.id}>
                  {name(row)} <strong>{shortWon(row.annualKrw)}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
        <svg aria-hidden="true" viewBox="0 0 185 91" className="shuttle">
          <path
            d="M5 38h24m-11 14h12M2 61h10"
            stroke="#6fc1ae"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <g transform="translate(38 14)">
            <Shuttle />
          </g>
        </svg>
      </div>
      {error && (
        <p className="warn" role="alert">
          수정 중 · {error} 마지막으로 확인한 조건을 표시하고 있어요.
        </p>
      )}
      {rows.some((r) => r.terms.some((l) => l.kind === "rent")) && (
        <StudyLinks
          multiple={rows.filter((r) => r.terms.some((l) => l.kind === "rent")).length >= 2}
        />
      )}
      {partial && (
        <MissingRoomCosts input={input} rows={rows} areas={areas} change={actions.change} />
      )}
      {alternatives.length > 0 && (
        <section className="card stack">
          <div className="row">
            <h2>수경재 선발 결과별 가정</h2>
            <Button size="sm" variant="ghost" onClick={actions.editFallback}>
              대안 수정
            </Button>
          </div>
          <div className="scenario-list">
            {[{ selectedTerms: [], comparison: base }, ...alternatives].map(
              ({ selectedTerms, comparison }) => {
                const id = selectedTerms.join("-");
                const plans = input.plans.filter((p) =>
                  p.terms.some(
                    (l, i) => l.kind === "dorm" && input.dorm?.terms[i].status === "pending",
                  ),
                );
                return (
                  <Toggle key={id} pressed={scenario === id} onClick={() => setScenario(id)}>
                    <span>{choiceLabel(selectedTerms)}</span>
                    {plans.map((plan) => {
                      const equivalent = comparison.omitted.find(
                        (o) => o.id === plan.id,
                      )?.equivalentId;
                      const estimate = comparison.rows.find(
                        (r) => r.id === (equivalent ?? plan.id),
                      );
                      return (
                        <strong key={plan.id}>
                          {plans.length > 1 && rowName(plan, input, areas) + " · "}
                          {estimate ? shortWon(estimate.annualKrw) : "비교 제외"}
                        </strong>
                      );
                    })}
                  </Toggle>
                );
              },
            )}
          </div>
        </section>
      )}
      {decision}
      <div className="result-layout">
        <QuickConditions input={input} rows={rows} areas={areas} {...actions} />
        <div className="stack result-main">
          <section className="card cost-table">
            <div className="table-heading">
              <h2>
                <Wallet />
                연간 비교
              </h2>
              <small>
                비용 확인 {rows.filter((r) => r.annualKrw !== null).length}/{rows.length} · 시간
                확인 {rows.filter((r) => r.annualMin !== null).length}/{rows.length}
              </small>
            </div>
            <div className="cost-cols head">
              <span>거주 계획</span>
              <span>연간 비용</span>
              <span>입주 잔액</span>
              <span>등하교</span>
              <span />
            </div>
            {rows.map((row) => {
              const best = cheapestIds.includes(row.id),
                fast = fastestIds.includes(row.id);
              return (
                <details className={cn("cost-row", best && "best")} key={row.id} data-plan={row.id}>
                  <summary className="cost-cols">
                    <span className="place">
                      <RowBadge row={row} />
                      <span>
                        <strong>{name(row)}</strong>
                        {row.terms.some(
                          (leg) =>
                            leg.kind === "rent" &&
                            input.rent.choices.some((r) => r.id === leg.roomId && r.notice),
                        ) && <small>공공임대 가정</small>}
                        {row.terms.some(
                          (leg) =>
                            leg.kind === "rent" &&
                            input.rent.choices.some((r) => r.id === leg.roomId && r.post),
                        ) && <small>학교 게시글 참고</small>}
                        {row.terms.some(
                          (leg) =>
                            leg.kind === "rent" &&
                            input.rent.choices.some((r) => r.id === leg.roomId && r.sharing),
                        ) && <small>공동 자취 · 내 몫</small>}
                        {!!row.mobility?.estimatedRides && (
                          <small>예상 셔틀 {row.mobility.estimatedRides}회</small>
                        )}
                        {best && (
                          <small>
                            <Coins />
                            {cheapestIds.length > 1 ? "공동 최저" : "최저 비용"}
                          </small>
                        )}
                        {fast && (
                          <small>
                            <Clock3 />
                            {fastestIds.length > 1 ? "공동 최단" : "최단 시간"}
                          </small>
                        )}
                      </span>
                    </span>
                    <strong className={cn("total", row.annualKrw === null && "pending-text")}>
                      {row.annualKrw === null ? missing(row.lines) : shortWon(row.annualKrw)}
                    </strong>
                    <span className="entry">
                      <small>입주 잔액 </small>
                      {shortWon(row.upfrontKrw)}
                    </span>
                    <span className={cn("time", row.annualMin === null && "muted")}>
                      <small>등하교 </small>
                      {duration(row.annualMin)}
                    </span>
                    <ChevronDown className="expand" />
                    <span className="sr-only">내역 보기</span>
                  </summary>
                  <RowDetails
                    row={row}
                    result={result}
                    filtered={filtered}
                    input={input}
                    areas={areas}
                    {...actions}
                  />
                </details>
              );
            })}
            {result.omitted.map(({ id, reason, roomId }) => {
              const p = input.plans.find((plan) => plan.id === id)!;
              const room = input.rent.choices.find((r) => r.id === roomId);
              const terms = resolvePlan(input, p, chosen?.selectedTerms ?? []);
              const label =
                reason === "pending" || reason === "dormExcluded"
                  ? rowName(p, input, areas)
                  : rowName({ terms }, input, areas);
              return (
                <div key={id} className="omitted" data-plan={id}>
                  <span>
                    {label} ·{" "}
                    {room &&
                      label !== roomLabel(room, areas, input.rent.choices) &&
                      roomLabel(room, areas, input.rent.choices) + " "}
                    {loading && reason === "noData" ? "자료 확인 중" : omittedText[reason]}
                  </span>
                  <div className="flex flex-wrap">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={room ? actions.explore : actions.edit}
                    >
                      {room ? "검색 조건" : "조건 수정"}
                    </Button>
                    {room && (
                      <Button variant="ghost" size="sm" onClick={() => actions.removeRoom(room)}>
                        삭제
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
            {rows.length === 0 && (
              <p className="p-5">조건을 수정하거나 비교할 방을 추가해 주세요.</p>
            )}
            <div className="table-tip">
              {!!gap && (
                <p>
                  {name(rows[0])}에 연 {spokenWon(gap)}이 더 들면 동률이에요.
                </p>
              )}
              {fastestIds.length > 0 && (
                <p>
                  시간을 확인한 곳 중{" "}
                  {particle(
                    rows
                      .filter((r) => fastestIds.includes(r.id))
                      .map(name)
                      .join(" · "),
                  )}{" "}
                  가장 빨라요.
                </p>
              )}
              <small>행을 열어 비용 내역을 보거나 왕복비와 시간을 수정할 수 있어요.</small>
              {differingCosts.length > 0 && (
                <small>일부 계획에만 반영 · {differingCosts.map(lineLabel).join(", ")}</small>
              )}
            </div>
          </section>
          {!!common.length && (
            <section className="card stack">
              <h2>공통 부담 · {won(sum(common.map((b) => b.krw)))}</h2>
              <p>모든 계획에 남는 비용이에요. 각 행을 열면 이 금액을 포함한 총액을 볼 수 있어요.</p>
              {common.map((b, i) => (
                <div key={i} className="row">
                  <span>
                    {b.label}{" "}
                    {b.roomId &&
                      roomLabel(
                        input.rent.choices.find((r) => r.id === b.roomId),
                        areas,
                        input.rent.choices,
                      )}{" "}
                    {b.ym}
                  </span>
                  <strong>{won(b.krw)}</strong>
                </div>
              ))}
            </section>
          )}
          <PlanningTools
            openRoom={actions.openRoom}
            add={actions.add}
            areas={areas}
            filtered={filtered}
            planning={planning}
            input={input}
            result={result}
            name={name}
            showPublic={actions.showPublic}
          />
          {rows.length > 0 && (
            <Analysis
              rows={rows}
              name={name}
              preferences={preferences}
              common={sum(common.map((b) => b.krw))}
            />
          )}
          {dormGraph && <GraphPanel graph={dormGraph} days={days} />}
          {showGraphFallback && (
            <TermPanel rows={rows} name={name} selection={termPair} setSelection={setTermPair} />
          )}
        </div>
        <div className="pair-wrap">
          <PairPanel
            result={result}
            name={name}
            explore={actions.explore}
            selection={pair}
            select={setPair}
          />
        </div>
      </div>
      <div className="footer-actions">
        <Button variant="ghost" onClick={actions.info}>
          <BookOpen />
          계산 기준과 자료
        </Button>
      </div>
    </main>
  );
}
