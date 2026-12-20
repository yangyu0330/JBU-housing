import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { lhList } from "@/config/public-housing";
import { koreaTime } from "@/lib/room-posts";
import { liveStage, noticeUrl, type LiveNotice } from "@/lib/housing-market";
import type { RentalChoice } from "@/domain/types";
import { newRoom, uniqueId } from "../compare/model";
import type { useNotices } from "./use-public-data";

type Props = {
  source: ReturnType<typeof useNotices>;
  choose: (room: RentalChoice, blank: boolean) => void;
  city?: string;
  hideEnded?: boolean;
};
export function NoticesPanel({ source, choose, city = "전체", hideEnded = false }: Props) {
  const { data, loading, retry } = source;
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const tick = () => set(Date.now());
    const timer = setInterval(tick, 30000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  const items = data?.items.filter(
    (item) =>
      (city === "전체" || item.regions.some((c) => c === city)) &&
      (!hideEnded || liveStage(item, now) !== "접수 종료"),
  );
  function take(item: LiveNotice) {
    const room = newRoom(uniqueId("room"));
    room.lh = item;
    room.name = "LH " + item.regions.join("·") + " " + item.published;
    room.monthlyBillsKrw = null;
    choose(room, true);
  }
  return (
    <section className="substack live-notices">
      <div className="row wrap-row">
        <h3>고양·양주 LH 공고</h3>
        <a className="board-link" href={lhList} target="_blank" rel="noreferrer">
          LH 청약플러스 <ExternalLink />
        </a>
      </div>
      <small>
        최근 60일 게시된 경기 임대주택·주거복지 공고 중 두 도시를 확인한 항목이에요. 신청 자격과
        정정 내역은 원문을 확인하세요.
      </small>
      {loading && <small role="status">공고를 확인하고 있어요.</small>}
      {!loading && (!data || data.stale || data.partial) && (
        <div className="warn substack">
          <small>
            {!data
              ? "LH 새 공고를 불러오지 못했어요."
              : data.stale
                ? "갱신이 지연되어 이전 공고를 보여드려요."
                : "일부 공고의 공급지역을 확인하지 못했어요."}
          </small>
          <Button variant="outline" size="sm" onClick={retry}>
            LH 다시 확인
          </Button>
        </div>
      )}
      {data && <small>자동 확인 {koreaTime(Date.parse(data.checkedAt))} (한국)</small>}
      {items && !items.length && !data?.partial && (
        <small role="status">해당 지역과 기간에 확인된 공고가 없어요.</small>
      )}
      {items?.map((item) => (
        <div className="inset substack" key={item.id}>
          <div className="row wrap-row">
            <span className="badge">{liveStage(item, now)}</span>
            <small>{item.published} 게시</small>
          </div>
          <strong>{item.title}</strong>
          {item.from && item.to ? (
            <p>
              {item.from.slice(0, 16).replace("T", " ")} ~ {item.to.slice(0, 16).replace("T", " ")}{" "}
              (한국)
            </p>
          ) : (
            <small>{item.deadline ? item.deadline + " 마감 · " : ""}접수 일정은 원문 확인</small>
          )}
          {item.supply.map((s, i) => (
            <div key={i} className="market-row">
              <strong>{s.place}</strong>
              <span>
                공급 {s.units}호 · 예비 {s.applicants}명
              </span>
            </div>
          ))}
          <small>공급 호수와 예비자 수로 현재 공실이나 입주 가능일을 알 수 없어요.</small>
          <a className="board-link" href={noticeUrl(item)} target="_blank" rel="noreferrer">
            공고와 주택 목록 확인 <ExternalLink />
          </a>
          {item.listFile && (
            <a
              className="board-link"
              href={"https://apply.lh.or.kr/lhapply/lhFile.do?fileid=" + item.listFile}
              target="_blank"
              rel="noreferrer"
            >
              LH 공급대상 주택 목록 내려받기 (엑셀) <ExternalLink />
            </a>
          )}
          <Button variant="outline" onClick={() => take(item)}>
            임대 조건 직접 비교
          </Button>
        </div>
      ))}
      <div className="inset substack">
        <h4>LH 전세임대 대상이라면</h4>
        <small>
          전세임대에 동의한 주택을 검색할 수 있어요. 지원 자격과 권리분석은 별도 확인이 필요해요. LH
          개인회원은 포털에서 관심매물 문자 알림도 신청할 수 있어요.
        </small>
        <a
          className="board-link"
          href="https://jeonse.lh.or.kr/jw/rs/search/selectRthousList.do?mi=2871"
          target="_blank"
          rel="noreferrer"
        >
          전세임대 뱅크 주택검색 <ExternalLink />
        </a>
      </div>
    </section>
  );
}
