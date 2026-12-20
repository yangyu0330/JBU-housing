import { ExternalLink } from "lucide-react";
import { molitPage, noticeUrl } from "@/lib/housing-market";
import { facilities, facilityMap, facilitySource, facilityDate } from "@/lib/facilities";
import type { RentalChoice } from "@/domain/types";
import { shortWon } from "@/lib/format";

export function PublicSource({ room }: { room: RentalChoice }) {
  const { market, lh, facility } = room;
  if (facility) {
    const building = facilities(facility.area).find((p) => p.lot === facility.lot);
    return (
      <div className="note post-source">
        <a
          href={building ? facilityMap(building) : facilitySource}
          target="_blank"
          rel="noreferrer"
        >
          {facility.area} {facility.lot} · 고시원 위치 <ExternalLink />
        </a>
        <small>
          경기도 고시원 현황 {facilityDate} 기준. 영업 여부와 공실, 월 납부액은 직접 확인하세요.
        </small>
      </div>
    );
  }
  if (market)
    return (
      <div className="note post-source">
        <a href={molitPage} target="_blank" rel="noreferrer">
          국토부 과거 계약 참고 <ExternalLink />
        </a>
        <small>
          {market.signedOn} · {market.area} {market.house} {market.sqm}㎡ · 보증금{" "}
          {shortWon(market.depositKrw)}, 월 {shortWon(market.rentKrw)} ·{" "}
          {market.months ? market.months + "개월 계약" : "계약기간 미상"}
        </small>
        <small>
          과거 가격만 참고하고 계약기간은 기본 12개월로 시작해요. 실제 조건에 맞춰 조정하세요.
        </small>
      </div>
    );
  if (lh)
    return (
      <div className="note post-source">
        <a href={noticeUrl(lh)} target="_blank" rel="noreferrer">
          LH 공고 원문 <ExternalLink />
        </a>
        <small>{lh.title}</small>
        <small>예비자 선정과 입주는 별개예요. 실제 계약일·임대료는 원문에 맞춰 입력하세요.</small>
      </div>
    );
  return null;
}
