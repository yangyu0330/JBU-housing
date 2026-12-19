import { useState } from "react";
import { Numeric, Select } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { workBudget } from "@/domain/work";
import { duration, won } from "@/lib/format";
import { type PlanList, type WorkSettings, planOptions } from "./state";

function hours(value: number) {
  if (value > 0 && value < 0.05) return "0.1시간 미만";
  return value.toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "시간";
}

export function WorkPanel({
  rows,
  name,
  work,
  update,
}: PlanList & { work: WorkSettings; update: (v: WorkSettings) => void }) {
  const [serial, reset] = useState(0);
  const patch = (values: Partial<WorkSettings>) => update({ ...work, ...values });
  const a = rows.find((r) => r.id === work.from);
  const b = rows.find((r) => r.id === work.to);
  function summary() {
    if (!a || !b || a.id === b.id)
      return <p className="warn">비교할 수 있는 두 계획을 선택해 주세요.</p>;
    try {
      const {
        delta,
        savedMin,
        minRequired,
        hours: annualHours,
        weeklyHours,
        extraMin,
        incomeKrw,
        uncoveredKrw,
      } = workBudget(a, b, work);
      const travel =
        savedMin === null
          ? "양쪽 왕복 시간을 입력하면 이동시간을 비교할 수 있어요."
          : savedMin === 0
            ? "등하교 시간이 같아요."
            : "등하교 시간이 연 " +
              duration(Math.abs(savedMin)) +
              (savedMin > 0 ? " 줄어요." : " 늘어요.");
      if (delta === null)
        return (
          <>
            <p className="warn">두 계획의 연간 지출을 먼저 확인해 주세요.</p>
            <p>{travel}</p>
          </>
        );
      if (delta <= 0)
        return (
          <>
            <p className="note">
              {delta === 0
                ? "두 계획의 지출이 같아요."
                : "연 " + won(-delta) + "을 아낄 수 있어요."}{" "}
              추가 근무가 필요 없어요.
            </p>
            <p>{travel}</p>
          </>
        );
      return (
        <>
          <div className="plan-highlight">
            <span>연 {won(delta)} 추가 지출</span>
            <strong>
              {annualHours === null
                ? "시급을 입력해 주세요"
                : weeklyHours === null
                  ? "연 " + hours(annualHours)
                  : "주 약 " + hours(weeklyHours)}
            </strong>
            {minRequired !== null && (
              <span>
                연간 최소 {duration(minRequired)}
                {work.weeks !== null && " · " + work.weeks + "주 기준"}
              </span>
            )}
          </div>
          <div className="substack">
            <p>
              {travel}{" "}
              {savedMin !== null &&
                savedMin > 0 &&
                extraMin !== null &&
                (extraMin === 0
                  ? "줄어든 시간이 필요 근무시간 이상이에요."
                  : "이동에서 줄어든 시간 외에 " + duration(extraMin) + "이 더 필요해요.")}
            </p>
            {incomeKrw !== null && uncoveredKrw !== null && (
              <p className="note">
                입력한 시간으로 연 {won(incomeKrw)} 수령 예상 ·{" "}
                <strong>
                  {uncoveredKrw > 0 ? won(uncoveredKrw) + " 부족" : "추가 지출 충당 가능"}
                </strong>
              </p>
            )}
          </div>
        </>
      );
    } catch (e) {
      return <p className="error">{(e as Error).message}</p>;
    }
  }
  return (
    <div className="stack plan-inputs">
      <p>더 드는 주거비를 마련하려면 얼마나 일해야 할까요?</p>
      <div className="fields">
        <Select
          label="기준 계획"
          value={work.from}
          options={planOptions({ rows, name }, work.from)}
          onValue={(from) => patch({ from, to: from === work.to ? work.from : work.to })}
        />
        <Select
          label="바꿀 계획"
          value={work.to}
          options={planOptions({ rows, name }, work.to)}
          onValue={(to) => patch({ to, from: to === work.from ? work.to : work.from })}
        />
      </div>
      <p className="warn plan-edit-warning" role="status">
        수정 중 · 잘못 입력한 항목은 마지막으로 확인한 값으로 계산해요.
      </p>
      <div className="stack" aria-live="polite">
        {summary()}
      </div>
      <div className="fields" key={serial}>
        <Numeric
          label="실수령 시급"
          min={1}
          value={work.wageKrw}
          onValue={(wageKrw) => patch({ wageKrw })}
        />
        <Numeric
          label="일할 주 수"
          unit="weeks"
          value={work.weeks}
          onValue={(weeks) => patch({ weeks })}
        />
        <Numeric
          label="주당 가능한 근무 시간"
          unit="hours"
          value={work.weeklyHundredths}
          onValue={(weeklyHundredths) => patch({ weeklyHundredths })}
          placeholder="선택"
        />
      </div>
      <small>
        필요 시간은 연간 차액을 시급으로 나눠 구해요. 연간 최소 시간은 분 단위로 올려요. 절약한
        이동시간을 모두 일할 수 있다고 가정하지 않으며 예상 소득은 연간 비교에서 빼지 않아요.
      </small>
      <div className="actions">
        <Button
          variant="secondary"
          onClick={() => {
            reset((n) => n + 1);
            patch({ wageKrw: 12000, weeks: 30, weeklyHundredths: 8 * 100 });
          }}
        >
          시급·시간 예시
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            reset((n) => n + 1);
            patch({ wageKrw: null, weeks: null, weeklyHundredths: null });
          }}
        >
          입력 지우기
        </Button>
      </div>
    </div>
  );
}
