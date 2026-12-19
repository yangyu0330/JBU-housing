import { Clock3 } from "lucide-react";
import { Toggle } from "@/components/ui/button";
import { Fold, Numeric } from "@/components/ui/fields";
import type { ClassTimes, Journey } from "@/domain/journey";
import { dayLabels } from "@/lib/format";

export function clockTime(value: number | null) {
  if (value === null) return "";
  return (
    String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0")
  );
}
export function TimeInput({
  label,
  value,
  update,
  required = true,
  ariaLabel,
  hint,
}: {
  label: string;
  value: number | null;
  update: (n: number | null) => void;
  required?: boolean;
  ariaLabel?: string;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>
        {label}
        {required && <b aria-hidden="true"> *</b>}
      </span>
      <input
        type="time"
        required={required}
        aria-label={ariaLabel ?? label}
        value={clockTime(value)}
        onChange={(e) => {
          const t = e.currentTarget.value;
          update(t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
        }}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function ClassEditor({
  value,
  update,
}: {
  value: Journey;
  update: (next: Journey) => void;
}) {
  const { classes, byWeekday = {} } = value;
  const inbound = !!value.toSchool.shuttle;
  const outbound = !!value.fromSchool.shuttle;
  function patch(fields: Partial<ClassTimes>) {
    update({ ...value, classes: { ...classes, ...fields } });
  }
  const clocks: [keyof ClassTimes, string][] = [];
  if (inbound) clocks.push(["firstClassMin", "첫 수업 시작"]);
  if (outbound) clocks.push(["lastClassMin", "마지막 수업 종료"]);
  if (inbound) clocks.push(["reachStopMin", "등교 정류장 도착"]);
  return (
    <section className="substack classes">
      <h3 className="icon-text">
        <Clock3 />
        수업과 승차 시각
      </h3>
      <div className="fields">
        {clocks.map(([field, label]) => (
          <TimeInput
            key={field}
            label={label}
            value={classes[field]}
            update={(n) => patch({ [field]: n })}
          />
        ))}
        {inbound && (
          <>
            <Numeric
              required
              label="학교 도착 후 강의실까지"
              unit="min"
              value={classes.walkToClassMin}
              onValue={(walkToClassMin) => patch({ walkToClassMin })}
            />
            <Numeric
              required
              label="수업 전 여유"
              unit="min"
              value={classes.bufferMin}
              onValue={(bufferMin) => patch({ bufferMin })}
            />
          </>
        )}
        {outbound && (
          <Numeric
            required
            label="수업 후 승차장까지"
            unit="min"
            value={classes.walkToStopMin}
            onValue={(walkToStopMin) => patch({ walkToStopMin })}
          />
        )}
      </div>
      <Fold
        title="요일별 수업 시각 변경"
        subtitle={
          Object.keys(byWeekday).length ? Object.keys(byWeekday).length + "개 요일" : undefined
        }
      >
        <small>
          선택한 요일에서 바꾼 시각만 두 학기에 적용해요. 빈칸은 위의 공통 시각을 따릅니다.
          학기·날짜별 차이는 경로 예외에서 설정하세요.
        </small>
        <div className="weekday-picks">
          {dayLabels.map((day, i) => (
            <Toggle
              key={day}
              size="sm"
              aria-label={day + "요일 시각 예외"}
              pressed={!!byWeekday[i + 1]}
              onClick={() => {
                const copy = { ...byWeekday };
                if (copy[i + 1]) delete copy[i + 1];
                else copy[i + 1] = {};
                update({ ...value, byWeekday: copy });
              }}
            >
              {day}
            </Toggle>
          ))}
        </div>
        {Object.keys(byWeekday).map((k) => {
          const n = Number(k),
            label = dayLabels[n - 1] + "요일";
          const changes = byWeekday[n];
          return (
            <div className="substack inset" key={k}>
              <strong>{label}</strong>
              <div className="fields">
                {clocks.map(([field, title]) => (
                  <TimeInput
                    key={field}
                    required={false}
                    label={title}
                    ariaLabel={label + " " + title}
                    hint={"공통 " + (clockTime(classes[field]) || "미정")}
                    value={changes[field] ?? null}
                    update={(v) => {
                      const copy = { ...changes };
                      if (v === null) delete copy[field];
                      else copy[field] = v;
                      update({ ...value, byWeekday: { ...byWeekday, [n]: copy } });
                    }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </Fold>
    </section>
  );
}
