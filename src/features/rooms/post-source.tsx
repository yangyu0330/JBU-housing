import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RentalChoice } from "@/domain/types";
import { shortWon, won } from "@/lib/format";
import { postUrl } from "@/lib/room-posts";

export function ReusePostCosts({
  room,
  rooms,
  apply,
}: {
  room: RentalChoice;
  rooms: RentalChoice[];
  apply: (costs: Pick<RentalChoice, "monthlyBillsKrw" | "dailyKrw">) => void;
}) {
  if (!room.post || room.monthlyBillsKrw != null || room.dailyKrw != null || room.journey)
    return null;
  const previous = rooms.findLast(
    (r) =>
      r.post?.id === room.post?.id &&
      r.id !== room.id &&
      r.monthlyBillsKrw != null &&
      r.dailyKrw != null &&
      !r.sharing &&
      !r.edits?.length &&
      !r.journey &&
      !r.pass &&
      !r.overrides?.length &&
      !r.gapTrip,
  );
  if (!previous || previous.monthlyBillsKrw == null || previous.dailyKrw == null) return null;
  const { monthlyBillsKrw, dailyKrw } = previous;
  return (
    <div className="substack">
      <small>같은 글에서 먼저 담은 방과 비용이 같을 때만 적용하세요.</small>
      <Button variant="secondary" onClick={() => apply({ monthlyBillsKrw, dailyKrw })}>
        관리비 {shortWon(monthlyBillsKrw)} · 왕복비 {won(dailyKrw)} 적용
      </Button>
    </div>
  );
}

export function PostSource({ room }: { room: RentalChoice }) {
  if (!room.post) return null;
  const { price, id, posted } = room.post;
  const edited = price && (price.rentKrw !== room.rentKrw || price.depositKrw !== room.depositKrw);
  return (
    <div className="note post-source">
      <a href={postUrl(id)} target="_blank" rel="noreferrer">
        중부대 게시글 원문 <ExternalLink />
      </a>
      <small>{posted} 등록 · 공실과 계약기간은 별도 확인</small>
      {room.post.termMonths && (
        <small>
          글에 표시된 기간 {room.post.termMonths}개월 · 입주일과 계약 종료일을 확인하세요.
        </small>
      )}
      {price && (
        <small>
          게시 가격{price.window && " · " + price.window} · 보증금 {shortWon(price.depositKrw)}
          {" / "}월세 {shortWon(price.rentKrw)}
        </small>
      )}
      {(!price || edited) && <strong>비교에는 직접 입력한 가격을 써요.</strong>}
    </div>
  );
}
