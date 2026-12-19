import { useState } from "react";
import { BriefcaseBusiness, CalendarDays, ChevronRight, type LucideIcon } from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import type { Comparison, ComparisonInput, CostRow } from "@/domain/types";
import { type Planning } from "./state";
import { YearsPanel } from "./years-panel";
import { WorkPanel } from "./work-panel";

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
    <button
      type="button"
      className="plan-tool"
      onClick={open}
      aria-label={title}
      aria-haspopup="dialog"
    >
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
};
export function PlanningTools({ input, result, name, planning }: Props) {
  const [panel, open] = useState<"work" | "years">();
  const close = () => open(undefined);
  const { rows } = result;
  return (
    <section className="card stack plan-tools">
      <h2>생활비와 계약 계획</h2>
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
      </div>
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
