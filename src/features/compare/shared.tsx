import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Add, Fold, Numeric, Remove, Select } from "@/components/ui/fields";
import { firstYm } from "@/config";
import { buildLeaseLedger } from "@/domain/lease";
import { sum } from "@/domain/amounts";
import type { Area, SharedBill } from "@/domain/types";
import { won } from "@/lib/format";
import { type Snapshot, type Change, roomLabel } from "./model";

export function SharedCharges({
  w,
  areas,
  change,
}: {
  w: Snapshot;
  areas: Area[];
  change: Change;
}) {
  const { rent, common = [] } = w.input;
  const { options, error } = useMemo(() => {
    try {
      return {
        options: rent.choices.flatMap((r) => {
          const ledger = buildLeaseLedger(r, firstYm, [], rent.monthlyBillsKrw);
          return (ledger?.months ?? [])
            .filter((m) => m.coverage !== "outside")
            .map((m) => ({
              roomId: r.id,
              name: roomLabel(r, areas, rent.choices),
              ym: m.ym,
              krw: sum([m.rentKrw, m.billsKrw]),
            }));
        }),
        error: "",
      };
    } catch (e) {
      return { options: [], error: e instanceof Error ? e.message : "금액을 확인해 주세요." };
    }
  }, [rent, areas]);
  function update(i: number, patch: Partial<SharedBill>) {
    change((d) => {
      d.input.common![i] = { ...d.input.common![i], ...patch };
    });
  }
  return (
    <Fold title="모든 계획의 공통 부담" subtitle={common.length ? common.length + "건" : undefined}>
      <p className="muted">
        어디에 살아도 내야 할 금액만 기록하세요. 방의 청구월을 연결하면 해당 월세와 관리비 전액을
        비교비용에서 한 번 빼요.
      </p>
      {error && (
        <p role="alert" data-invalid="true" tabIndex={-1} className="error">
          {error}
        </p>
      )}
      {common.map((bill, i) => {
        const current = options.find((o) => o.ym === bill.ym && o.roomId === bill.roomId);
        const key = bill.roomId ? bill.roomId + "@" + bill.ym : "";
        return (
          <div className="inset stack" key={i}>
            <div className="row">
              <strong>공통 부담 {i + 1}</strong>
              <Remove
                label={"공통 부담 " + (i + 1) + " 삭제"}
                onClick={() =>
                  change((d) => (d.input.common = d.input.common!.filter((_, j) => i !== j)))
                }
              />
            </div>
            <label className="field">
              항목 이름
              <input
                aria-label="공통 부담 이름"
                required
                maxLength={32}
                value={bill.label}
                onChange={(e) => update(i, { label: e.target.value })}
              />
            </label>
            <Select
              label="연결할 청구"
              value={key}
              options={[
                ["", "별도 금액 입력"],
                ...options
                  .filter(
                    (o) =>
                      current === o || !common.some((c) => c.roomId === o.roomId && c.ym === o.ym),
                  )
                  .map(
                    (o) =>
                      [o.roomId + "@" + o.ym, o.name + " · " + o.ym + " · " + won(o.krw)] as const,
                  ),
              ]}
              onValue={(value) => {
                const match = options.find((o) => o.roomId + "@" + o.ym === value);
                update(i, { roomId: match?.roomId, ym: match?.ym, krw: match?.krw ?? null });
              }}
            />
            {key ? (
              <div className="substack">
                <p>연결 금액 {won(bill.krw)}</p>
                {current && current.krw !== null && current.krw !== bill.krw && (
                  <Button variant="outline" onClick={() => update(i, { krw: current.krw })}>
                    변경된 청구액 {won(current.krw)}으로 확인
                  </Button>
                )}
                {(!current || current.krw === null || current.krw !== bill.krw) && (
                  <p className="error" data-invalid="true" tabIndex={-1}>
                    연결한 요금이 바뀌었거나 미정이에요. 요금을 확인하고 다시 선택해 주세요.
                  </p>
                )}
              </div>
            ) : (
              <Numeric
                label="공통 부담 금액"
                value={bill.krw}
                onValue={(krw) => update(i, { krw })}
              />
            )}
          </div>
        );
      })}
      <Add
        onClick={() =>
          change((d) => {
            d.input.common ??= [];
            d.input.common.push({ label: "기존 계약", krw: null });
          })
        }
      >
        공통 부담 추가
      </Add>
    </Fold>
  );
}
