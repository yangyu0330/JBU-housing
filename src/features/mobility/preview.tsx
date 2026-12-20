import { useContext, useMemo, useState } from "react";
import { BusFront, ArrowDown, ArrowUp } from "lucide-react";
import { Select } from "@/components/ui/fields";
import { rules } from "@/config";
import { attendance, terms, weekday, weekdays } from "@/domain/calendar";
import { classTiming, type Journey, journeyDay, type LegResult } from "@/domain/journey";
import { type Direction, directions } from "@/domain/shuttle";
import { matchingOverride } from "@/domain/travel";
import { dateLabel, dayLabels, duration, won } from "@/lib/format";
import { clockTime } from "./class-times";
import { ApplicableDates, ScheduleContext, type Target } from "./route-button";
import { legLabels } from "./shuttle-editor";
import { assessBackup } from "@/domain/shuttle-backup";
import { RideDetail } from "../decision/ride-detail";

const reason = { unknown: "도착 미확인", missed: "시간 불일치", unavailable: "해당 편 없음" };
function DirectionSummary({ direction, leg }: { direction: Direction; leg: LegResult }) {
  const icon = direction === "toSchool" ? <ArrowUp /> : <ArrowDown />;
  return (
    <div className="substack preview-leg">
      <div className="row wrap-row">
        <strong className="icon-text">
          {icon}
          {legLabels[direction]}
        </strong>
        <b>
          {won(leg.fareKrw)} · {duration(leg.durationMin)}
        </b>
      </div>
      {leg.kind === "shuttle" ? (
        <>
          <div className="route-tag">
            <BusFront />
            {leg.ride.trip.stop}역 · {clockTime(leg.ride.trip.departMin)} →{" "}
            {clockTime(leg.ride.arriveMin)} · {leg.ride.basis === "notice" ? "공지" : "예상"}
          </div>
          <small>
            이동 {duration(leg.beforeMin)} + 대기 {duration(leg.ride.waitMin)} + 승차{" "}
            {duration(leg.ride.rideMin)} + 하차 후 {duration(leg.afterMin)}
          </small>
          <small>
            일반 경로 대비{" "}
            {leg.savedKrw === null
              ? "차액 미정"
              : won(Math.abs(leg.savedKrw)) + (leg.savedKrw < 0 ? " 추가" : " 절약")}
          </small>
        </>
      ) : leg.kind === "fallback" ? (
        <>
          <div className="route-tag fallback">{reason[leg.reason]} · 대체 경로</div>
          {leg.reason === "missed" && (
            <small>
              놓친 편 대비{" "}
              {leg.extraKrw === null
                ? "차액 미정"
                : won(Math.abs(leg.extraKrw)) + (leg.extraKrw < 0 ? " 절약" : " 추가")}
            </small>
          )}
        </>
      ) : (
        <small>일반 경로</small>
      )}
    </div>
  );
}
export function usePreviewDates({ when, route, dates: scoped, overrides }: Target) {
  const schedule = useContext(ScheduleContext);
  const applicable = useContext(ApplicableDates);
  const [selected, setSelected] = useState("");
  const range = useMemo(() => {
    const base = { weekdays, add: [], remove: [] };
    let calendar;
    let example = !schedule;
    try {
      calendar = attendance(schedule ?? base, rules);
    } catch {
      calendar = attendance(base, rules);
      example = true;
    }
    example ||= !calendar.days;
    const dates = terms.flatMap((term) =>
      (example ? calendar.byTerm[term - 1].possibleDates : calendar.byTerm[term - 1].dates)
        .filter((d) => !applicable || applicable.includes(d))
        .filter((d) => !scoped || scoped.includes(d))
        .filter((d) => matchingOverride(overrides ?? route.overrides, d, term)?.when === when)
        .map((date) => ({ date, term })),
    );
    return { dates, example, schedule };
  }, [when, schedule, applicable, scoped, overrides, route.overrides]);
  const active = range.dates.find((d) => d.date === selected) ?? range.dates[0];
  return { ...range, active, setSelected };
}
type Range = ReturnType<typeof usePreviewDates>;
export function EndTime({
  journey,
  range,
  compact = false,
}: {
  journey: Journey;
  range: Range;
  compact?: boolean;
}) {
  if (!journey.fromSchool.shuttle || !range.active) return null;
  const { date, term } = range.active;
  const { classes, source, routeEnd, timetableEnd } = classTiming(
    journey,
    date,
    term,
    range.schedule,
  );
  return (
    <small aria-live={compact ? undefined : "polite"}>
      {dateLabel(date)} 수업 종료 <b>{clockTime(classes.lastClassMin) || "미정"}</b> · {source} 기준
      {!compact && timetableEnd !== undefined && timetableEnd !== routeEnd && (
        <span className="block">
          시간표 {clockTime(timetableEnd) || "미정"} · 경로 입력 {clockTime(routeEnd) || "미정"}
        </span>
      )}
    </small>
  );
}
export function Preview({
  journey,
  target,
  range,
  update,
}: {
  journey: Journey;
  target: Target;
  range: Range;
  update: (value: Journey) => void;
}) {
  const { route } = target;
  const { dates, example, active, setSelected } = range;
  if (!active)
    return <aside className="journey-preview">이 경로에 해당하는 등교일이 없어요.</aside>;
  const { date, term } = active;
  const pass = !!(target.passMonths ?? route.pass?.months)?.includes(date.slice(0, 7));
  let result;
  try {
    result = journeyDay(journey, date, term, rules.shuttles, pass, range.schedule);
  } catch {
    return (
      <p className="error" role="alert">
        금액과 시간의 범위를 확인해 주세요.
      </p>
    );
  }
  return (
    <aside className="journey-preview substack">
      <Select
        label={example ? "예시 등교일" : "등교일 미리보기"}
        value={date}
        options={dates.map((d) => [
          d.date,
          d.term + "학기 · " + dateLabel(d.date) + " (" + dayLabels[weekday(d.date) - 1] + ")",
        ])}
        onValue={setSelected}
      />
      <EndTime journey={journey} range={range} />
      {journey.fromSchool.shuttle &&
        (journey.preferRouteEnd ||
          dates.some(({ date, term }) => {
            const windows = range.schedule?.classWindows?.[term];
            return windows?.[date] ?? windows?.[weekday(date)];
          })) && (
          <div className="substack">
            <Select
              label="하교 시각 기준"
              value={journey.preferRouteEnd ? "route" : "schedule"}
              options={[
                ["schedule", "시간표 우선"],
                ["route", "경로 종료 시각 우선"],
              ]}
              onValue={(v) => update({ ...journey, preferRouteEnd: v === "route" })}
            />
            <small>
              이 경로의 모든 등교일에 적용해요. 경로 우선은 요일별 시각, 공통 시각, 시간표 순으로
              사용해요. 원래 시간표는 바뀌지 않아요.
            </small>
          </div>
        )}
      {journey.toSchool.shuttle && (
        <details className="fold">
          <summary>등교 셔틀 한 대를 놓치면?</summary>
          <RideDetail
            key={date}
            value={assessBackup(journey, date, term, rules.shuttles ?? [], range.schedule)}
          />
        </details>
      )}
      {route.pass && (
        <>
          {target.passMonths === null && (
            <small>
              계획마다 이용 월이 다르거나 미정이에요. 여기서는 경로 편집 때 선택한 월을 가정해요.
            </small>
          )}
          <small>{pass ? "정기권 추가 운임 기준" : "일반 운임 기준"} · 월 단가 별도</small>
        </>
      )}
      <div className="substack" aria-live="polite" aria-atomic="true">
        {directions.map((direction) => (
          <DirectionSummary key={direction} leg={result[direction]} direction={direction} />
        ))}
        <div className="preview-total">
          <span>하루 왕복</span>
          <strong>
            {won(result.fareKrw)} · {duration(result.durationMin)}
          </strong>
        </div>
      </div>
      <small>
        이 설정만 적용한 하루예요. 연간 결과는 확정한 등교일과 경로 예외, 정기권 이용 월을 반영해요.
      </small>
    </aside>
  );
}
