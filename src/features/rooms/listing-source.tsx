import { ExternalLink } from "lucide-react";
import { listingLink, type ListingFields } from "@/lib/listing-import";
import { shortWon } from "@/lib/format";

export function ListingSource({
  item,
  reviewing = false,
}: {
  item: ListingFields;
  reviewing?: boolean;
}) {
  const link = item.url && listingLink(item.url);
  return (
    <div className="note post-source">
      <strong>{reviewing ? "가져온 조건 검토 중" : "가져온 원문 기준"}</strong>
      {link ? (
        <a href={link.url} target="_blank" rel="noreferrer">
          {link.provider} 원문 보기 <ExternalLink />
        </a>
      ) : (
        <strong>직접 가져온 방</strong>
      )}
      <small>
        {[
          item.area,
          item.type,
          item.sqm && item.sqm + "㎡",
          item.depositKrw !== null && "보증금 " + shortWon(item.depositKrw),
          item.rentKrw !== null && "월세 " + shortWon(item.rentKrw),
          item.months && item.months + "개월",
          item.minimumMonths && "최소 " + item.minimumMonths + "개월",
          item.feeKrw !== null && "관리비 " + shortWon(item.feeKrw),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {item.areaNeedsReview && (
        <strong>
          다른 지역이거나 동네가 여러 곳이에요. 주소를 확인하기 전까지 통학 정류장과 시세를 연결하지
          않아요.
        </strong>
      )}
      {item.listedUse && (
        <strong>
          건축물 용도가 {item.listedUse}로 적혀 있어요. 주거와 전입 조건을 확인하세요.
        </strong>
      )}
      {item.registrationWarning && (
        <strong>전입신고가 어렵다는 문구가 있어요. 원문에서 가능 여부를 꼭 확인하세요.</strong>
      )}
      <small>
        {!reviewing && "가져올 때 확인한 값이에요. "}공실·입주일과 관리비에 포함된 공과금을 따로
        확인하세요.
      </small>
    </div>
  );
}
