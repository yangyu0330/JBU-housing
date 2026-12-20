import { useState, useRef } from "react";
import { ArrowRight, CalendarPlus, Clock3, Moon, House } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Fold, Numeric, Select, validate } from "@/components/ui/fields";
import { rules } from "@/config";
import { dateLabel, dayLabels, duration, shortWon, won } from "@/lib/format";
import {
  activeClasses,
  homeBreak,
  termWeeks,
  timeOf,
  weekPlan,
  type Walk,
} from "@/domain/student-week";
import { plusDays } from "@/domain/calendar";
import { roomLabel, selectedInput } from "../compare/model";
import { RoomSwitch, type Tools, type Candidate } from "./shared";
import {
  comparisonFor,
  noPreference,
  shiftDates,
  shiftQuote,
  middayQuote,
  savedMidday,
  changeMidday,
} from "./state";
import { knownWalk, knownCommute } from "./areas";
import { WeekEditor } from "./week-editor";
import { WeekStrip } from "./week-strip";

function NightCosts({
  tools: t,
  target,
  monday,
}: {
  tools: Tools;
  target: Candidate;
  monday: string;
}) {
  const { room, planId } = target;
  const { w, term } = t;
  const form = useRef<HTMLDivElement>(null);
  const [picked, set] = useState<string[]>([]);
  const [price, cost] = useState<number | null>(t.demo ? 21000 : null);
  const [minutes, time] = useState<number | null>(room.dailyMin);
  const shifts = shiftDates(w, room, term).filter((d) => d >= monday);
  const before = t.comparison?.rows.find((r) => r.id === planId);
  if (!before || !w.study?.extras?.[term]?.some((b) => b.kind === "shift")) return null;
  if (room.pass || room.journey || room.gapTrip)
    return <small>근로일 경로는 방 수정의 상세 경로에서 조정해 주세요.</small>;
  if (!shifts.length)
    return (
      <small>
        이 주 이후 새로 지정할 근로 등교일이 없어요. 기존 날짜 예외는 방 수정에서 확인할 수 있어요.
      </small>
    );
  let next: typeof w | undefined,
    after: typeof before | undefined,
    problem = "";
  if (picked.length && price !== null && minutes !== null)
    try {
      next = shiftQuote(w, room.id, term, picked, price, minutes);
      after = comparisonFor(next, t.filtered, t.scenario).rows.find((r) => r.id === planId);
    } catch (e) {
      problem = e instanceof Error ? e.message : "조건을 확인해 주세요.";
    }
  const a = before.lines.find((x) => x.item === "travel")?.krw,
    b = after?.lines.find((x) => x.item === "travel")?.krw;
  return (
    <Fold
      title={
        <>
          <Moon />
          근로일의 귀가비 바꿔 보기
        </>
      }
      open={t.demo}
    >
      <div className="substack" ref={form}>
        <small>
          {roomLabel(room, t.data?.areas ?? [], t.w.input.rent.choices)} · 선택한 주부터 학기
          말까지, 근로와 등교가 겹치는 날만 보여요. 기존 경로 예외와 보강일은 빼요.
        </small>
        <div className="ai-two">
          <Numeric label="그날 총 왕복비" value={price} onValue={cost} required />
          <Numeric
            label="그날 총 왕복 시간"
            value={minutes}
            onValue={time}
            unit="min"
            max={1440}
            required
          />
        </div>
        <small>기존 왕복비 {won(room.dailyKrw)}를 대체해요. 할증분만 입력하면 안 돼요.</small>
        <div className="segmented">
          {[0, 5, 8, 9]
            .filter((n) => n <= shifts.length)
            .map((n) => (
              <Toggle
                key={n}
                size="sm"
                pressed={picked.join() === shifts.slice(0, n).join()}
                onClick={() => set(shifts.slice(0, n))}
              >
                {n ? "앞 " + n + "회" : "선택 해제"}
              </Toggle>
            ))}
        </div>
        <div className="ai-dates">
          {shifts.map((d) => (
            <Toggle
              key={d}
              size="sm"
              pressed={picked.includes(d)}
              onClick={() =>
                set(picked.includes(d) ? picked.filter((x) => x !== d) : [...picked, d].sort())
              }
            >
              {dateLabel(d)}
            </Toggle>
          ))}
        </div>
        {a != null && b != null && (
          <div role="status" className="ai-review">
            <strong>
              연간 왕복비 {won(a)} → {won(b)}
            </strong>
            <p>
              {picked.length}일 반영 시 {won(Math.abs(b - a))} {b >= a ? "증가" : "감소"}
            </p>
            {before.annualKrw != null && after?.annualKrw != null && (
              <small>
                연간 합계 {shortWon(before.annualKrw)} → {shortWon(after.annualKrw)}
              </small>
            )}
          </div>
        )}
        {problem && (
          <p role="alert" className="error">
            {problem}
          </p>
        )}
        <Button
          disabled={!after || !next}
          onClick={() => {
            if (next && validate(form.current))
              t.commit(
                next,
                picked.length +
                  "일의 왕복비를 반영했어요. 기존 예외는 방 수정에서 변경할 수 있어요.",
                t.reference ? "question" : "week",
              );
          }}
        >
          {picked.length}일 반영{t.reference ? "하고 질문 보기" : ""}
        </Button>
      </div>
    </Fold>
  );
}
function clock(v: number | null | undefined) {
  return v == null ? "시각 미정" : timeOf(v);
}
function RestStrip({
  gap,
  walk,
  rest,
}: {
  gap: { end: number; next: number; minutes: number };
  walk: Walk;
  rest: number;
}) {
  const x = homeBreak(gap, walk, rest, 10);
  if (!x) return <small>공강 {gap.minutes}분 · 양방향 시간을 확인하세요.</small>;
  const total = Math.max(gap.minutes, walk.toSchool! + walk.fromSchool! + 10);
  return (
    <div className="ai-rest">
      <div className="row wrap-row">
        <strong>
          공강 {gap.minutes}분 · 집에서 {x.available}분
        </strong>
        <b className={x.feasible ? "accent" : "ai-amber"}>
          {x.feasible ? "희망 시간 충족" : x.deficit + "분 부족"}
        </b>
      </div>
      <div className="ai-track" aria-hidden="true">
        {[walk.fromSchool!, x.available, walk.toSchool!, 10].map((n, i) => (
          <span key={i} style={{ width: (n / total) * 100 + "%" }} />
        ))}
      </div>
      <small>
        집까지 {walk.fromSchool}분 · 복귀 {walk.toSchool}분 · 여유 10분
        {x.available > 0 ? " · " + clock(x.reach) + "~" + clock(x.leave) + " 휴식" : ""}
      </small>
    </div>
  );
}
function withBreakSettings(w: Tools["w"], id: string, walk: Walk, rest: number) {
  const prefs = w.study?.preferences ?? noPreference;
  return {
    ...w,
    study: {
      ...w.study,
      walks: { ...w.study?.walks, [id]: walk },
      preferences: {
        ...prefs,
        restMinutes: rest,
        restPriority:
          prefs.restPriority === "required" ? ("required" as const) : ("preferred" as const),
      },
    },
  };
}

