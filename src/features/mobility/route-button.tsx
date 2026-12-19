"use client";
import dynamic from "next/dynamic";
import { createContext, useState } from "react";
import { Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import type { Journey } from "@/domain/journey";
import type { CostRow, RouteInput, RouteOverride, Schedule } from "@/domain/types";

export const ApplicableDates = createContext<readonly string[] | undefined>(undefined);
export const ScheduleContext = createContext<Schedule | undefined>(undefined);
export type Target = {
  id: string;
  label: string;
  route: RouteInput;
  when?: RouteOverride["when"];
  overrides?: RouteOverride[];
  dates?: string[];
  passMonths?: string[] | null;
  apply: (value?: Journey) => void;
};
export function routeScope(rows: CostRow[], id: string) {
  const routes = rows.flatMap((r) => r.routes.filter((s) => s.routeId === id));
  const dates = routes.flatMap((s) => s.defaultDates);
  const months = routes.map((r) => r.passMonths);
  const same = months.every((m) => JSON.stringify(m) === JSON.stringify(months[0]));
  return { dates, passMonths: same ? months[0] : null };
}
const loadPlanner = () => import("./planner");
const Planner = dynamic(loadPlanner, {
  loading: () => <small role="status">경로 편집창을 여는 중…</small>,
});
export function RouteButton({ targets, quick = false }: { targets: Target[]; quick?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!targets.length) return null;
  const { route, label } = targets[0];
  const journey = route.journey;
  const title = quick ? "경로·셔틀 비교" : label + (journey ? " 경로 수정" : " 경로·셔틀 비교");
  return (
    <>
      {!quick && journey && (
        <div className="note substack">
          <b>방향별 경로 적용 중</b>
          <span>
            {journey.toSchool.shuttle
              ? "등교 " + journey.toSchool.shuttle.stop + "역 셔틀"
              : "등교 일반 경로"}{" "}
            ·{" "}
            {journey.fromSchool.shuttle
              ? "하교 " + journey.fromSchool.shuttle.stop + "역 셔틀"
              : "하교 일반 경로"}
          </span>
          {(journey.toSchool.shuttle || journey.fromSchool.shuttle) && (
            <small>운행 조건이 맞는 날만 셔틀을 쓰며 직접 넣은 편은 예상입니다.</small>
          )}
        </div>
      )}
      <Button
        variant={quick || journey ? "secondary" : "outline"}
        size={quick ? "normal" : "sm"}
        aria-label={title}
        aria-haspopup="dialog"
        onPointerEnter={() => void loadPlanner()}
        onFocus={() => void loadPlanner()}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setOpen(true);
        }}
      >
        <Route />
        {quick ? title : journey ? "경로 수정" : "경로·셔틀 비교"}
      </Button>
      {open && (
        <Modal title="경로·셔틀 비교" wide onClose={() => setOpen(false)}>
          <Planner targets={targets} close={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}
