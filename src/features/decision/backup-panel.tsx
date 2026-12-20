import { useState } from "react";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Numeric, Select } from "@/components/ui/fields";
import { rules } from "@/config";
import { notices } from "@/config/shuttles";
import { dayLabels, dateLabel } from "@/lib/format";
import { weekday } from "@/domain/calendar";
import { emptyJourney, type Journey } from "@/domain/journey";
import { resolvePlan } from "@/domain/plans";
import { sourceIssue } from "@/domain/deals";
import { assessBackup, coverage, planDays } from "@/domain/shuttle-backup";
import type { Area, ComparisonInput, Filtered, TermNo } from "@/domain/types";
import { rowName, roomLabel, type Change } from "../compare/model";
import { ScheduleContext, RouteButton, type Target } from "../mobility/route-button";
import { TimeInput, clockTime } from "../mobility/class-times";
import { SourceLink } from "./timeline";
import { RideDetail, statusLabel } from "./ride-detail";

function Replay() {
  const [reach, setReach] = useState<number | null>(500);
  const [walk, setWalk] = useState<number | null>(11);
  const [buffer, setBuffer] = useState<number | null>(0);
  const j = emptyJourney();
  j.classes = {
    ...j.classes,
    firstClassMin: 550,
    reachStopMin: reach,
    bufferMin: buffer,
    walkToClassMin: walk,
  };
  j.toSchool.shuttle = { stop: "삼송", link: { durationMin: 0, fareKrw: 0 }, services: [] };
  return (
    <div className="decision-layout">
      <div className="stack">
        <h3>2026년 2학기 삼송 예시</h3>
        <p>9월 2일 수요일 09:10 · 항공서비스학전공 인농관 C7-0328-4</p>
        <small>
          지난 학기 운행표와 학과 시간표예요. 하차 후 11분은 가정이며 내 계획에 저장되지 않아요.
        </small>
        <TimeInput label="삼송 도착 가능 시각" value={reach} update={setReach} required={false} />
        <div className="fields">
          <Numeric label="하차 후 이동" unit="min" value={walk} onValue={setWalk} max={1440} />
          <Numeric label="희망 여유" unit="min" value={buffer} onValue={setBuffer} max={1440} />
        </div>
        <SourceLink id="shuttle26" />
        <SourceLink id="flight26" />
      </div>
      <RideDetail value={assessBackup(j, "2026-09-02", 2, notices)} />
    </div>
  );
}

