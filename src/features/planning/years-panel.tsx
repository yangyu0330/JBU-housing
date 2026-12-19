import { useState } from "react";
import { Toggle } from "@/components/ui/button";
import { Fold, Numeric, Select } from "@/components/ui/fields";
import { rules } from "@/config";
import {
  projectTrack,
  compareTracks,
  repeatPlan,
  type Track,
  type YearChoice,
} from "@/domain/projection";
import type { Comparison, ComparisonInput } from "@/domain/types";
import { shortWon, won } from "@/lib/format";
import { planOptions, type PlanList, type Tracks } from "./state";

type Props = Pick<PlanList, "name"> & {
  input: ComparisonInput;
  result: Comparison;
  tracks: Tracks;
  update: (tracks: Tracks) => void;
};
function totals({ input, result, tracks }: Props) {
  try {
    const A = projectTrack(input, result, tracks.A);
    const B = projectTrack(input, result, tracks.B);
    return { A, B, difference: compareTracks(A, B) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export function YearsPanel(props: Props) {
  const { input, result, tracks, update, name } = props;
  const [tab, setTab] = useState<keyof Tracks>("A");
  const [annual, setAnnual] = useState(false);
  const { rows } = result;
  const track = tracks[tab];
  const summary = totals(props);
  const selected = summary[tab];
  const delta = summary.difference;
  const same = track.every(
    (y) => y.planId === track[0].planId && !y.adjustment && (!y.once || y.once === "auto"),
  )
    ? track[0].planId
    : "";
  const setTrack = (next: Track) => update({ ...tracks, [tab]: next });
  function patch(i: number, v: Partial<YearChoice>) {
    const next = structuredClone(track);
    next[i] = { ...next[i], ...v };
    setTrack(next);
  }
  return (
    <div className="stack plan-inputs">
      <p>
        학년별로 살 곳을 바꿔 두 가지 계획을 비교해 보세요. 첫해에는 지금의 연간 비교비용을 써요.
      </p>
      <p className="warn plan-edit-warning" role="status">
        수정 중 · 잘못 입력한 조정액은 마지막으로 확인한 값으로 계산해요.
      </p>
      {summary.error && (
        <p role="alert" className="error">
          {summary.error}
        </p>
      )}
      {summary.A && (
        <div className="substack">
          <div className="plan-highlight" aria-live="polite">
            <span>
              {rules.year}~{rules.year + 3}학년도 · 4년 합계
            </span>
            <strong>
              {delta == null
                ? "미정인 연도 확인 필요"
                : delta === 0
                  ? "두 안의 지출이 같아요"
                  : (delta > 0 ? "A" : "B") + "안이 " + shortWon(Math.abs(delta)) + " 저렴해요"}
            </strong>
            <span>
              A안 {won(summary.A.totalKrw)} · B안 {won(summary.B.totalKrw)}
            </span>
          </div>
          <div className="actions">
            <Toggle size="sm" pressed={!annual} onClick={() => setAnnual(false)}>
              누적
            </Toggle>
            <Toggle size="sm" pressed={annual} onClick={() => setAnnual(true)}>
              학년도별
            </Toggle>
          </div>
          <table className="projection-table">
            <caption className="sr-only">{annual ? "학년별 지출" : "학년별 누적 지출"}</caption>
            <thead>
              <tr>
                <th scope="col">학년도</th>
                <th scope="col">A안</th>
                <th scope="col">B안</th>
              </tr>
            </thead>
            <tbody>
              {summary.A.years.map((_, i) => (
                <tr key={i}>
                  <th scope="row">{rules.year + i}</th>
                  {(["A", "B"] as const).map((key) => {
                    const y = summary[key].years[i];
                    const source = rows.find((r) => r.id === y.planId);
                    return (
                      <td key={key}>
                        <small>{source ? name(source) : "계획 확인"}</small>
                        {won(annual ? y.annualKrw : y.cumulativeKrw)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {(["A", "B"] as const).map(
            (k) =>
              summary[k].remainingMonths > 0 && (
                <small key={k}>
                  {k}안 · 4년 이후 잔여 월세·관리비 {summary[k].remainingMonths}회{" "}
                  {won(summary[k].remainingKrw)} 별도
                </small>
              ),
          )}
        </div>
      )}
      <div className="actions">
        {(["A", "B"] as const).map((key) => (
          <Toggle key={key} pressed={tab === key} onClick={() => setTab(key)}>
            {key}안 편집
          </Toggle>
        ))}
      </div>
      <div key={tab} className="stack">
        <Select
          label={tab + "안 4년 일괄 선택"}
          value={rows.some((r) => r.id === same) ? same : ""}
          options={[["", "학년별 선택"], ...rows.map((r) => [r.id, name(r)] as const)]}
          onValue={(id) => {
            if (id) setTrack(repeatPlan(id));
          }}
        />
        <small>일괄 선택하면 이 안의 연도별 조정액도 초기화돼요.</small>
        {track.map((year, i) => {
          const y = selected?.years[i];
          const label = tab + "안 " + (rules.year + i) + "학년도";
          const adj = year.adjustment;
          return (
            <section key={i} className="inset substack">
              <Select
                label={label}
                options={planOptions({ rows, name }, year.planId)}
                value={year.planId}
                onValue={(planId) => patch(i, { planId })}
              />
              <div className="row wrap-row">
                <strong>연간 {won(y?.annualKrw ?? null)}</strong>
                {y && y.committedMonths > 0 && <small>이어지는 계약 {y.committedMonths}회</small>}
              </div>
              {y && y.carryKrw !== 0 && (
                <p className="warn">이전 방에 남은 부담 {won(y.carryKrw)} 포함</p>
              )}
              {!rows.some((r) => r.id === year.planId) && (
                <small className="error">제외된 계획이에요. 다른 계획을 골라 주세요.</small>
              )}
              <Fold
                title={i === 0 ? "첫해 비용 내역" : "비용 내역과 조정"}
                subtitle={adj && won(adj.krw)}
              >
                {y && (
                  <div className="substack">
                    <p>
                      월세·관리비·이자 {won(y.housingKrw)}
                      <br />
                      일회성 {won(y.oneTimeKrw)} · 나머지 비용 {won(y.otherKrw)}
                    </p>
                    {y.projectedMonths > 0 && (
                      <small>현재 납부 패턴으로 가정한 청구 {y.projectedMonths}회</small>
                    )}
                  </div>
                )}
                {i > 0 && (
                  <>
                    <Select
                      label="일회성 지출·절감"
                      ariaLabel={label + " 일회성"}
                      value={year.once ?? "auto"}
                      options={[
                        ["auto", "방·계획을 바꿀 때만"],
                        ["include", "포함"],
                        ["exclude", "제외"],
                      ]}
                      onValue={(once) => patch(i, { once })}
                    />
                    <Select
                      label="생활비·장학금 등 변동"
                      ariaLabel={label + " 변동"}
                      value={adj?.kind ?? "none"}
                      options={[
                        ["none", "조정 없음"],
                        ["add", "추가 지출"],
                        ["save", "절감"],
                      ]}
                      onValue={(kind) =>
                        patch(i, {
                          adjustment: kind === "none" ? undefined : { kind, krw: adj?.krw ?? null },
                        })
                      }
                    />
                    {adj && (
                      <Numeric
                        label="연간 조정 금액"
                        ariaLabel={label + " 조정 금액"}
                        value={adj.krw}
                        onValue={(krw) => patch(i, { adjustment: { ...adj, krw } })}
                      />
                    )}
                  </>
                )}
              </Fold>
            </section>
          );
        })}
      </div>
      <Fold title="4년 계산 가정">
        <p>
          미래의 학사일정과 임대료는 미정이에요. 지금 선택한 시나리오의 등교 일수·장학금·경로·비용을
          매년 같은 조건으로 가정해요. 달라지는 비용은 학년별로 조정하세요.
        </p>
        <p>
          이사비·개강 전 지출·1회 항목은 첫해와 해당 방 또는 계획이 바뀌는 해에만 반영해요. 반환
          보증금, 자기자본 기회비용, 공통 부담과 아르바이트 소득은 제외해요.
        </p>
        <p>
          방을 처음 고른 해에 계약이 시작된다고 봐요. 그 계약에 남은 청구는 이사를 해도 한 번씩
          내고, 계속 살면 계약 종료 후 현재 청구 패턴을 반복해요. 대출도 같은 원금과 금리, 적용 월을
          가정해요.
        </p>
        {!!input.common?.length && (
          <p>
            공통 부담과 연결한 달은 납부 패턴을 반복할 때도 빼요. 원래 계약에 남은 청구와 보증금
            대출이자는 그대로 반영해요.
          </p>
        )}
      </Fold>
    </div>
  );
}
