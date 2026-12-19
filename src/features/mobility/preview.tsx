import { useContext, useMemo, useState } from "react";
import { BusFront, ArrowDown, ArrowUp } from "lucide-react";
import { Select } from "@/components/ui/fields";
import { rules } from "@/config";
import { attendance, terms, weekday, weekdays } from "@/domain/calendar";
import { type Journey, journeyDay, type LegResult } from "@/domain/journey";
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
  return useMemo(() => {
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
}
export function Preview({
  journey,
  target,
  range,
}: {
  journey: Journey;
  target: Target;
  range: ReturnType<typeof usePreviewDates>;
}) {
  const [selected, setSelected] = useState("");
  const { route } = target;
  const { dates, example } = range;
  const active = dates.find((d) => d.date === selected) ?? dates[0];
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
      {journey.toSchool.shuttle && (
        <details className="fold">
          <summary>등교 셔틀 한 대를 놓치면?</summary>
          <RideDetail
            key={date}
            value={assessBackup(journey, date, term, rules.shuttles ?? [], range.schedule)}
          />
          {range.schedule?.classWindows?.[term]?.[weekday(date)] && (
            <small>선택한 시간표의 수업 시각이 먼저 적용돼요.</small>
          )}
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
