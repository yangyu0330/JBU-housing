import { useState } from "react";
import { CalendarDays, Plus } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Fold, Numeric, Select } from "@/components/ui/fields";
import { rules } from "@/config";
import { weekdays } from "@/domain/calendar";
import type { TermNo } from "@/domain/types";
import {
  expandTimetables,
  initialDraft,
  type CourseDraft,
  type Lesson,
  type Timetable,
} from "@/domain/schedule-options";
import { dayLabels } from "@/lib/format";
import { type Snapshot, type Change, uniqueId } from "../compare/model";
import { TimeInput } from "../mobility/class-times";

export function draftFor(w: Snapshot, term: TermNo) {
  return (
    w.decisions?.[term] ?? {
      ...initialDraft(w.input.schedule, term),
      fixedCost: w.input.home?.fixedKrw === 0 ? 0 : null,
    }
  );
}
export function editDraft(change: Change, term: TermNo, edit: (d: CourseDraft) => void) {
  change((w) => {
    const d = draftFor(w, term);
    edit(d);
    w.decisions = { ...w.decisions, [term]: d };
  });
}
export function possible(w: Snapshot, term: TermNo, draft: CourseDraft) {
  try {
    return expandTimetables(w.input.schedule, term, draft, rules);
  } catch (e) {
    return {
      options: [] as Timetable[],
      conflicts: [e instanceof Error ? e.message : "시간표를 확인하세요."],
      total: 0,
    };
  }
}
export function TermChoice({ term, set }: { term: TermNo; set: (t: TermNo) => void }) {
  return (
    <div className="segmented" role="group" aria-label="비교할 학기">
      {([1, 2] as const).map((t) => (
        <Toggle
          key={t}
          size="sm"
          pressed={term === t}
          onClick={() => set(t)}
          aria-label={t + "학기 미리보기"}
        >
          {t}학기
        </Toggle>
      ))}
    </div>
  );
}
type Props = { draft: CourseDraft; update: (fn: (d: CourseDraft) => void) => void };
const block = (weekday = 1): Lesson => ({ weekday, startMin: null, endMin: null });
const section = (weekday = 1, n = 1) => ({
  id: uniqueId("section"),
  label: n + "분반",
  blocks: [block(weekday)],
});
function LessonFields({
  value,
  update,
  remove,
}: {
  value: Lesson;
  update: (patch: Partial<Lesson>) => void;
  remove?: () => void;
}) {
  return (
    <div className="substack">
      <div className="decision-fields">
        <Select
          label="수업 요일"
          value={String(value.weekday)}
          options={weekdays.map((w) => [String(w), dayLabels[w - 1] + "요일"])}
          onValue={(v) => update({ weekday: Number(v) })}
        />
        <TimeInput
          label="수업 시작"
          value={value.startMin}
          required={false}
          update={(startMin) => update({ startMin })}
        />
        <TimeInput
          label="수업 종료"
          value={value.endMin}
          required={false}
          update={(endMin) => update({ endMin })}
        />
      </div>
      <div className="fields">
        <label className="field">
          <span>강의실 (선택)</span>
          <input
            value={value.room ?? ""}
            maxLength={36}
            placeholder="인농관 328호"
            onChange={(e) => update({ room: e.target.value, walkMin: undefined })}
          />
        </label>
        <Numeric
          label="하차 후 강의실까지"
          value={value.walkMin}
          unit="min"
          max={1440}
          placeholder={value.room ? "확인 필요" : "경로값 사용"}
          onValue={(v) => update({ walkMin: v ?? undefined })}
        />
      </div>
      {remove && (
        <Button size="sm" variant="ghost" onClick={remove}>
          이 수업 시간 삭제
        </Button>
      )}
    </div>
  );
}

