import { useState } from "react";
import { CalendarRange, ChevronDown, Plus, ReceiptText } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Numeric, Remove, Select } from "@/components/ui/fields";
import { sum } from "@/domain/amounts";
import { firstYm } from "@/config";
import { setCharge, chargeKeys } from "@/domain/lease";
import type {
  Charge,
  LeaseLedger,
  LeaseSpan,
  MonthBill,
  MonthEdit,
  RentalChoice,
} from "@/domain/types";
import { cn, dateLabel, month, shortWon, won } from "@/lib/format";
import { presetSpan, schoolSpans, yearMonths } from "./model";

export function Spans({
  spans,
  update,
  problem,
}: {
  spans: LeaseSpan[];
  update: (spans: LeaseSpan[]) => void;
  problem: string;
}) {
  const [preset, setPreset] = useState(() => {
    if (spans.length === 0) return "none";
    if (spans.length === 1)
      for (const n of [12, 24])
        if (spans[0].end === presetSpan(spans[0].start, n).end) return String(n);
    return "custom";
  });
  function choose(kind: string) {
    setPreset(kind);
    if (kind === "none") return update([]);
    if (kind === "terms") return update(schoolSpans());
    const start = spans[0]?.start || firstYm + "-01";
    if (kind === "custom") {
      if (!spans.length) update([presetSpan(start, 12)]);
      return;
    }
    update([presetSpan(start, Number(kind), spans[0]?.cycle)]);
  }
  function edit(i: number, patch: Partial<LeaseSpan>) {
    const next = spans.map((span, index) => (index === i ? { ...span, ...patch } : span));
    if (
      patch.start &&
      /^\d{4}-\d{2}-\d{2}$/.test(patch.start) &&
      (preset === "12" || preset === "24")
    ) {
      next[i] = presetSpan(patch.start, Number(preset), next[i].cycle);
    }
    if (patch.end !== undefined) setPreset("custom");
    update(next);
  }
  return (
    <section className="stack">
      <h3>
        <CalendarRange />
        계약기간
      </h3>
      <div className="segmented">
        {[
          ["12", "12개월"],
          ["24", "24개월"],
          ["terms", "학기만"],
          ["custom", "직접 설정"],
          ["none", "기간 미정"],
        ].map(([kind, label]) => (
          <Toggle pressed={preset === kind} key={kind} onClick={() => choose(kind)}>
            {label}
          </Toggle>
        ))}
      </div>
      {preset === "terms" && (
        <p className="muted">
          학사일정을 기준으로 넣었어요. 실제 계약일을 확인하고 계약하지 않는 학기는 삭제해 주세요.
        </p>
      )}
      {spans.map((span, i) => (
        <div className="inset substack" key={i}>
          <div className="row">
            <strong>계약 구간 {i + 1}</strong>
            <Remove
              label={"계약 구간 " + (i + 1) + " 삭제"}
              onClick={() => {
                setPreset(spans.length === 1 ? "none" : "custom");
                update(spans.filter((_, j) => i !== j));
              }}
            />
          </div>
          <div className="fields date-fields">
            <label className="field">
              시작일
              <input
                type="date"
                aria-label={"계약 " + (i + 1) + " 시작일"}
                required
                value={span.start}
                onChange={(e) => edit(i, { start: e.target.value })}
              />
            </label>
            <label className="field">
              종료일
              <input
                type="date"
                aria-label={"계약 " + (i + 1) + " 종료일"}
                required
                min={span.start}
                value={span.end}
                onChange={(e) => edit(i, { end: e.target.value })}
              />
            </label>
          </div>
          <Select<LeaseSpan["cycle"]>
            label="납부 기준"
            value={span.cycle}
            options={[
              ["calendar", "달력 기준"],
              ["anniversary", "계약일 기준 · 매월 같은 날"],
            ]}
            onValue={(cycle) => edit(i, { cycle })}
          />
        </div>
      ))}
      {problem && (
        <p className="error" role="alert" tabIndex={-1} data-invalid="true">
          {problem}
        </p>
      )}
      {spans.length > 0 ? (
        <Button
          variant="outline"
          onClick={() => {
            setPreset("custom");
            update([...spans, { start: "", end: "", cycle: "calendar" }]);
          }}
        >
          <Plus />
          계약 구간 추가
        </Button>
      ) : (
        <p className="muted">기간을 정하기 전까지 월세와 등교 경로의 합계는 미정으로 남아요.</p>
      )}
    </section>
  );
}