type Props = {
  input: ComparisonInput;
  areas: Area[];
  term: TermNo;
  selected: TermNo[];
  filtered: Filtered | null;
  change: Change;
  prefer?: string;
};
export function BackupPanel({ input, term, selected, areas, filtered, change, prefer }: Props) {
  const [replay, setReplay] = useState(false);
  const [estimated, setEstimated] = useState(true);
  const [allOnly, setAllOnly] = useState(false);
  const [common, setCommon] = useState(false);
  const [chosen, setChosen] = useState("");
  const [date, setDate] = useState("");
  const [test, setTest] = useState<Record<string, number | null>>({});
  const [sort, setSort] = useState(false);
  const updateJourney = (id: string, j: Journey | undefined) =>
    change((w) => {
      const r = id === "home" ? w.input.home : w.input.rent.choices.find((r) => r.id === id);
      if (r) r.journey = j;
    });
  const copy = structuredClone(input);
  for (const r of [copy.home, ...copy.rent.choices]) {
    if (!r) continue;
    const id = "id" in r ? String(r.id) : "home";
    const testValue = test[id];
    if (testValue !== undefined && r.journey) {
      r.journey.classes.reachStopMin = testValue;
      for (const changes of Object.values(r.journey.byWeekday ?? {}))
        changes.reachStopMin = testValue;
    }
  }
  const rows = copy.plans.flatMap((p) => {
    const legs = resolvePlan(copy, p, selected),
      leg = legs[term - 1];
    if (leg.kind === "inactive" || leg.kind === "unknown") return [];
    const room =
      leg.kind === "rent" ? copy.rent.choices.find((r) => r.id === leg.roomId) : undefined;
    if (room && sourceIssue(room, filtered)) return [];
    const days = planDays(copy, legs, term, rules, estimated);
    return [{ id: p.id, name: rowName({ terms: legs }, copy, areas), days, leg, room }];
  });
  const commonDates = common
    ? new Set(
        rows[0]?.days
          .filter((d) =>
            rows.every((row) =>
              row.days.some((x) => x.date === d.date && x.assessment.status !== "direct"),
            ),
          )
          .map((d) => d.date),
      )
    : undefined;
  const list = rows
    .map((r) => {
      const days = commonDates ? r.days.filter((d) => commonDates.has(d.date)) : r.days;
      return { ...r, days, summary: coverage(days) };
    })
    .filter((r) => !allOnly || r.summary.all);
  if (sort) list.sort((a, b) => b.summary.backup - a.summary.backup);
  const row =
    list.find((r) => r.id === chosen) ??
    list.find((r) => r.id === prefer) ??
    list.find((r) => r.room) ??
    list[0];
  const focus =
    row?.days.find((d) => d.date === date) ??
    row?.days.find((d) => d.assessment.status === "single") ??
    row?.days[0];
  const id = focus?.routeId ?? "";
  const origin = id === "home" ? input.home : input.rent.choices.find((r) => r.id === id);
  const label =
    id === "home"
      ? "본가"
      : roomLabel(
          input.rent.choices.find((r) => r.id === id),
          areas,
          input.rent.choices,
        );
  const target: Target | undefined = origin
    ? {
        id,
        label: label + " 첫 수업",
        route: origin,
        dates: row.days.filter((d) => d.routeId === id).map((d) => d.date),
        apply: (j) => {
          updateJourney(id, j);
          setTest({});
        },
      }
    : undefined;
  const base = origin?.journey;
  const reach = base?.classes.reachStopMin;
  const suggested = reach == null ? [] : [...new Set([Math.max(0, reach - 5), reach])];
  const testAt = test[id];
  const windows = input.schedule.classWindows?.[term];
  const dayWindow = focus && (windows?.[focus.date] ?? windows?.[weekday(focus.date)]);
  return (
    <div className="stack">
      <div className="decision-actions">
        <Toggle pressed={!replay} onClick={() => setReplay(false)}>
          내 계획
        </Toggle>
        <Toggle pressed={replay} onClick={() => setReplay(true)}>
          지난 학기 삼송 예시
        </Toggle>
      </div>
      {replay ? (
        <Replay />
      ) : (
        <>
          <small>
            {rules.year}년 {term}학기 ·{" "}
            {rules.shuttles?.some((t) => t.term === term)
              ? "학교 공지 적용"
              : "학교 운행표 미확인 · 직접 넣은 예상편으로만 확인해요."}{" "}
            하차 후 이동시간과 희망 여유를 포함해요. 좌석과 실제 도착은 보장되지 않아요.
          </small>
          <div className="decision-actions">
            <CheckField checked={estimated} onCheck={setEstimated}>
              예상편 포함
            </CheckField>
            <CheckField checked={allOnly} onCheck={setAllOnly}>
              모든 대상일에 예비편 가능
            </CheckField>
            <CheckField checked={common} onCheck={setCommon}>
              공통 대상일만
            </CheckField>
            <CheckField checked={sort} onCheck={setSort}>
              가능한 날 많은 순
            </CheckField>
          </div>
          <div className="decision-layout">
            <div className="stack">
              <h3>한 대를 놓쳐도 되는 날</h3>
              {!list.length && (
                <p>조건에 맞는 계획이 없어요. 선발 가정, 대안과 조회 조건을 확인하세요.</p>
              )}
              {list.map((r) => {
                const s = r.summary;
                return (
                  <button
                    key={r.id}
                    type="button"
                    className="decision-option"
                    aria-pressed={r.id === row.id}
                    onClick={() => {
                      setChosen(r.id);
                      setDate("");
                    }}
                  >
                    <span>
                      <strong>{r.name}</strong>
                      <small>
                        {s.estimated ? "예상편 포함 · " : ""}한 편만 {s.single}일 · 불충족 {s.none}
                        일 · 미확인 {s.unknown}일 · 해당 없음 {s.direct}일
                      </small>
                    </span>
                    <b className="accent">
                      {s.total ? s.backup + "/" + s.total + "일" : "대상일 없음"}
                    </b>
                  </button>
                );
              })}
              <small>
                미확인은 분모에 포함하고, 셔틀을 이용하지 않는 날은 제외해요. 권역 전체가 아닌
                저장한 방과 실제 출발 경로별 결과예요.
              </small>
              {target && (
                <ScheduleContext value={input.schedule}>
                  <RouteButton targets={[target]} />
                </ScheduleContext>
              )}
              {base?.toSchool.shuttle && (
                <div className="inset substack">
                  <TimeInput
                    label={label + " 정류장 도착 가정"}
                    value={testAt === undefined ? base.classes.reachStopMin : testAt}
                    update={(v) => setTest({ ...test, [id]: v })}
                    required={false}
                  />
                  <small>이 출발지의 기본 경로에만 가정해요. 비용과 저장한 경로는 유지돼요.</small>
                  <div className="decision-actions">
                    {suggested.map((t) => (
                      <Toggle
                        key={t}
                        size="sm"
                        pressed={(testAt === undefined ? base.classes.reachStopMin : testAt) === t}
                        onClick={() => setTest({ ...test, [id]: t })}
                      >
                        {clockTime(t)}
                      </Toggle>
                    ))}
                    <Button size="sm" variant="outline" onClick={() => setTest({})}>
                      가정 초기화
                    </Button>
                  </div>
                </div>
              )}
            </div>
            {focus && (
              <div className="stack">
                <Select
                  label="첫 수업을 확인할 날"
                  value={focus.date}
                  onValue={setDate}
                  options={row.days.map((d) => [
                    d.date,
                    dateLabel(d.date) +
                      " " +
                      dayLabels[weekday(d.date) - 1] +
                      " · " +
                      statusLabel[d.assessment.status],
                  ])}
                />
                {dayWindow?.room && (
                  <strong>
                    {dayWindow.room} · 하차 후{" "}
                    {dayWindow.walkToClassMin == null
                      ? "이동시간 미정"
                      : dayWindow.walkToClassMin + "분"}
                  </strong>
                )}
                <RideDetail key={row.id + focus.date} value={focus.assessment} />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
