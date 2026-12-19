import { useState } from "react";
import { BusFront, Clock3, SlidersHorizontal } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Fold, Numeric, Select } from "@/components/ui/fields";
import { sum } from "@/domain/amounts";
import { type Mobility, type RouteCriteria, satisfies, timeRanking } from "@/domain/mobility";
import type { CostRow } from "@/domain/types";
import { dayLabels, duration, won } from "@/lib/format";

const initial: RouteCriteria = { maxMin: null, weekdays: [], direction: "both" };
export function usePreferences() {
  const [criteria, setCriteria] = useState(initial);
  const [hourly, setHourly] = useState<number | null>(null);
  return {
    criteria,
    setCriteria,
    hourly,
    setHourly,
    reset: () => {
      setCriteria(initial);
      setHourly(null);
    },
  };
}
export type Preferences = ReturnType<typeof usePreferences>;
type Props = { rows: CostRow[]; name: (row: CostRow) => string; preferences: Preferences };

function difference(n: number | null, verb: string) {
  return n === null
    ? "차액 미정"
    : won(Math.abs(n)) + " " + (n < 0 ? (verb === "절약" ? "추가" : "절약") : verb);
}
export function MobilityDetails({ data }: { data: Mobility }) {
  const {
    rides,
    estimatedRides,
    days,
    resolvedDays,
    fallbacks,
    missed,
    fallbackKrw,
    savedKrw,
    missedExtraKrw,
  } = data;
  return (
    <div className="substack mobility-detail">
      <div className="row wrap-row">
        <strong>
          편도별 계산 {resolvedDays}/{days}일
        </strong>
        <span>최대 편도 {data.unknownTime ? "미확인" : duration(data.longestMin)}</span>
      </div>
      {(rides > 0 || fallbacks > 0) && (
        <>
          <p>
            셔틀 {rides}회 · 예상 {estimatedRides}회 · 공지 기준 {rides - estimatedRides}회
          </p>
          {rides > 0 && <p>탑승 구간의 일반 교통비 대비 {difference(savedKrw, "절약")}</p>}
          {fallbacks > 0 && (
            <p>
              대체 경로 {fallbacks}회 · 운임 합계 {won(fallbackKrw)}
            </p>
          )}
          {missed > 0 && (
            <p>
              수업·이동 시각이 맞지 않은 {missed}회 · 놓친 편 대비{" "}
              {difference(missedExtraKrw, "추가")}
            </p>
          )}
          <div className="weekday-table">
            {Object.entries(data.weekdays).map(([n, w]) => (
              <div key={n}>
                <strong>{dayLabels[Number(n) - 1]}요일</strong>
                <span>
                  {w.days}일 중 등교 {w.toSchool}회 · 하교 {w.fromSchool}회
                  {w.estimates > 0 ? " (예상 포함)" : ""}
                </span>
              </div>
            ))}
          </div>
          <small>
            셔틀과 대체 교통비는 이미 연간 비용에 반영돼요. 직접 입력한 예상편은 실제 운행·좌석을
            보장하지 않아요.
          </small>
        </>
      )}
    </div>
  );
}

export function CandidateFilters({ rows, name, preferences }: Props) {
  const { criteria, setCriteria } = preferences;
  const results = rows.map((row) => ({ row, status: satisfies(row.mobility, criteria) }));
  const matches = results.filter((x) => x.status === "match");
  const unknown = results.filter((x) => x.status === "unknown");
  const excluded = results.length - matches.length - unknown.length;
  const active = criteria.maxMin !== null || criteria.weekdays.length > 0;
  function patch(partial: Partial<RouteCriteria>) {
    setCriteria({ ...criteria, ...partial });
  }
  return (
    <div className="substack route-filter">
      <div className="fields">
        <Numeric
          label="최대 편도시간"
          value={criteria.maxMin}
          unit="min"
          placeholder="제한 없음"
          onValue={(maxMin) => patch({ maxMin })}
        />
        <Select<RouteCriteria["direction"]>
          label="셔틀 이용 방향"
          value={criteria.direction}
          options={[
            ["both", "등교와 하교 모두"],
            ["toSchool", "등교"],
            ["fromSchool", "하교"],
          ]}
          onValue={(direction) => patch({ direction })}
        />
      </div>
      <fieldset className="substack">
        <legend>셔틀 이용 가능 요일</legend>
        <div className="weekday-picks">
          {dayLabels.map((label, i) => {
            const chosen = criteria.weekdays.includes(i + 1);
            return (
              <Toggle
                key={label}
                size="sm"
                aria-label={"셔틀 " + label + "요일"}
                pressed={chosen}
                onClick={() =>
                  patch({
                    weekdays: chosen
                      ? criteria.weekdays.filter((n) => n !== i + 1)
                      : [...criteria.weekdays, i + 1],
                  })
                }
              >
                {label}
              </Toggle>
            );
          })}
        </div>
      </fieldset>
      <small>
        선택한 모든 요일의 실제 등교일마다 탑승할 수 있어야 해요. 예상편도 포함해요. 등교하지 않는
        요일과 편도 정보가 없는 조건은 미확인으로 남아요.
      </small>
      <div aria-live="polite" className="substack">
        {active && (
          <div className="row wrap-row">
            <strong>
              충족 {matches.length}개 · 미확인 {unknown.length}개 · 제외 {excluded}개
            </strong>
            <Button variant="ghost" size="sm" onClick={() => setCriteria(initial)}>
              경로 조건 초기화
            </Button>
          </div>
        )}
        {matches.map(({ row }) => (
          <div className="route-match" key={row.id}>
            <strong>{name(row)}</strong>
            <span>
              최대 편도{" "}
              {row.mobility?.unknownTime ? "미확인" : duration(row.mobility?.longestMin ?? null)}
              {row.mobility?.rides
                ? " · 셔틀 " +
                  row.mobility.rides +
                  "회" +
                  (row.mobility.estimatedRides ? " (예상 포함)" : "")
                : ""}
            </span>
          </div>
        ))}
        {!matches.length && (
          <small>조건에 맞는 계획이 없어요. 경로를 입력하거나 조건을 조정해 보세요.</small>
        )}
        {unknown.length > 0 && (
          <small>미확인 · {unknown.map(({ row }) => name(row)).join(", ")}</small>
        )}
      </div>
      <small>
        지정한 경로로 후보를 추려 봅니다. 과거 계약 건수와 전체 비용·시간 순위는 그대로 유지해요.
      </small>
    </div>
  );
}

