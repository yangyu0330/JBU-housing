import type { weekPlan } from "@/domain/student-week";
import { dateLabel, dayLabels, duration, won } from "@/lib/format";

type Plan = ReturnType<typeof weekPlan>;

function difference(a: number | null, b: number | null, format: typeof won) {
  return a === null || b === null ? null : format(Math.abs(a - b));
}
export function WeekStrip({
  week,
  other,
  jump,
}: {
  week: Plan;
  other: Plan | null;
  jump: (day: number) => void;
}) {
  const minutes = other && difference(week.minutes, other.minutes, duration);
  const cost = other && difference(week.cost, other.cost, won);
  const anyTime = week.days.some((d) => d.known?.length || d.other.length);
  const unknown = week.days.some((d) => d.school && !d.known?.length);
  if (!anyTime && !cost && !minutes) return null;
  return (
    <section className="ai-week-summary substack" aria-label="한 주 빠르게 보기">
      {(cost || minutes) && (
        <strong>
          이 주의 차이 ·{" "}
          {[minutes && "이동 " + minutes, cost && "교통비 " + cost].filter(Boolean).join(" · ")}
        </strong>
      )}
      {anyTime && (
        <>
          <div className="ai-week-strip">
            <div className="ai-week-axis" aria-hidden="true">
              {[0, 6, 12, 18, 24].map((n) => (
                <span key={n}>{n}</span>
              ))}
            </div>
            {week.days.map((d, i) => {
              const title = dayLabels[i] + "요일";
              const slots = [
                ...(d.known ?? []).flatMap((c) =>
                  c.startMin === null || c.endMin === null
                    ? []
                    : [{ kind: "class", start: c.startMin, end: c.endMin }],
                ),
                ...d.other.map((a) => ({
                  kind: a.kind,
                  start: a.startMin,
                  end: a.nextDay ? 1440 : a.endMin,
                })),
              ];
              const text = [
                d.school ? "등교" : "등교 없음",
                d.other.length ? "근로·기타 일정 있음" : "",
                ...(d.gaps ?? []).map((g) => "공강 " + g.minutes + "분"),
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => jump(i)}
                  aria-label={dateLabel(d.date) + " " + title + ", " + text + ", 상세 보기"}
                >
                  <b>{dayLabels[i]}</b>
                  <span className="ai-week-hours" aria-hidden="true">
                    {slots.map((slot, j) => (
                      <i
                        key={j}
                        data-kind={slot.kind}
                        style={{
                          top: slot.start / 14.4 + "%",
                          height: (slot.end - slot.start) / 14.4 + "%",
                        }}
                      />
                    ))}
                    {d.school && !d.known?.length && <em>?</em>}
                  </span>
                </button>
              );
            })}
          </div>
          <small className="ai-week-key">
            <span>
              <i data-kind="class" />
              수업
            </span>
            <span>
              <i data-kind="shift" />
              근로
            </span>
            <span>
              <i data-kind="other" />
              기타
            </span>
            {unknown && <span>? 수업별 시각 미확인</span>}
          </small>
          <small>요일을 누르면 그날의 이동과 공강을 볼 수 있어요.</small>
        </>
      )}
    </section>
  );
}
