import dynamic from "next/dynamic";
import { Component, type ReactNode } from "react";
import { ArrowLeftRight, ChartNoAxesCombined, ChevronDown, MapPin } from "lucide-react";
import { Select } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { compareRentals } from "@/domain/compare";
import type { Comparison, CostRow, DormGraph } from "@/domain/types";
import { duration, particle, shortWon, spokenWon, won } from "@/lib/format";
import type { Pair } from "./model";

const Graph = dynamic(() => import("./graph"), {
  ssr: false,
  loading: () => <div className="chart pending">그래프를 준비하고 있어요.</div>,
});
class GraphFallback extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p className="muted">아래 수치표에서 같은 결과를 확인할 수 있어요.</p>
    ) : (
      this.props.children
    );
  }
}

function boundary(graph: DormGraph) {
  if (graph.flatWinner)
    return graph.flatWinner === "tie"
      ? "어느 날이든 비용이 같아요."
      : (graph.flatWinner === "dorm" ? "수경재가" : "통학이") + " 등교일과 관계없이 저렴해요.";
  return (
    (graph.equalDay ? graph.equalDay + "일이면 비용이 같아요. " : "") +
    (graph.cheaperFrom
      ? graph.cheaperFrom + "일부터 수경재가 저렴해요."
      : graph.points.length + "일 안에 수경재가 더 저렴해지는 날은 없어요.")
  );
}
export function GraphPanel({ graph, days }: { graph: DormGraph; days: number }) {
  const now = graph.points[days - 1];
  return (
    <section className="card stack graph-card">
      <h2>
        <ChartNoAxesCombined />
        통학과 수경재, 언제 바뀔까?
      </h2>
      <p className="accent font-bold">{boundary(graph)}</p>
      <div className="legend">
        <strong>현재 {days}일</strong>
        <span>통학 {shortWon(now.homeKrw)}</span>
        <span>수경재 {shortWon(now.dormKrw)}</span>
      </div>
      <GraphFallback>
        <Graph graph={graph} days={days} />
      </GraphFallback>
      <details className="graph-data">
        <summary>
          등교일별 수치표 <ChevronDown />
        </summary>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="등교일별 수치표">
          <table>
            <thead>
              <tr>
                <th>등교일</th>
                <th>통학</th>
                <th>수경재</th>
              </tr>
            </thead>
            <tbody>
              {graph.points.map((d) => (
                <tr key={d.days} aria-current={d.days === days ? "true" : undefined}>
                  <th>{d.days}일</th>
                  <td>{won(d.homeKrw)}</td>
                  <td>{won(d.dormKrw)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
export function TermPanel({
  rows,
  name,
  selection,
  setSelection,
}: {
  rows: CostRow[];
  name: (r: CostRow) => string;
  selection?: Pair;
  setSelection: (pair: Pair) => void;
}) {
  const home = rows.find((r) => r.terms.every((l) => l.kind === "home"));
  const dorm = rows.find((r) => r.terms.every((l) => l.kind === "dorm"));
  const a = rows.find((r) => r.id === selection?.[0]) ?? home ?? rows[0];
  const b =
    rows.find((r) => r.id === selection?.[1] && r !== a) ??
    (dorm !== a ? dorm : undefined) ??
    rows.find((r) => r !== a);
  const options = rows.map((r) => [r.id, name(r)] as const);
  function line(title: string, amount: (row: CostRow) => number | null) {
    const left = amount(a),
      right = b ? amount(b) : null;
    const delta = left === null || right === null ? null : left - right;
    return (
      <div className="term-amount">
        <strong>{title}</strong>
        <span>{shortWon(left)}</span>
        {b && <span>{shortWon(right)}</span>}
        {b && (
          <small>
            {delta === null
              ? "금액 확인 필요"
              : delta === 0
                ? "비용이 같아요"
                : particle(name(delta < 0 ? a : b)) + " " + shortWon(Math.abs(delta)) + " 저렴해요"}
          </small>
        )}
      </div>
    );
  }
  return (
    <section className="card stack">
      <h2>
        <ChartNoAxesCombined />
        현재 시간표의 학기별 비용
      </h2>
      <p className="muted">
        본가 통학과 수경재를 두 학기 내내 각각 이용하고 하루 비용이 일정할 때만 역전일을 계산해요.
      </p>
      {b && rows.length > 2 && (
        <div className="fields">
          <Select
            label="첫 번째 계획"
            value={a.id}
            options={options}
            onValue={(value) => setSelection([value, value === b.id ? a.id : b.id])}
          />
          <Select
            label="두 번째 계획"
            value={b.id}
            options={options}
            onValue={(value) => setSelection([value === a.id ? b.id : a.id, value])}
          />
        </div>
      )}
      <div className="term-breakdown">
        <div className="term-amount">
          <strong>구분</strong>
          <strong>{name(a)}</strong>
          {b && <strong>{name(b)}</strong>}
        </div>
        {line("1학기", (r) => r.timing.termsKrw[0])}
        {line("2학기", (r) => r.timing.termsKrw[1])}
        {line("기타", (r) => r.timing.otherKrw)}
        {line("연간", (r) => r.annualKrw)}
      </div>
      <small>
        월별 비용은 청구월 기준으로 1학기(3~6월)와 2학기(8~12월)에 나눴어요. 그 밖의 달과 시점이
        정해지지 않은 연간 비용은 기타에 표시해요.
      </small>
    </section>
  );
}
export function PairPanel({
  result,
  name,
  explore,
  selection,
  select,
}: {
  result: Comparison;
  name: (r: CostRow) => string;
  explore: () => void;
  selection?: Pair;
  select: (pair: Pair) => void;
}) {
  const choices = result.rows.filter((r) => r.terms.some((t) => t.kind === "rent"));
  const [ref, target] = selection ?? [choices[0]?.id ?? "", choices[1]?.id ?? ""];
  const options = choices.map((r) => [r.id, name(r)] as const);
  const pair = compareRentals(result, ref, target);
  const a = choices.find((r) => r.id === ref),
    b = choices.find((r) => r.id === target);
  function content() {
    if (choices.length < 2)
      return (
        <p className="muted">
          자취 계획을 두 개 이상 추가하면 월세 차이와 절약할 수 있는 시간을 비교할 수 있어요.
        </p>
      );
    if (!pair || !a || !b) return <p className="muted">서로 다른 두 계획을 골라 주세요.</p>;
    const {
      annualDeltaKrw: delta,
      monthlyPremiumKrw: premium,
      savedMin,
      krwPerSavedHour: rate,
    } = pair;
    const referenceRent = Object.values(result.ledgers[a.id])[0]?.standardRentKrw;
    const negativeCap = premium !== null && referenceRent !== undefined && premium < -referenceRent;
    return (
      <div className="pair-result stack" aria-live="polite">
        <strong>
          {delta === null
            ? "두 계획의 지출을 확인해 주세요."
            : delta === 0
              ? "두 계획의 연간 비용이 같아요."
              : particle(name(b)) +
                " 연 " +
                spokenWon(Math.abs(delta)) +
                (delta > 0 ? " 더 들어요." : " 저렴해요.")}
        </strong>
        {negativeCap ? (
          <p>
            {particle(name(b), "은", "는")} 월세가 0원이어도 {name(a)}보다 더 비싸요.
          </p>
        ) : (
          premium !== null && (
            <p>
              {name(a)}의 본인 부담 월세를 기준으로 {particle(name(b), "은", "는")}{" "}
              {premium === 0
                ? "같은 월세일 때 비용이 같아요."
                : premium > 0
                  ? "월 " + spokenWon(premium) + "까지 더 낼 수 있어요."
                  : "월 " + spokenWon(-premium) + " 이상 낮아야 해요."}
            </p>
          )
        )}
        <div className="rule-line" />
        <p>
          {savedMin === null
            ? "두 곳의 왕복 시간을 입력하면 시간 차이도 볼 수 있어요."
            : savedMin === 0
              ? "등하교 시간이 같아요."
              : particle(name(b)) +
                " 연 " +
                duration(Math.abs(savedMin)) +
                (savedMin > 0 ? " 빨라요." : " 더 걸려요.")}
        </p>
        {rate !== null && <strong>1시간을 아끼는 데 약 {won(rate)}</strong>}
      </div>
    );
  }
  return (
    <section className="card stack">
      <div className="row wrap-row">
        <h2>
          <ArrowLeftRight />
          자취끼리 비교
        </h2>
        <Button variant="ghost" size="sm" onClick={explore}>
          <MapPin />
          지역 더 보기
        </Button>
      </div>
      {choices.length >= 2 && (
        <div className="pair-picks">
          <Select
            label="기준"
            value={a ? ref : ""}
            options={a ? options : [["", "제외됨 · 다시 선택"], ...options]}
            onValue={(value) => select([value, value === target ? ref : target])}
          />
          <Button
            variant="outline"
            size="icon"
            aria-label="비교 방향 바꾸기"
            disabled={!a || !b}
            onClick={() => select([target, ref])}
          >
            <ArrowLeftRight />
          </Button>
          <Select
            label="비교 대상"
            value={b ? target : ""}
            options={b ? options : [["", "제외됨 · 다시 선택"], ...options]}
            onValue={(value) => select([value === ref ? target : ref, value])}
          />
        </div>
      )}
      {content()}
    </section>
  );
}
