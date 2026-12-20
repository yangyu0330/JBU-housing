import { useState } from "react";
import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Numeric, validate } from "@/components/ui/fields";
import type { Area, ComparisonInput, CostRow } from "@/domain/types";
import { shortWon } from "@/lib/format";
import { roomLabel, type Change } from "../compare/model";

type Props = { input: ComparisonInput; rows: CostRow[]; areas: Area[]; change: Change };

// A single default amount can only resolve the gap for a straightforward lease and trip.
// Plans with per-month edits, shared charges or custom routes use the full editor.
export function MissingRoomCosts({ input, rows, areas, change }: Props) {
  const [active, setActive] = useState<string>();
  const [bills, setBills] = useState<number | null>(null);
  const [fare, setFare] = useState<number | null>(null);
  const drafts = input.rent.choices.flatMap((room) => {
    const row = rows.find(
      (r) =>
        r.annualKrw === null &&
        r.terms.every((leg) => leg.kind === "rent" && leg.roomId === room.id),
    );
    if (
      !row ||
      room.edits?.length ||
      room.sharing ||
      room.gapTrip ||
      room.pass ||
      room.overrides?.length ||
      input.common?.some((line) => line.roomId === room.id)
    )
      return [];
    const unknown = (item: string) =>
      row.lines.some((line) => line.item === item && line.krw === null);
    const needsBills =
      unknown("bills") &&
      (room.monthlyBillsKrw === undefined
        ? input.rent.monthlyBillsKrw === null
        : room.monthlyBillsKrw === null);
    const needsFare = unknown("travel") && room.dailyKrw === null && !room.journey;
    if (!needsBills && !needsFare) return [];
    const label = [needsBills && "관리비", needsFare && "왕복비"].filter(Boolean).join("·");
    const rent = row.lines.find((line) => line.item === "rent" && line.roomId === room.id)?.krw;
    return [
      {
        id: room.id,
        name: roomLabel(room, areas, input.rent.choices),
        needsBills,
        needsFare,
        label,
        rent,
      },
    ];
  });
  if (!drafts.length) return null;
  const draft = drafts.find((d) => d.id === active);
  return (
    <section className="card substack missing-room" aria-label="남은 비용 입력">
      {rows.length === 1 && drafts[0].rent != null ? (
        <strong>선택한 기간의 월세만 {shortWon(drafts[0].rent)}이에요.</strong>
      ) : (
        <strong>비어 있는 비용을 입력하면 연간 합계에 반영돼요.</strong>
      )}
      {drafts.map(({ id, name, label }) => (
        <Button
          key={id}
          variant="secondary"
          aria-label={name + " · " + label + " 입력"}
          aria-haspopup="dialog"
          onClick={() => {
            setBills(null);
            setFare(null);
            setActive(id);
          }}
        >
          <PenLine /> {name} <span>{label} 입력</span>
        </Button>
      ))}
      {draft && (
        <Modal title={draft.label + " 입력"} onClose={() => setActive(undefined)}>
          <form
            className="stack"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!validate(event.currentTarget)) return;
              change((w) => {
                const room = w.input.rent.choices.find((r) => r.id === draft.id)!;
                if (draft.needsBills && bills !== null) room.monthlyBillsKrw = bills;
                if (draft.needsFare && fare !== null) room.dailyKrw = fare;
              });
              setActive(undefined);
            }}
          >
            <strong>{draft.name}</strong>
            <p className="muted">아는 금액만 입력하세요. 추가 비용이 없으면 0을 입력하세요.</p>
            {draft.needsBills && (
              <Numeric label="월 관리비·공과금" unit="man" value={bills} onValue={setBills} />
            )}
            {draft.needsFare && <Numeric label="하루 왕복비" value={fare} onValue={setFare} />}
            <div className="actions">
              <Button variant="outline" onClick={() => setActive(undefined)}>
                취소
              </Button>
              <Button type="submit" disabled={bills === null && fare === null}>
                결과에 반영
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
