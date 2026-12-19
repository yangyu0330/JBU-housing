import { useState } from "react";
import { CalendarPlus, Check, CalendarDays } from "lucide-react";
import { rules } from "@/config";
import { attendance, inTerm, weekdays } from "@/domain/calendar";
import type { Schedule } from "@/domain/types";
import { dateLabel, dayLabels } from "@/lib/format";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Fold, Remove, Select } from "@/components/ui/fields";
import { type Change } from "./model";

export function Weekdays({
  schedule,
  change,
  short = false,
}: {
  schedule: Schedule;
  change: Change;
  short?: boolean;
}) {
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
              change((w) => {
                const days = selected.includes(n)
                  ? selected.filter((d) => d !== n)
                  : [...selected, n].sort();
                if (second) w.input.schedule.secondWeekdays = days;
                else w.input.schedule.weekdays = days;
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
      <div className="row">
        <strong>{schedule.secondWeekdays ? "1학기 등교 요일" : "등교 요일"}</strong>
        <span className="accent">연 {calendar.days}일</span>
      </div>
      {picks(schedule.weekdays, false)}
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
          onCheck={(checked) =>
            change((w) => {
              if (checked) w.input.schedule.secondWeekdays = [...schedule.weekdays];
              else delete w.input.schedule.secondWeekdays;
            })
          }
        >
          2학기 요일이 달라요
        </CheckField>
      )}
    </div>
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
                change(
                  (w) => (w.input.schedule[key] = w.input.schedule[key].filter((a) => a !== d)),
                )
              }
            />
          </div>
        )),
      )}
    </Fold>
  );
}
