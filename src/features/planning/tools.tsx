import { useState, useContext } from "react";
import { DecisionLinks } from "../decision/navigation";
import {
  BriefcaseBusiness,
  CalendarDays,
  ChevronRight,
  Building2,
  ChartNoAxesCombined,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Fold, Select } from "@/components/ui/fields";
import { roomLabel } from "@/features/compare/model";
import type { RoomActions } from "@/features/compare/row-details";
import type { Area, Comparison, ComparisonInput, CostRow, Filtered } from "@/domain/types";
import { type Planning } from "./state";
import { YearsPanel } from "./years-panel";
import { WorkPanel } from "./work-panel";
import { TimingPanel } from "./timing-panel";

function Tool({
  icon: Icon,
  title,
  note,
  open,
}: {
  icon: LucideIcon;
  title: string;
  note: string;
  open: () => void;
}) {
  return (
    <button className="plan-tool" type="button" aria-haspopup="dialog" onClick={open}>
      <i>
        <Icon aria-hidden="true" />
      </i>
      <span>
        <strong>{title}</strong>
        <small>{note}</small>
      </span>
      <ChevronRight aria-hidden="true" />
    </button>
  );
}
type Props = {
  input: ComparisonInput;
  result: Comparison;
  name: (row: CostRow) => string;
  planning: Planning;
  showPublic: () => void;
  areas: Area[];
  filtered: Filtered | null;
  openRoom: RoomActions["openRoom"];
  add: () => void;
};
export function PlanningTools({
  input,
  result,
  name,
  planning,
  showPublic,
  areas,
  filtered,
  openRoom,
  add,
}: Props) {
  const [panel, open] = useState<"work" | "years" | "timing">();
  const close = () => open(undefined);
  const jump = useContext(DecisionLinks);
  const { rows } = result;
  const rooms = input.rent.choices.filter((r) =>
    rows.some((row) => Object.hasOwn(result.ledgers[row.id], r.id)),
  );
  const [choice, pick] = useState("");
  const selected = rooms.find((r) => r.id === choice) ?? rooms[0];
  return (
    <section className="card stack plan-tools">
      <h2>생활비와 계약 계획</h2>
      <Fold
        title={
          <span className="plan-fold-title">
            <UsersRound />
            공동 자취·보증금 대출
          </span>
        }
      >
        {selected ? (
          <>
            <Select
              label="분담·대출을 계산할 방"
              value={selected.id}
              onValue={pick}
              options={rooms.map((r) => [r.id, roomLabel(r, areas, input.rent.choices)] as const)}
            />
            <div className="actions wrap-row">
              <Button onClick={() => openRoom(selected, true, true)}>복사해서 비교</Button>
              <Button variant="outline" onClick={() => openRoom(selected, false, true)}>
                이 방에 설정
              </Button>
            </div>
            <small>복사하면 원래 견적을 유지하고 내 분담액과 대출이자를 비교할 수 있어요.</small>
          </>
        ) : (
          <>
            <p>비교할 방을 추가하면 비용을 나누거나 보증금 이자를 계산할 수 있어요.</p>
            <Button variant="secondary" onClick={add}>
              분담할 방 추가
            </Button>
          </>
        )}
      </Fold>
      <div className="plan-options">
        <Tool
          icon={BriefcaseBusiness}
          title="아르바이트 계산"
          note="추가 지출에 필요한 시간"
          open={() => {
            planning.startWork(rows);
            open("work");
          }}
        />
        <Tool
          icon={CalendarDays}
          title="4년 누적 비용"
          note="학년별로 살 곳 바꾸기"
          open={() => {
            planning.startTracks(rows);
            open("years");
          }}
        />
        <Tool
          icon={Building2}
          title="공공임대 공고"
          note="고양·양주 LH 임대조건"
          open={showPublic}
        />
        <Tool
          icon={ChartNoAxesCombined}
          title="계약 시기 분석"
          note="5년 월세지수와 내 조건"
          open={() => open("timing")}
        />
      </div>
      {panel === "timing" && (
        <Modal title="계약 시기 분석" onClose={close} wide>
          {jump && (
            <Button
              variant="secondary"
              onClick={() => {
                close();
                jump({ tab: "history", term: 1 });
              }}
            >
              수경재 발표 전후 계약 보기
            </Button>
          )}
          <TimingPanel areas={areas} filtered={filtered} />
        </Modal>
      )}
      {panel === "work" && planning.work && (
        <Modal title="아르바이트 계산" onClose={close}>
          <WorkPanel name={name} rows={rows} work={planning.work} update={planning.setWork} />
        </Modal>
      )}
      {panel === "years" && planning.tracks && (
        <Modal title="4년 누적 비용" onClose={close} wide>
          <YearsPanel
            name={name}
            input={input}
            result={result}
            tracks={planning.tracks}
            update={planning.setTracks}
          />
        </Modal>
      )}
    </section>
  );
}