function TimeValue({ rows, name, preferences, common }: { common: number | null } & Props) {
  const { hourly, setHourly } = preferences;
  let scores: ReturnType<typeof timeRanking> = [];
  let problem = "";
  if (hourly !== null) {
    try {
      scores = timeRanking(
        rows.map((r) => ({ ...r, annualKrw: sum([r.annualKrw, common]) })),
        hourly,
      );
    } catch {
      problem = "환산액이 너무 커요. 시간당 가치와 비용을 확인해 주세요.";
    }
  }
  return (
    <div className="substack time-value">
      <Numeric
        label="내 시간 1시간의 가치"
        placeholder="예) 10000"
        value={hourly}
        onValue={setHourly}
      />
      <small>
        연간 현금지출에 이동시간 × 시간당 가치를 더한 환산액이에요. 공통 부담을 포함하며 실제
        납부액이나 이동시간 순위는 바뀌지 않아요.
      </small>
      {problem ? (
        <p role="alert" className="error">
          {problem}
        </p>
      ) : (
        hourly !== null && (
          <div aria-live="polite" className="substack">
            {scores.map(({ id, rank, adjustedKrw }) => {
              const row = rows.find((r) => r.id === id)!;
              const cash = sum([row.annualKrw, common])!;
              return (
                <div className="time-score substack" key={id}>
                  <div className="row wrap-row">
                    <strong>
                      {scores.length > 1 ? rank + "위 · " : ""}
                      {name(row)}
                    </strong>
                    <b>{won(adjustedKrw)}</b>
                  </div>
                  <small>
                    현금 {won(cash)} + 시간 환산 {won(adjustedKrw - cash)} ·{" "}
                    {duration(row.annualMin)}
                  </small>
                </div>
              );
            })}
            {scores.length < rows.length && (
              <small>
                비용이나 시간이 미정인 {rows.length - scores.length}개 계획은 제외했어요.
              </small>
            )}
            {scores.length === 1 && (
              <small>비용과 시간이 모두 확인된 계획이 두 개 이상일 때 순위를 보여줘요.</small>
            )}
          </div>
        )
      )}
    </div>
  );
}

export function Analysis(props: Props & { common: number | null }) {
  const { rows, name, preferences } = props;
  const active = rows.filter((r) => r.mobility?.resolvedDays);
  const { criteria, hourly } = preferences;
  return (
    <section className="card stack route-analysis">
      <h2>
        <Clock3 />
        시간 가치와 이동 조건
      </h2>
      {active.map((r) => (
        <Fold
          key={r.id}
          title={
            <>
              <BusFront />
              {name(r)} 이동 내역
            </>
          }
          subtitle={r.mobility!.rides ? "셔틀 " + r.mobility!.rides + "회" : undefined}
        >
          <MobilityDetails data={r.mobility!} />
        </Fold>
      ))}
      <Fold
        title="시간 가치 반영하기"
        subtitle={hourly !== null ? "시간당 " + won(hourly) : "선택"}
      >
        <TimeValue {...props} />
      </Fold>
      <Fold
        title={
          <>
            <SlidersHorizontal />
            편도시간·셔틀로 후보 찾기
          </>
        }
        subtitle={criteria.maxMin !== null || criteria.weekdays.length ? "조건 적용" : undefined}
      >
        <CandidateFilters {...props} />
      </Fold>
    </section>
  );
}
