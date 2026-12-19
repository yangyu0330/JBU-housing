import { useState } from "react";
import { Select } from "@/components/ui/fields";
import type { Assessment, Slot, Status } from "@/domain/shuttle-backup";
import { clockTime } from "../mobility/class-times";

export const statusLabel: Record<Status, string> = {
  backup: "예비편 가능",
  single: "한 편만 가능",
  none: "조건 불충족",
  direct: "셔틀 해당 없음",
  unknown: "미확인",
};
function describe(s: Slot, buffer: number) {
  const m = s.margin;
  return m === null
    ? "도착 미확인"
    : clockTime(s.classroom) +
        " 강의실 · " +
        (m < 0
          ? -m + "분 늦음"
          : m < buffer
            ? "희망 여유 " + (buffer - m) + "분 부족"
            : m + "분 여유");
}
export function RideDetail({ value: a }: { value: Assessment }) {
  const [chosen, set] = useState("");
  const ready = a.slots.filter((s) => s.depart >= (a.reach ?? 0));
  const intended = ready.find((s) => s.fits && String(s.depart) === chosen) ?? a.safe ?? a.last;
  const next = intended && ready.find((s) => s.depart > intended.depart);
  const reserve = intended && ready.find((s) => s.depart > intended.depart && s.fits);
  return (
    <div className="substack">
      <strong>
        {a.stop && a.stop + " · "}
        {statusLabel[a.status]}
        {a.unknown && a.safe ? " · 확인된 편 기준" : ""}
      </strong>
      {a.reason && <small>{a.reason}</small>}
      {a.first != null && (
        <small>
          정류장 도착 {clockTime(a.reach!)} · 첫 수업 {clockTime(a.first)} · 희망 여유 {a.buffer}분
        </small>
      )}
      {a.last && (
        <p>
          가능한 마지막 편 <b>{clockTime(a.last.depart)}</b>
          {a.safe && (
            <>
              {" "}
              · 예비편을 두려면 <b className="accent">{clockTime(a.safe.depart)}</b>
            </>
          )}
        </p>
      )}
      {a.earlierBy !== undefined && (
        <p className="note">예비편을 두려면 정류장에 {a.earlierBy}분 일찍 도착해야 해요.</p>
      )}
      {intended && (
        <Select
          label="놓쳤다고 가정할 편"
          value={String(intended.depart)}
          options={ready
            .filter((s) => s.fits)
            .map((s) => [String(s.depart), clockTime(s.depart) + (s.estimate ? " 예상" : " 공지")])}
          onValue={set}
        />
      )}
      {intended && (
        <div className="decision-highlight">
          <strong>{clockTime(intended.depart)}를 놓치면</strong>
          <p>
            {next
              ? clockTime(next.depart) + " → " + describe(next, a.buffer!)
              : "등록한 다음 편이 없어요."}
          </p>
          {reserve && next !== reserve && (
            <p>
              가능한 후속 편 {clockTime(reserve.depart)} → {describe(reserve, a.buffer!)}
            </p>
          )}
        </div>
      )}
      {a.slots.length > 0 && (
        <details className="fold">
          <summary>전체 출발·도착 시각 {a.slots.length}편</summary>
          <div className="substack">
            {a.slots.map((s) => (
              <div className="decision-trip" key={s.depart}>
                <strong>
                  {clockTime(s.depart)} {s.estimate ? "예상" : s.arrive !== null ? "공지" : "미상"}
                </strong>
                <span>
                  학교 {s.arrive === null ? "미확인" : clockTime(s.arrive)} ·{" "}
                  {describe(s, a.buffer!)} {s.depart < (a.reach ?? 0) ? " · 탑승 전" : ""}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
