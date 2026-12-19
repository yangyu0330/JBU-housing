import { useState } from "react";
import { repeatPlan, type Track } from "@/domain/projection";
import type { CostRow } from "@/domain/types";
import type { WorkInput } from "@/domain/work";

export type WorkSettings = WorkInput & { from: string; to: string };
export type Tracks = { A: Track; B: Track };
export type PlanList = { rows: CostRow[]; name: (r: CostRow) => string };
export function planOptions({ rows, name }: PlanList, id: string) {
  const options = rows.map((r) => [r.id, name(r)] as const);
  if (!rows.some((r) => r.id === id))
    options.unshift([id, id ? "비교 제외 · 다시 선택" : "계획 선택"]);
  return options;
}
export function usePlanning() {
  const [work, setWork] = useState<WorkSettings>();
  const [tracks, setTracks] = useState<Tracks>();
  function start(rows: CostRow[]) {
    const from = rows.find((r) => r.terms.every((t) => t.kind === "home"))?.id ?? rows[0]?.id ?? "";
    const to =
      rows.find((r) => r.id !== from && r.terms.some((t) => t.kind === "rent"))?.id ??
      rows.find((r) => r.id !== from)?.id ??
      "";
    return { from, to };
  }
  return {
    work,
    tracks,
    setWork,
    setTracks,
    startWork(rows: CostRow[]) {
      if (!work) setWork({ ...start(rows), wageKrw: null, weeks: null, weeklyHundredths: null });
    },
    startTracks(rows: CostRow[]) {
      if (!tracks) {
        const { from, to } = start(rows);
        setTracks({ A: repeatPlan(from), B: repeatPlan(to || from) });
      }
    },
    reset() {
      setWork(undefined);
      setTracks(undefined);
    },
  };
}
export type Planning = ReturnType<typeof usePlanning>;