export function CourseEditor({ draft, update }: Props) {
  function add(day?: number) {
    update((d) => {
      if (day) d.fixed = d.fixed.filter((w) => w !== day);
      d.courses.push({
        id: uniqueId("course"),
        label: day ? dayLabels[day - 1] + "요일 수업" : "예정 과목 " + (d.courses.length + 1),
        optional: true,
        sections: [section(day)],
      });
    });
  }
  return (
    <div className="stack">
      <div className="substack">
        <strong>확정 등교 요일</strong>
        <div className="week" role="group" aria-label="확정 등교 요일">
          {weekdays.map((w) => (
            <Toggle
              key={w}
              aria-label={dayLabels[w - 1] + "요일 고정"}
              pressed={draft.fixed.includes(w)}
              onClick={() =>
                update((d) => {
                  d.fixed = d.fixed.includes(w)
                    ? d.fixed.filter((n) => n !== w)
                    : [...d.fixed, w].sort();
                })
              }
            >
              {dayLabels[w - 1]}
            </Toggle>
          ))}
        </div>
        <small>
          확정 수업이 있는 날은 요일을 해제해도 등교해요. 요일만 고르면 기존 경로의 수업 시각을
          사용해요.
        </small>
        <div className="decision-actions">
          {draft.fixed
            .filter((w) => !draft.fixedClasses.some((b) => b.weekday === w))
            .map((w) => (
              <Button key={w} size="sm" variant="secondary" onClick={() => add(w)}>
                {dayLabels[w - 1]}요일을 미정으로
              </Button>
            ))}
        </div>
      </div>
      <Fold title={"확정 수업 시각 · " + draft.fixedClasses.length + "개"}>
        {draft.fixedClasses.map((v, i) => (
          <LessonFields
            value={v}
            key={i}
            update={(patch) => update((d) => Object.assign(d.fixedClasses[i], patch))}
            remove={() => update((d) => d.fixedClasses.splice(i, 1))}
          />
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() => update((d) => d.fixedClasses.push(block(d.fixed[0])))}
        >
          확정 수업 추가
        </Button>
      </Fold>
      {draft.courses.map((c, i) => (
        <div key={c.id} className="inset stack">
          <div className="row wrap-row">
            <label className="field">
              <span>예정 과목 이름</span>
              <input
                value={c.label}
                maxLength={30}
                onChange={(e) => update((d) => (d.courses[i].label = e.target.value))}
              />
            </label>
            <Button variant="ghost" size="sm" onClick={() => update((d) => d.courses.splice(i, 1))}>
              과목 삭제
            </Button>
          </div>
          <CheckField
            checked={c.optional}
            onCheck={(v) => update((d) => (d.courses[i].optional = v))}
          >
            미수강하는 경우도 비교
          </CheckField>
          {c.sections.map((s, j) => (
            <div className="substack" key={s.id}>
              {c.sections.length > 1 && (
                <div className="row wrap-row">
                  <label className="field">
                    <span>분반</span>
                    <input
                      value={s.label}
                      maxLength={24}
                      onChange={(e) =>
                        update((d) => (d.courses[i].sections[j].label = e.target.value))
                      }
                    />
                  </label>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => update((d) => d.courses[i].sections.splice(j, 1))}
                  >
                    분반 삭제
                  </Button>
                </div>
              )}
              {s.blocks.map((b, k) => (
                <LessonFields
                  key={k}
                  value={b}
                  update={(patch) =>
                    update((d) => Object.assign(d.courses[i].sections[j].blocks[k], patch))
                  }
                  remove={
                    s.blocks.length > 1
                      ? () => update((d) => d.courses[i].sections[j].blocks.splice(k, 1))
                      : undefined
                  }
                />
              ))}
              <Button
                size="sm"
                variant="outline"
                onClick={() => update((d) => d.courses[i].sections[j].blocks.push(block()))}
              >
                같이 듣는 시간 추가
              </Button>
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              update((d) => d.courses[i].sections.push(section(1, c.sections.length + 1)))
            }
          >
            다른 분반 추가
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => add()}>
        <Plus />
        예정 수업 추가
      </Button>
      <small>
        과목마다 한 분반만 선택해요. 시각을 모르면 요일별 비용을 먼저 보고, 강의실을 바꾸면
        이동시간도 다시 입력하세요.
      </small>
    </div>
  );
}

export function CourseSetup({ w, change }: { w: Snapshot; change: Change }) {
  const [term, set] = useState<TermNo>(1);
  const draft = draftFor(w, term);
  const list = possible(w, term, draft);
  return (
    <Fold
      title={
        <>
          <CalendarDays />
          시간표가 아직 바뀔 수 있어요
        </>
      }
    >
      <TermChoice term={term} set={set} />
      <CourseEditor key={term} draft={draft} update={(fn) => editDraft(change, term, fn)} />
      {list.conflicts.map((x) => (
        <p key={x} className="warn">
          {x}
        </p>
      ))}
      <small>
        아래에서 기준 시간표를 고르면 위 등교 요일에 반영돼요. 다른 조합은 비교 결과에서 확인하세요.
      </small>
      {list.options.map((o) => (
        <Button
          key={o.key}
          variant="secondary"
          disabled={!o.days}
          onClick={() =>
            change((next) => {
              next.input.schedule = o.schedule;
              next.decisions = { ...next.decisions, [term]: { ...draft, choice: o.key } };
            })
          }
        >
          {o.label} · {o.days}일 기준으로 선택
        </Button>
      ))}
    </Fold>
  );
}
