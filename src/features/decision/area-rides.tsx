import { rules } from "@/config";
import { terms } from "@/domain/calendar";
import { coverage, planDays } from "@/domain/shuttle-backup";
import type { Area, ComparisonInput, CostRow } from "@/domain/types";
import { roomLabel } from "../compare/model";

export function AreaRides({
  areaCode,
  areas,
  input,
  rows,
}: {
  areaCode: string;
  areas: Area[];
  input: ComparisonInput;
  rows: CostRow[];
}) {
  const seen = new Set<string>();
  const items = rows.flatMap((row) =>
    terms.flatMap((term) => {
      const leg = row.terms[term - 1];
      if (leg.kind !== "rent") return [];
      const room = input.rent.choices.find((r) => r.id === leg.roomId && r.areaCode === areaCode);
      if (!room) return [];
      const key = room.id + "@" + term;
      if (seen.has(key)) return [];
      seen.add(key);
      const days = planDays(input, row.terms, term, rules, true);
      if (!days.length) return [];
      const s = coverage(days);
      return [
        <div className="substack" key={key}>
          <strong>
            {roomLabel(room, areas, input.rent.choices)} · {term}학기
          </strong>
          <span>
            {s.total ? "예비편 가능 " + s.backup + "/" + s.total + "일" : "셔틀 대상일 없음"}
            {s.estimated ? " · 예상편 포함" : ""}
          </span>
          <small>
            한 편만 {s.single}일 · 불충족 {s.none}일 · 미확인 {s.unknown}일 · 해당 없음 {s.direct}일
          </small>
        </div>,
      ];
    }),
  );
  if (!items.length) return null;
  return (
    <div className="inset stack">
      <h3>이 지역에 저장한 방의 첫 수업</h3>
      <small>현재 적용한 시간표와 선발 가정 기준이에요. 계약 공백에는 지정한 출발지를 써요.</small>
      {items}
    </div>
  );
}
