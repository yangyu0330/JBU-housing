import { useState, useContext } from "react";
import { DecisionLinks } from "../decision/navigation";
import { ArrowRight, ChevronRight, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Fold } from "@/components/ui/fields";
import { firstYm } from "@/config";
import type { Area, AreaSummary, Deal, RentalChoice } from "@/domain/types";
import { shortWon } from "@/lib/format";
import { newRoom, presetSpan, uniqueId } from "@/features/compare/model";

const samples = {
  none: "표본 없음",
  sparse: "표본이 적어요",
  limited: "참고용 시세",
  usable: "비교 가능한 표본",
};
export function AreaDetail({
  area,
  group,
  deals,
  snapshot,
  select,
  close,
  savedRides,
  selectionIssue,
}: {
  area: Area;
  group: AreaSummary;
  deals: Deal[];
  snapshot: string;
  select: (r: RentalChoice, blank?: boolean) => void;
  close: () => void;
  savedRides?: React.ReactNode;
  selectionIssue?: string;
}) {
  const [limit, setLimit] = useState(10);
  const jump = useContext(DecisionLinks);
  const [low, median, high] = group.rentQuartilesKrw!;
  const mode = group.mode!;
  const types = Object.entries(group.byHouse);
  const periods = new Set(deals.map((d) => d.months));
  const months = periods.size === 1 ? deals[0].months : null;
  function roomFor(deal?: Deal) {
    const n = deal?.months ?? months;
    const source = deal
      ? { kind: "deal" as const, snapshotId: snapshot, dealId: deal.id }
      : { kind: "mode" as const, snapshotId: snapshot, months: months! };
    const pair = deal ?? mode;
    select({
      ...newRoom(uniqueId("room")),
      areaCode: area.areaCode,
      source,
      depositKrw: pair.depositKrw,
      rentKrw: pair.rentKrw,
      spans: n ? [presetSpan(firstYm + "-01", n)] : [],
    });
  }
  return (
    <Modal title={area.name} onClose={close}>
      <div className="stack">
        {selectionIssue && (
          <p className="warn" role="alert">
            {selectionIssue}
          </p>
        )}
        <div className="note substack">
          <strong>
            {group.count}건 · {samples[group.band]}
          </strong>
          <p>월세 중앙값 {shortWon(median)}</p>
          <p>
            중간 50% {shortWon(low)} ~ {shortWon(high)}
          </p>
        </div>
        <div className="substack">
          {types.length > 1 && <strong>유형 혼합</strong>}
          {types.map(([type, count]) => (
            <p key={type}>
              {type === "단독다가구" ? "단독·다가구" : type === "연립다세대" ? "연립·다세대" : type}{" "}
              {count}건 · {type === "단독다가구" ? "계약면적" : "전용면적"}
            </p>
          ))}
          <small>
            {months ? months + "개월" : periods.size === 1 ? "계약기간 미상" : "여러 계약기간"} ·
            기간은 계약 연월 차이예요. 실제 납부 횟수와 다를 수 있어요.
          </small>
        </div>
        <div className="inset substack">
          <strong>
            가장 많은 조합 · {group.count}건 중 {mode.count}건
          </strong>
          <p>
            보증금 {shortWon(mode.depositKrw)} / 월세 {shortWon(mode.rentKrw)}
          </p>
          {months ? (
            <Button disabled={!!selectionIssue} onClick={() => roomFor()}>
              대표 조합 참고 <ArrowRight />
            </Button>
          ) : (
            <small>개별 거래를 선택하거나 검색 기간을 한 가지로 지정해 주세요.</small>
          )}
        </div>
        {savedRides}
        {jump && (
          <Button
            variant="secondary"
            onClick={() => {
              close();
              jump({ tab: "history", term: 1, area: area.areaCode });
            }}
          >
            수경재 발표 전후 · 이 지역 대안 보기
          </Button>
        )}
        <Fold title="개별 거래 선택" subtitle={deals.length + "건"}>
          {deals.slice(0, limit).map((deal) => (
            <button
              type="button"
              className="deal-row"
              disabled={!!selectionIssue}
              key={deal.id}
              onClick={() => roomFor(deal)}
            >
              <span>
                <strong>
                  {shortWon(deal.depositKrw)} / {shortWon(deal.rentKrw)} · {deal.sqm}㎡
                </strong>
                <small>
                  {deal.house} · {deal.basis} · 계약일 {deal.signedOn}
                </small>
                <small>
                  {deal.months
                    ? deal.leaseStartYm + " ~ " + deal.leaseEndYm + " (" + deal.months + "개월)"
                    : "기간 미상"}
                </small>
                <small>{deal.id}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
          {limit < deals.length && (
            <Button variant="outline" onClick={() => setLimit((n) => n + 20)}>
              다음 거래 더 보기
            </Button>
          )}
        </Fold>
        <Button
          variant="outline"
          disabled={!!selectionIssue}
          onClick={() => select({ ...newRoom(uniqueId("room")), areaCode: area.areaCode }, true)}
        >
          <PenLine />
          직접 설정
        </Button>
        <small>
          과거 실거래 기록이에요. 관리비와 공과금, 현재 입주 가능 여부는 직접 확인해 주세요.
        </small>
        {area.anchor ? (
          <small>
            셔틀 기준점 ·{" "}
            <a href={area.anchor.sourceUrl} target="_blank" rel="noreferrer">
              {area.anchor.label}
            </a>
          </small>
        ) : (
          <small>확인된 셔틀 기준점이 없어 목록으로만 제공해요.</small>
        )}
      </div>
    </Modal>
  );
}