function Midday({
  t,
  target,
  date,
  applied,
  walk,
  rest,
  validateWalk,
}: {
  t: Tools;
  target: Candidate;
  date: string;
  applied: boolean;
  walk: Walk;
  rest: number | null;
  validateWalk: () => boolean;
}) {
  const { room } = target;
  const saved = savedMidday(room, date);
  const [extra, set] = useState<number | null>(saved?.extraKrw ?? (room.walking ? 0 : null));
  const form = useRef<HTMLDivElement>(null);
  if (
    !saved &&
    (room.pass || room.journey || room.gapTrip || room.dailyKrw === null || room.dailyMin === null)
  )
    return null;
  let next: typeof t.w | undefined,
    problem = "";
  if (rest === null || walk.toSchool === null || walk.fromSchool === null)
    problem = "공강 이동시간과 희망 휴식을 확인해 주세요.";
  else if (extra !== null)
    try {
      const base = saved ? changeMidday(t.w, room.id, date, "remove") : t.w;
      next = middayQuote(base, room.id, t.term, date, walk, rest, extra);
    } catch (e) {
      problem = e instanceof Error ? e.message : "이동 조건을 확인해 주세요.";
    }
  const proposed =
    next &&
    savedMidday(
      next.input.rent.choices.find((r) => r.id === room.id)!,
      date,
    );
  const changed =
    saved &&
    (saved.dailyKrw !== proposed?.dailyKrw ||
      saved.dailyMin !== proposed?.dailyMin ||
      saved.gapStart !== proposed?.gapStart ||
      saved.gapEnd !== proposed?.gapEnd ||
      saved.rest !== rest ||
      saved.fromSchool !== walk.fromSchool ||
      saved.toSchool !== walk.toSchool ||
      saved.extraKrw !== extra);
  return (
    <>
      {saved && (
        <div className={changed && !saved.fixed ? "warn substack" : "note substack"}>
          <strong>
            {applied ? "공강 왕복 포함" : "저장된 공강 왕복 · 현재 합계에서 제외"} ·{" "}
            {won(saved.dailyKrw)} · {duration(saved.dailyMin)}
            {saved.fixed && " (고정)"}
          </strong>
          <small>
            저장한 추가분 {won(saved.extraKrw)} · {duration(saved.fromSchool + saved.toSchool)} ·
            공강 {clock(saved.gapStart)}~{clock(saved.gapEnd)}
          </small>
          {changed && (
            <small>
              {problem || "기본 요금이나 공강 조건이 달라졌어요."} 다시 계산하거나 삭제하기 전까지
              기존 하루 총액을 유지해요.
            </small>
          )}
        </div>
      )}
      <Fold
        title={saved ? "공강 왕복 수정" : "이날 공강 왕복 한 번 추가"}
        open={!!changed && !saved?.fixed}
      >
        <div ref={form} className="substack">
          <Numeric
            label="공강 왕복 추가 비용"
            required
            value={extra}
            onValue={set}
            max={1000000000}
            clearOnError
          />
          {proposed && (
            <small>
              기본 왕복 {won(room.dailyKrw)} · {duration(room.dailyMin)} → 이날만{" "}
              {won(proposed.dailyKrw)} · {duration(proposed.dailyMin)}. 공강 이동시간과 희망 휴식도
              함께 저장해요.
            </small>
          )}
          {problem && !saved && (
            <p role="alert" className="warn">
              {problem}
            </p>
          )}
          <Button
            size="sm"
            disabled={!next}
            onClick={() => {
              if (next && rest !== null && validate(form.current) && validateWalk())
                t.commit(
                  withBreakSettings(next, room.id, walk, rest),
                  dateLabel(date) +
                    (saved
                      ? " 공강 왕복을 다시 계산했어요."
                      : " 공강 왕복을 한 번 더했어요. 해당 날짜에서 수정할 수 있어요."),
                );
            }}
          >
            {dateLabel(date)} {saved ? "왕복 다시 계산" : "왕복 추가"}
          </Button>
          {saved && (
            <>
              {!saved.fixed && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    t.commit(
                      changeMidday(t.w, room.id, date, "keep"),
                      dateLabel(date) + " 기존 하루 총액을 유지해요.",
                    )
                  }
                >
                  기존 하루 총액 유지
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  t.commit(
                    changeMidday(t.w, room.id, date, "remove"),
                    dateLabel(date) + " 공강 왕복만 삭제했어요.",
                  )
                }
              >
                공강 왕복 삭제
              </Button>
            </>
          )}
        </div>
      </Fold>
    </>
  );
}
export function StudentWeek({ tools: t }: { tools: Tools }) {
  const { w, term, target, reference, comparison, data } = t;
  const form = useRef<HTMLDivElement>(null);
  const days = useRef<(HTMLDivElement | null)[]>([]);
  const weeks = termWeeks(term, rules);
  const monday = t.week ?? weeks[1] ?? weeks[0],
    setWeek = t.setWeek;
  const [editor, edit] = useState(
    !w.input.schedule.weekdays.length && !w.input.schedule.secondWeekdays?.length,
  );
  const prefs = w.study?.preferences ?? noPreference;
  const [rest, change] = useState<number | null>(prefs.restMinutes ?? 30);
  const [walk, setWalk] = useState<Walk>(
    target ? knownWalk(target.room, w) : { toSchool: null, fromSchool: null },
  );
  const lessons = activeClasses(w.input.schedule, term, w.decisions?.[term], rules);
  const input = selectedInput(w);
  function show(r?: Candidate) {
    return weekPlan(
      input,
      comparison?.rows.find((x) => x.id === r?.planId),
      t.selected,
      rules,
      term,
      monday,
      lessons,
      w.study?.extras?.[term] ?? [],
    );
  }
  const schedule = show(target);
  const other = reference ? show(reference) : null;
  const commute = target ? knownCommute(target.room, w) : null;
  const hasTime = walk.toSchool !== null && walk.fromSchool !== null;
  const test = !!target && comparison?.rows.some((r) => r.id === target.planId);
  const detailed = (d: (typeof schedule.days)[number]) => d.trip && d.trip.id === target?.room.id;
  return (
    <div className="ai-stack">
      <div className="row wrap-row">
        <h3>이 방에서 보내는 일주일</h3>
        <div className="segmented">
          {([1, 2] as const).map((n) => (
            <Toggle key={n} size="sm" pressed={term === n} onClick={() => t.setTerm(n)}>
              {n}학기
            </Toggle>
          ))}
        </div>
      </div>
      {editor ? (
        <WeekEditor tools={t} onClose={() => edit(false)} />
      ) : (
        <>
          <Button variant="secondary" onClick={() => edit(true)}>
            <CalendarPlus />
            {t.access.flags.text ? "사진·문장으로 일정 추가" : "수업·근로 직접 추가"}
          </Button>
          <RoomSwitch tools={t} />
          <Select
            label="미리 볼 주"
            options={weeks.map(
              (d) => [d, dateLabel(d) + " ~ " + dateLabel(plusDays(d, 6))] as const,
            )}
            value={monday}
            onValue={setWeek}
          />
          {target && !test && (
            <p className="warn">
              이 방의 현재 비교 결과가 없어요. 등교일과 거래 조건을 확인한 후 비교하면 주간 교통비를
              볼 수 있어요.
            </p>
          )}
          {target && test && (
            <div className="ai-two">
              {[
                { r: target, s: schedule },
                ...(other && reference ? [{ r: reference, s: other }] : []),
              ].map(({ r, s }) => {
                const walkHere = r === target ? walk : knownWalk(r.room, w);
                const all = s.days.flatMap((d) =>
                  d.trip?.id === r.room.id && rest !== null
                    ? (d.gaps ?? []).flatMap((g) => homeBreak(g, walkHere, rest, 10) ?? [])
                    : [],
                );
                return (
                  <div className="ai-stat" key={r.planId}>
                    <small>{roomLabel(r.room, data?.areas ?? [], t.w.input.rent.choices)}</small>
                    <strong>{duration(s.minutes)}</strong>
                    <small>
                      등교 {s.count}일 · {won(s.cost)}
                    </small>
                    {all.length > 0 && (
                      <b>공강 중 집에서 최대 {Math.max(...all.map((x) => x.available))}분</b>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <WeekStrip
            week={schedule}
            other={other}
            jump={(index) => {
              const item = days.current[index];
              item?.focus({ preventScroll: true });
              item?.scrollIntoView({ block: "center" });
            }}
          />
          {target && (
            <div className="ai-surface substack" ref={form}>
              <div className="row wrap-row">
                <strong className="icon-text">
                  <House />
                  공강에 집에서 쉴 수 있을까요?
                </strong>
                <small>복귀 여유 10분</small>
              </div>
              <div className="ai-three">
                <Numeric
                  label="학교 → 집"
                  unit="min"
                  value={walk.fromSchool}
                  max={1440}
                  onValue={(fromSchool) => setWalk({ ...walk, fromSchool })}
                />
                <Numeric
                  label="집 → 학교"
                  unit="min"
                  value={walk.toSchool}
                  max={1440}
                  onValue={(toSchool) => setWalk({ ...walk, toSchool })}
                />
                <Numeric label="희망 휴식" unit="min" value={rest} max={1440} onValue={change} />
              </div>
              <small>
                공강에 쓸 이동시간이에요. 월세·연간 교통비나 실제 등하교 경로는 바뀌지 않아요.
              </small>
              <Button
                size="sm"
                variant="outline"
                disabled={!hasTime || rest === null}
                onClick={() => {
                  if (!validate(form.current)) return;
                  t.commit(
                    withBreakSettings(w, target.room.id, walk, rest!),
                    "공강 이동시간과 희망 휴식을 저장했어요.",
                  );
                }}
              >
                공강 조건 반영
              </Button>
            </div>
          )}
          <div className="substack">
            <strong className="icon-text">
              <Clock3 />
              요일별 일정
            </strong>
            <div className="ai-days">
              {schedule.days.map((d) => {
                const journey = d.trip;
                const out =
                  journey?.toSchool ?? (detailed(d) && !journey?.custom ? commute?.toSchool : null);
                const back =
                  journey?.fromSchool ??
                  (detailed(d) && !journey?.custom ? commute?.fromSchool : null);
                const beforeClass = d.since != null && d.start != null && d.since < d.start;
                const afterClass = d.end != null && d.until > d.end;
                return (
                  <div
                    key={d.date}
                    ref={(node) => {
                      days.current[d.d - 1] = node;
                    }}
                    tabIndex={-1}
                    role="group"
                    aria-label={dateLabel(d.date) + " 일정"}
                    className={d.school || d.other.length ? "ai-day" : "ai-day off"}
                  >
                    <div>
                      <b>{dayLabels[d.d - 1]}</b>
                      <small>{d.date.slice(5).replace("-", "/")}</small>
                    </div>
                    <div className="substack">
                      <div className="row wrap-row">
                        <strong>
                          {d.school
                            ? d.special
                              ? "예외 등교"
                              : d.known?.length
                                ? d.known
                                    .map((x) => clock(x.startMin) + "~" + clock(x.endMin))
                                    .join(" · ")
                                : d.start == null && d.end == null
                                  ? "등교 · 시각 미정"
                                  : clock(d.start) + "~" + clock(d.end)
                            : d.removed
                              ? "등교 제외"
                              : d.holiday
                                ? "휴업일"
                                : "등교 없음"}
                        </strong>
                        {journey && (
                          <small>
                            {duration(journey.minutes)} · {won(journey.krw)}
                            {journey.custom ? " · 예외 적용" : ""}
                          </small>
                        )}
                      </div>
                      {d.other.map((b, i) => (
                        <small key={i} className="ai-amber">
                          {b.kind === "shift" ? "알바·근로" : "다른 일정"} {clock(b.startMin)}~
                          {clock(b.nextDay ? b.endMin + 1440 : b.endMin)}
                        </small>
                      ))}
                      {d.conflict ? (
                        <small className="error">
                          수업과 다른 일정이 겹쳐요. 일정 수정이 필요해요.
                        </small>
                      ) : d.school &&
                        journey &&
                        d.since != null &&
                        d.end != null &&
                        out != null &&
                        back != null ? (
                        <small>
                          예상 출발 {clock(d.since - out - 10)} · 귀가 {clock(d.until + back)}
                          {beforeClass || afterClass ? " (교내 활동 가정)" : ""}
                        </small>
                      ) : null}
                      {(beforeClass || afterClass) && (
                        <small>활동 전후의 실제 교통편과 첫차·막차는 직접 확인하세요.</small>
                      )}
                      {detailed(d) &&
                        rest !== null &&
                        d.gaps?.map((g) => (
                          <RestStrip key={g.end} gap={g} walk={walk} rest={rest} />
                        ))}
                      {target &&
                        (savedMidday(target.room, d.date) ||
                          (detailed(d) &&
                            !journey?.custom &&
                            rest !== null &&
                            d.gaps?.some((g) => {
                              const h = homeBreak(g, walk, rest, 10);
                              return h?.feasible && h.available > 0;
                            }))) && (
                          <Midday
                            t={t}
                            target={target}
                            date={d.date}
                            applied={!!detailed(d) && !!journey?.custom}
                            walk={walk}
                            rest={rest}
                            validateWalk={() => validate(form.current)}
                          />
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
            <small>
              정기권 구입비와 별도 출근은 제외하고, 직접 추가한 공강 왕복만 합산해요. 수업별 시각이
              확인된 날만 공강을 계산해요. 출발·귀가는 입력한 시간 기준 추정이에요.
            </small>
          </div>
          {target && <NightCosts key={monday} tools={t} target={target} monday={monday} />}
          {target && (
            <Button onClick={() => t.go(reference ? "question" : "visit")}>
              {reference ? "두 방에서 먼저 확인할 질문" : "방 보러 가기"}
              <ArrowRight />
            </Button>
          )}
        </>
      )}
    </div>
  );
}