type Key = (typeof chargeKeys)[number];
const chargeLabels = { rent: "월세", bills: "관리비·공과금" };
type Rate = "unknown" | "standard" | "zero" | "fixed";
function ChargeField({
  ym,
  field,
  value,
  previous,
  set,
}: {
  ym: string;
  field: Key;
  value: Charge;
  previous?: Charge;
  set: (value: Charge) => void;
}) {
  const [direct, setDirect] = useState(false);
  const current =
    direct || (typeof value === "number" && value > 0)
      ? "fixed"
      : value === 0
        ? "zero"
        : value === null
          ? "unknown"
          : "standard";
  const label = chargeLabels[field];
  return (
    <div className="substack">
      <Select<Rate>
        label={label}
        ariaLabel={ym + " " + label}
        value={current}
        options={[
          ["unknown", "미정"],
          ["standard", "전액"],
          ["zero", "없음"],
          ["fixed", "직접 금액"],
        ]}
        onValue={(v) => {
          setDirect(v === "fixed");
          set(v === "standard" ? "standard" : v === "zero" ? 0 : null);
        }}
      />
      {current === "fixed" && (
        <Numeric
          label={label + " 직접 금액"}
          ariaLabel={ym + " " + label + " 직접 금액"}
          value={typeof value === "number" ? value : null}
          onValue={set}
        />
      )}
      {previous !== undefined && (
        <Button
          variant="outline"
          onClick={() => {
            setDirect(false);
            set(previous);
          }}
        >
          이전 {previous === "standard" ? "전액" : won(previous)} 유지
        </Button>
      )}
    </div>
  );
}
function standard(edit: MonthEdit | undefined, field: Key, m: MonthBill): Charge {
  return edit?.[field] === undefined ? (m.coverage === "full" ? "standard" : null) : edit[field];
}

