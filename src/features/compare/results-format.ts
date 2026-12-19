import type {
  Area,
  Comparison,
  ComparisonInput,
  CostRow,
  Line,
  Omission,
  Plan,
  RentalChoice,
} from "@/domain/types";
import { roomLabel, rowName } from "./model";
import { particle, shortWon, spokenWon } from "@/lib/format";

export const omittedText: Record<Omission["reason"], string> = {
  noData: "자료 확인 필요",
  outOfFilter: "검색 조건 이탈",
  versionChanged: "자료 버전 변경 · 다시 선택",
  dormExcluded: "미선발",
  pending: "선발 대기",
  duplicate: "같은 계획과 중복",
};
const lineNames: Record<string, string> = {
  rent: "월세",
  bills: "관리비·공과금",
  moving: "이사·중개비",
  interest: "보증금 대출이자",
  visits: "자취 본가 방문비",
  travel: "등하교 교통비",
  dormVisits: "수경재 본가 방문비",
  pass: "정기권",
  fixed: "통학 고정비",
  preWindow: "개강 전 추가 지출",
  unknown: "거주 대안 미정",
  leaseUnknown: "계약 기간 미정",
};
export function lineLabel(item: string) {
  const [key, term] = item.split("/");
  if (key === "dorm") return term + "학기 입사비";
  if (key === "award") return term + "학기 장학금";
  if (key === "extra") return item.slice(6);
  return lineNames[key] ?? item;
}
export function missing(lines: Line[]) {
  const issue = lines.find((l) => l.krw === null)?.item;
  if (issue === "travel") return "왕복비 입력";
  if (issue === "visits" || issue === "dormVisits") return "귀가비 미정";
  if (issue === "bills") return "관리비 미정";
  if (issue === "rent") return "월세 미정";
  if (issue === "interest") return "대출이자 미정";
  if (issue === "unknown") return "대안 미정";
  if (issue?.startsWith("pass/")) return "정기권 확인";
  return "비용 확인";
}
export function primaryRoom(
  plan: Plan | CostRow,
  input: ComparisonInput,
): RentalChoice | undefined {
  const first = plan.terms.find((t) => t.kind === "rent");
  return first?.kind === "rent" ? input.rent.choices.find((r) => r.id === first.roomId) : undefined;
}
export function planLabel(plan: Plan, input: ComparisonInput, areas: Area[]) {
  if (plan.id === "home") return "본가 통학";
  if (plan.id === "dorm") return "수경재";
  const room = primaryRoom(plan, input);
  return room ? roomLabel(room, areas) : "학기별 계획";
}
export function summary(result: Comparison, input: ComparisonInput, areas: Area[]) {
  const name = (r: CostRow) => rowName(r, input, areas);
  const [best, second] = result.rows;
  const tied = result.cheapestIds.length > 1;
  if (!result.cheapestIds.length && best?.annualKrw != null)
    return {
      lead: name(best) + "의 연간 비용은",
      highlight: shortWon(best.annualKrw) + "이에요",
      gap: null,
    };
  if (!result.cheapestIds.length)
    return { lead: "비교할 비용을", highlight: "확인해 주세요", gap: null };
  if (tied)
    return {
      lead: result.rows
        .filter((r) => result.cheapestIds.includes(r.id))
        .map(name)
        .join(" · "),
      highlight: "공동 최저 비용이에요",
      gap: 0,
    };
  const gap = second.annualKrw! - best.annualKrw!;
  return {
    lead: particle(name(best)) + " " + name(second) + "보다",
    highlight: "연 " + spokenWon(gap) + " 저렴해요",
    gap,
  };
}
