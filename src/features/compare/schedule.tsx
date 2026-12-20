import { useState } from "react";
import { CalendarPlus, Check, CalendarDays } from "lucide-react";
import { rules } from "@/config";
import { attendance, inTerm, weekdays } from "@/domain/calendar";
import type { ClassWindow, Schedule } from "@/domain/types";
import { TimeInput } from "../mobility/class-times";
import { dateLabel, dayLabels } from "@/lib/format";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Fold, Numeric, Remove, Select } from "@/components/ui/fields";
import { type Change } from "./model";
import { Confirmation } from "@/components/ui/dialog";

export function Weekdays({
  schedule,
  change,
  short = false,
  configured,
}: {
  schedule: Schedule;
  change: Change;
  short?: boolean;
  configured?: Partial<Record<1 | 2, unknown>>;
}) {
  const [confirm, setConfirm] = useState<{ terms: (1 | 2)[]; save: () => void }>();
  function modify(second: boolean, recipe: (s: Schedule) => void) {
    const targets: (1 | 2)[] = second ? [2] : schedule.secondWeekdays ? [1] : [1, 2];
    const affected = targets.filter(
      (t) =>
        configured?.[t] ||
        Object.keys(schedule.classWindows?.[t] ?? {}).some((k) => !k.includes("-")),
    );
    const save = () =>
      change((w) => {
        recipe(w.input.schedule);
        for (const t of affected) {
          if (w.decisions) delete w.decisions[t];
          const windows = w.input.schedule.classWindows?.[t];
          if (windows)
            for (const k of Object.keys(windows)) if (!k.includes("-")) delete windows[k];
        }
      });
    if (affected.length) setConfirm({ terms: affected, save });
    else save();
  }
  const calendar = attendance(schedule, rules);
  function picks(selected: number[], second: boolean) {
    return (
      <div className="week" role="group" aria-label={second ? "2학기 요일" : "등교 요일"}>
        {weekdays.map((n) => (
          <Toggle
            key={n}
            pressed={selected.includes(n)}
            aria-label={(second ? "2학기 " : "") + dayLabels[n - 1] + "요일"}
            onClick={() =>
              modify(second, (s) => {
                const days = selected.includes(n)
                  ? selected.filter((d) => d !== n)
                  : [...selected, n].sort();
                if (second) s.secondWeekdays = days;
                else s.weekdays = days;
              })
            }
          >
            {dayLabels[n - 1]}
            {selected.includes(n) && <Check />}
          </Toggle>
        ))}
      </div>
    );
  }
  return (
    <div className="substack" id="days">
      {confirm && (
        <Confirmation
          title="요일만 다시 설정할까요?"
          description={
            confirm.terms.join("·") +
            "학기의 요일별 수업 시각과 신청 후보가 초기화돼요. 보강일 시각은 유지돼요. 기존 수업을 유지하려면 취소 후 수업 편집을 이용하세요."
          }
          action="요일만 변경"
          onClose={() => setConfirm(undefined)}
          onConfirm={() => {
            confirm.save();
            setConfirm(undefined);
          }}
        />
      )}
      <div className="row">
        <strong>{schedule.secondWeekdays ? "1학기 등교 요일" : "등교 요일"}</strong>
        <span className="accent">연 {calendar.days}일</span>
      </div>
      {picks(schedule.weekdays, false)}
      {!short && !schedule.secondWeekdays && (
        <div className="segmented day-presets" role="group" aria-label="등교 요일 빠른 선택">
          {[
            { label: "화~목", days: [2, 3, 4] },
            { label: "월~목", days: [1, 2, 3, 4] },
            { label: "월~금", days: [1, 2, 3, 4, 5] },
          ].map(({ label, days }) => (
            <Toggle
              key={label}
              size="sm"
              pressed={schedule.weekdays.join() === days.join()}
              onClick={() => {
                if (schedule.weekdays.join() !== days.join())
                  modify(false, (s) => {
                    s.weekdays = days;
                  });
              }}
            >
              {label} · 주 {days.length}일
            </Toggle>
          ))}
        </div>
      )}
      {schedule.secondWeekdays && (
        <>
          <strong>2학기 등교 요일</strong>
          {picks(schedule.secondWeekdays, true)}
        </>
      )}
      <small>
        1학기 {calendar.termDays[0]}일 · 2학기 {calendar.termDays[1]}일
      </small>
      {!short && (
        <CheckField
          checked={!!schedule.secondWeekdays}
          onCheck={(checked) => {
            if (checked)
              change((w) => {
                w.input.schedule.secondWeekdays = [...schedule.weekdays];
              });
            else
              modify(true, (s) => {
                delete s.secondWeekdays;
              });
          }}
        >
          2학기 요일이 달라요
        </CheckField>
      )}
    </div>
  );
}
function ExtraClass({
  day,
  schedule,
  change,
}: {
  day: string;
  schedule: Schedule;
  change: Change;
}) {
  const term = day <= rules.terms[0].end ? 1 : 2;
  const value = schedule.classWindows?.[term]?.[day];
  const set = (patch?: Partial<ClassWindow>) =>
    change((w) => {
      const s = w.input.schedule;
      s.classWindows ??= {};
      const entries: Record<string, ClassWindow> = (s.classWindows[term] ??= {});
      if (patch) entries[day] = { firstClassMin: null, lastClassMin: null, ...value, ...patch };
      else delete entries[day];
    });
  return (
    <Fold title={dateLabel(day) + " 보강 시각 (선택)"}>
      <small>
        이 날짜에만 요일별 수업 대신 아래 시각을 사용해요. 비워 두면 기존 시간표를 써요.
      </small>
      <div className="fields">
        <TimeInput
          label="보강일 첫 수업"
          value={value?.firstClassMin ?? null}
          required={!!value}
          update={(v) => set({ firstClassMin: v })}
        />
        <TimeInput
          label="보강일 마지막 종료"
          ariaLabel={day + " 보강일 마지막 종료"}
          value={value?.lastClassMin ?? null}
          required={!!value}
          update={(v) => set({ lastClassMin: v })}
        />
        <Numeric
          label="보강일 하차 후 이동"
          unit="min"
          max={1440}
          value={value?.walkToClassMin}
          onValue={(v) => set({ walkToClassMin: v ?? undefined })}
        />
      </div>
      {value && (
        <Button size="sm" variant="outline" onClick={() => set()}>
          보강 시각 초기화
        </Button>
      )}
    </Fold>
  );
}
export function DateExceptions({ schedule, change }: { schedule: Schedule; change: Change }) {
  const [idx, setIdx] = useState<"0" | "1">("0");
  const [date, setDate] = useState("");
  const [message, setMessage] = useState("");
  const term = rules.terms[Number(idx)];
  function insert(key: "add" | "remove") {
    const other = key === "add" ? "remove" : "add";
    if (!date || date.length !== 10 || date < term.start || date > term.end || !inTerm(date, rules))
      return setMessage("해당 정규학기 안의 날짜를 골라 주세요.");
    if (schedule[other].includes(date)) return setMessage("같은 날을 추가하고 제외할 수 없어요.");
    change((w) => (w.input.schedule[key] = [...new Set([...schedule[key], date])].sort()));
    setMessage("");
    setDate("");
  }
  return (
    <Fold
      title={
        <>
          <CalendarPlus />
          보강·휴강일 조정
        </>
      }
      subtitle={schedule.add.length + schedule.remove.length + "일"}
    >
      <p className="muted">
        정규학기 안에서는 휴일이나 주말 수업도 추가할 수 있어요. 방학과 계절학기는 제외해요.
      </p>
      <div className="fields">
        <Select
          label="학기"
          value={idx}
          options={[
            ["0", "1학기"],
            ["1", "2학기"],
          ]}
          onValue={(v) => {
            setIdx(v);
            setDate("");
            setMessage("");
          }}
        />
        <label className="field">
          예외 날짜
          <input
            aria-label="예외 날짜"
            type="date"
            min={term.start}
            max={term.end}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setMessage("");
            }}
          />
        </label>
      </div>
      <small>
        {dateLabel(term.start)} ~ {dateLabel(term.end)} · 평일 휴일{" "}
        {term.closed.map(dateLabel).join(", ")}
      </small>
      <div className="actions">
        <Button variant="secondary" onClick={() => insert("add")}>
          등교일 추가
        </Button>
        <Button variant="outline" onClick={() => insert("remove")}>
          등교일 제외
        </Button>
      </div>
      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}
      {(["add", "remove"] as const).flatMap((key) =>
        schedule[key].map((d) => (
          <div key={d} className="row">
            <span className="icon-text">
              <CalendarDays />
              {dateLabel(d)} {key === "add" ? "보강" : "휴강"}
            </span>
            <Remove
              label={d + " 예외 삭제"}
              onClick={() =>
                change((w) => {
                  w.input.schedule[key] = w.input.schedule[key].filter((a) => a !== d);
                  const windows = w.input.schedule.classWindows?.[d <= rules.terms[0].end ? 1 : 2];
                  if (windows) delete windows[d];
                })
              }
            />
          </div>
        )),
      )}
      {schedule.add.map((day) => (
        <ExtraClass key={day} day={day} schedule={schedule} change={change} />
      ))}
    </Fold>
  );
}
