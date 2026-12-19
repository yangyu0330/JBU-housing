import { useState } from "react";
import {
  Add,
  CheckField,
  Fold,
  MonthButtons,
  Numeric,
  Remove,
  Select,
} from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { extraLine } from "@/domain/plans";
import type { Extra } from "@/domain/types";
import { shortWon, won } from "@/lib/format";
import { yearMonths } from "./model";
import type { extraPreview } from "./extra-preview";

type OptionalAmount = number | null | undefined;
export function CostOption({
  label,
  value,
  onChange,
}: {
  label: string;
  value: OptionalAmount;
  onChange: (v: OptionalAmount) => void;
}) {
  const [last, setLast] = useState<OptionalAmount>(null);
  return (
    <div className="cost-option">
      <CheckField
        checked={value !== undefined}
        onCheck={(enabled) => {
          if (!enabled) setLast(value);
          onChange(enabled ? last : undefined);
        }}
      >
        {label}
      </CheckField>
      {value !== undefined ? (
        <div className="flex items-end gap-2">
          <Numeric className="flex-1" label={label + " 합계"} value={value} onValue={onChange} />
          <Button variant="outline" className="mb-px" onClick={() => onChange(0)}>
            지출 없음
          </Button>
        </div>
      ) : (
        <small>미반영</small>
      )}
    </div>
  );
}
type Inherit = OptionalAmount | "skip";
type Choice = "common" | "skip" | "unknown" | "zero" | "value";
export function InheritedCost({
  label,
  common,
  value,
  onChange,
  bills = false,
}: {
  label: string;
  common: OptionalAmount;
  value: Inherit;
  onChange: (v: Inherit) => void;
  bills?: boolean;
}) {
  const mode: Choice =
    value === undefined
      ? "common"
      : value === "skip"
        ? "skip"
        : value === null
          ? "unknown"
          : value === 0
            ? "zero"
            : "value";
  const [direct, setDirect] = useState(mode === "value");
  return (
    <div className="substack">
      <Select<Choice>
        label={label}
        value={direct ? "value" : mode}
        options={[
          ["common", "공통값 사용 · " + (common === undefined ? "미반영" : won(common))],
          ...(bills ? [] : [["skip", "이 방만 제외"] as const]),
          ["unknown", "미정"],
          ["zero", bills ? "별도 청구 없음" : "지출 없음"],
          ["value", "직접 입력"],
        ]}
        onValue={(kind) => {
          setDirect(kind === "value");
          onChange(
            kind === "common" ? undefined : kind === "zero" ? 0 : kind === "skip" ? "skip" : null,
          );
        }}
      />
      {direct && (
        <Numeric
          label={label + " 직접 입력"}
          value={typeof value === "number" ? value : null}
          onValue={onChange}
          hint={
            bills
              ? "관리비만 월세에 포함된 경우 전기·가스 등 별도 공과금만 넣어 주세요."
              : undefined
          }
        />
      )}
    </div>
  );
}

const frequencies = [
  ["once", "1회"],
  ["manual", "횟수 직접 입력"],
  ["schoolDay", "등교일당"],
  ["month", "월별"],
  ["term", "학기별"],
] as const;
export function Extras({
  items = [],
  onChange,
  preview,
  suggestedMonths,
  scope,
}: {
  items?: Extra[];
  onChange: (items: Extra[]) => void;
  preview: () => ReturnType<typeof extraPreview>;
  suggestedMonths?: string[];
  scope: string;
}) {
  function edit(index: number, changes: Partial<Extra>) {
    onChange(items.map((item, i) => (index === i ? { ...item, ...changes } : item)));
  }
  const cases = items.length ? preview() : [];
  return (
    <div className="substack">
      {items.map((item, index) => {
        let lines;
        try {
          const estimates = cases.map(({ label, days, termCount }) => ({
            label,
            ...extraLine(item, days, termCount),
          }));
          lines = estimates.every((l) => l.count === estimates[0].count)
            ? estimates.slice(0, 1)
            : estimates;
        } catch {
          lines = null;
        }
        return (
          <div className="inset stack" key={index}>
            <div className="row">
              <strong>
                {scope} 추가 항목 {index + 1}
              </strong>
              <Remove
                label={scope + " 항목 " + (index + 1) + " 삭제"}
                onClick={() => onChange(items.filter((_, i) => i !== index))}
              />
            </div>
            <div className="fields">
              <label className="field">
                항목 이름
                <input
                  aria-label="항목 이름"
                  placeholder="예) 식비 차이"
                  required
                  maxLength={32}
                  value={item.label}
                  onChange={(e) => edit(index, { label: e.target.value })}
                />
              </label>
              <Select<Extra["kind"]>
                label="구분"
                value={item.kind}
                options={[
                  ["expense", "지출"],
                  ["saving", "절감"],
                ]}
                onValue={(kind) => edit(index, { kind })}
              />
              <Numeric
                label="단가"
                value={item.unitKrw}
                onValue={(unitKrw) => edit(index, { unitKrw })}
              />
              <Select
                label="계산 기준"
                value={item.frequency}
                options={frequencies}
                onValue={(frequency) =>
                  edit(index, {
                    frequency,
                    count: frequency === "manual" ? 1 : undefined,
                    months: frequency === "month" ? suggestedMonths : undefined,
                  })
                }
              />
            </div>
            {item.frequency === "manual" && (
              <Numeric
                unit="count"
                label="적용 횟수"
                required
                value={item.count}
                onValue={(v) => edit(index, { count: v ?? 1 })}
              />
            )}
            {item.frequency === "month" && (
              <>
                <MonthButtons
                  months={item.months ?? []}
                  options={yearMonths}
                  onChange={(months) =>
                    edit(index, {
                      months: months.length ? months : undefined,
                      previousMonths: undefined,
                    })
                  }
                />
                {item.previousMonths && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      edit(index, { months: item.previousMonths, previousMonths: undefined })
                    }
                  >
                    계약 변경 전 적용 월 유지
                  </Button>
                )}
              </>
            )}
            {!lines ? (
              <p className="error" data-invalid="true" tabIndex={-1}>
                단가와 횟수의 합계가 너무 커요.
              </p>
            ) : (
              <div className="note substack">
                {item.frequency === "month" && !item.months
                  ? "적용할 월을 선택해 주세요."
                  : !lines.length
                    ? "이 항목을 적용할 거주 계획이 없어요."
                    : lines.map((line, i) => (
                        <span key={i}>
                          {lines.length > 1 && line.label + " · "}
                          {line.count + "회 · " + shortWon(line.krw)}
                        </span>
                      ))}
                <small>실제 출발일과 거주 학기를 반영한 예상 금액이에요.</small>
              </div>
            )}
          </div>
        );
      })}
      <Add
        onClick={() =>
          onChange([...items, { label: "", kind: "expense", unitKrw: null, frequency: "once" }])
        }
      >
        {scope} 비용·절감 추가
      </Add>
    </div>
  );
}
export function MoreCosts({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <Fold title="비용 더하기" subtitle={count ? count + "개 항목" : undefined}>
      <p className="muted">켜 둔 비용만 반영해요. 이미 왕복비에 넣은 이동은 다시 더하지 마세요.</p>
      {children}
    </Fold>
  );
}