export function Billing({
  ledger,
  room,
  update,
}: {
  ledger: LeaseLedger;
  room: RentalChoice;
  update: (edits: MonthEdit[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState("");
  const charges = ledger.allCharges;
  const last = charges.at(-1)!;
  const months = [
    ...charges.filter((m) => m.ym < firstYm),
    ...ledger.months,
    ...charges.filter((m) => m.ym > yearMonths.at(-1)!),
  ];
  const rent = sum(ledger.months.map((m) => m.rentKrw)),
    bills = sum(ledger.months.map((m) => m.billsKrw));
  const todo = months.filter(
    (m) =>
      m.coverage !== "outside" &&
      (m.reconfirm?.length ||
        (m.coverage === "partial" &&
          chargeKeys.some(
            (key) =>
              standard(
                room.edits?.find((e) => e.ym === m.ym),
                key,
                m,
              ) === null,
          ))),
  );
  const checked = selected.filter((ym) => charges.some((m) => m.ym === ym));
  function bulk(value: Charge, list: string[], fields: Key[]) {
    let edits = room.edits ?? [];
    for (const ym of list) for (const key of fields) edits = setCharge(edits, ym, key, value);
    update(edits);
    setSelected([]);
    setEditing("");
  }
  return (
    <section className="stack">
      <h3>
        <ReceiptText />
        월별 요금 확인
      </h3>
      <p>
        전체 계약 {charges.length}개 청구월 · 마지막 회차 {last.periods[0].start} 시작
        {room.sharing && (
          <strong className="block">이 표의 금액은 분담 전 방 전체 기준이에요.</strong>
        )}
      </p>
      {!!todo.length && (
        <div className="warn">
          <p>
            {todo.map((m) => m.ym).join(", ")} · 부분 회차 또는 변경된 기간의 요금을 확인해 주세요.
          </p>
          <Button
            variant="outline"
            onClick={() =>
              bulk(
                "standard",
                todo.map((m) => m.ym),
                ["rent", "bills"],
              )
            }
          >
            확인할 달 모두 전액
          </Button>
        </div>
      )}
      <small>
        — 청구 없음 · 0원 면제 · 미정은 확인 필요. 개강 전과 학년도 이후는 따로 표시해요.
      </small>
      <div className="bill-table">
        <div className="bill-head">
          <span>청구월</span>
          <span>월세</span>
          <span>관리비·공과금</span>
        </div>
        {months.map((m) => {
          const ym = m.ym,
            edit = room.edits?.find((e) => e.ym === ym);
          const outside = m.coverage === "outside",
            active = editing === ym;
          const inYear = yearMonths.includes(ym);
          const label = inYear ? month(ym) : ym;
          return (
            <div className={cn("bill", outside && "outside", !inYear && "other-year")} key={ym}>
              <div className="bill-line">
                {!outside && (
                  <CheckField
                    checked={checked.includes(ym)}
                    onCheck={(on) =>
                      setSelected(on ? [...checked, ym] : checked.filter((v) => v !== ym))
                    }
                  >
                    <span className="sr-only">{ym} 일괄 선택</span>
                  </CheckField>
                )}
                {outside ? (
                  <div className="bill-values">
                    <span>{label}</span>
                    <span>—</span>
                    <span>—</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="bill-values"
                    aria-label={ym + " 요금 수정"}
                    aria-expanded={active}
                    onClick={() => setEditing(active ? "" : ym)}
                  >
                    <span>
                      {label}
                      {!inYear && <small>{ym < firstYm ? "개강 전" : "잔여"}</small>}
                      {m.coverage === "partial" && <small>부분</small>}
                      {!!m.reconfirm?.length && <small className="error">재확인</small>}
                    </span>
                    <span>{shortWon(m.rentKrw)}</span>
                    <span>{shortWon(m.billsKrw)}</span>
                    <ChevronDown />
                  </button>
                )}
              </div>
              {active && !outside && (
                <div className="bill-editor substack">
                  {m.periods.map((p) => (
                    <small key={p.start}>
                      {dateLabel(p.start)} ~ {dateLabel(p.end)}
                    </small>
                  ))}
                  {m.reconfirm?.length && (
                    <p className="error">
                      적용 기간이 달라졌어요. 이전 금액을 유지하거나 다시 정해 주세요.
                    </p>
                  )}
                  <div className="fields">
                    {chargeKeys.map((field) => (
                      <ChargeField
                        key={ym + field}
                        ym={ym}
                        field={field}
                        value={standard(edit, field, m)}
                        previous={edit?.previous?.[field]}
                        set={(value) => update(setCharge(room.edits ?? [], ym, field, value))}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {checked.length > 0 && (
        <div className="inset substack">
          <strong>선택한 {checked.length}개월 일괄 적용</strong>
          {(
            [
              ["월세와 관리비", ["rent", "bills"]],
              ["월세만", ["rent"]],
              ["관리비만", ["bills"]],
            ] as [string, Key[]][]
          ).map(([name, keys]) => (
            <div className="row wrap-row" key={name}>
              {name}
              <div className="actions">
                <Button variant="outline" onClick={() => bulk("standard", checked, keys)}>
                  전액
                </Button>
                <Button variant="outline" onClick={() => bulk(0, checked, keys)}>
                  면제
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="note substack">
        <p>
          학년도 월세 {won(rent)} + 관리비·공과금 {won(bills)}
        </p>
        <strong>합계 {won(sum([rent, bills]))}</strong>
        <small>
          학년도 이후 남은 월세 {won(ledger.remainingRentKrw)} · 관리비{" "}
          {won(ledger.remainingBillsKrw)}
        </small>
      </div>
    </section>
  );
}
