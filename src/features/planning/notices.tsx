import { useEffect, useState } from "react";
import { NoticesPanel } from "@/features/rooms/notices-panel";
import { useNotices } from "@/features/rooms/use-public-data";
import { ExternalLink } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Select } from "@/components/ui/fields";
import { Modal } from "@/components/ui/dialog";
import {
  checkedOn,
  lhList,
  noticeStage,
  publicHousing,
  type HousingNotice,
  type HousingOption,
} from "@/config/public-housing";
import { newRoom, uniqueId } from "@/features/compare/model";
import type { RentalChoice } from "@/domain/types";
import { shortWon, won } from "@/lib/format";

type Props = { close: () => void; choose: (room: RentalChoice, blank: boolean) => void };

function NoticeLinks({ notice }: { notice: HousingNotice }) {
  return (
    <div className="notice-links">
      <a href={notice.url} target="_blank" rel="noreferrer">
        LH 원문 <ExternalLink />
      </a>
      <a href={notice.file} target="_blank" rel="noreferrer">
        공고문 PDF <ExternalLink />
      </a>
    </div>
  );
}
function NoticeCard({
  notice,
  now,
  choose,
}: {
  notice: HousingNotice;
  now: number;
  choose: Props["choose"];
}) {
  const [selected, setSelected] = useState(notice.options[0]?.label ?? "");
  const option = notice.options.find((item) => item.label === selected);
  const stage = noticeStage(notice, now);
  const ended = stage === "접수 종료";
  function quote(item?: HousingOption) {
    const room = newRoom(uniqueId("room"));
    room.notice = { id: notice.id, option: item?.label };
    room.name = item?.label ?? notice.region + " 청년 매입임대";
    room.monthlyBillsKrw = null;
    if (item) {
      room.rentKrw = item.rentKrw;
      room.depositKrw = item.depositKrw;
    }
    choose(room, !item);
  }
  return (
    <section className="inset stack notice-option">
      <div className="substack">
        <div className="row wrap-row">
          <span className={ended ? "notice-closed" : "badge"}>
            {ended ? "접수 종료 · 과거 사례" : stage}
          </span>
          <small>{notice.published} 공고</small>
        </div>
        <h3>{notice.title}</h3>
        <p>
          {notice.from.replace("T", " ")} ~ {notice.to.replace("T", " ")}
        </p>
        <small>{notice.note}</small>
        <NoticeLinks notice={notice} />
      </div>
      {option && (
        <div className="substack">
          <Select
            label={notice.region + " 대학생 임대조건"}
            value={selected}
            onValue={setSelected}
            options={notice.options.map((o) => [o.label, o.label + " · " + o.sqm + "㎡"] as const)}
          />
          <div className="notice-price" aria-live="polite">
            <span>
              보증금<strong>{shortWon(option.depositKrw)}</strong>
            </span>
            <span>
              월임대료<strong>{won(option.rentKrw)}</strong>
            </span>
          </div>
        </div>
      )}
      <Button variant={option ? "outline" : "secondary"} onClick={() => quote(option)}>
        {option ? option.label + " 조건으로 계산" : "공고 확인 후 금액 직접 입력"}
      </Button>
    </section>
  );
}
export function PublicNotices({ close, choose }: Props) {
  const latest = useNotices();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 30000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  const [filter, setFilter] = useState("전체");
  const [hide, setHide] = useState(false);
  const notices = publicHousing.filter(
    (n) =>
      !latest.data?.items.some((item) => item.id === n.id) &&
      (filter === "전체" || n.region === filter) &&
      (!hide || noticeStage(n, now) !== "접수 종료"),
  );
  return (
    <Modal title="공공임대 공고" onClose={close} wide>
      <div className="stack">
        <p>
          고양·양주에서 학생이 살 집을 찾을 때 참고할 LH 공고예요. 입주 자격, 실제 접수와 정정
          여부는 원문을 확인하세요.
        </p>
        <div className="row wrap-row">
          <small>{checkedOn} 자료 확인 · 공고상 인터넷 접수 일정(한국 시각)</small>
          <a className="notice-more" href={lhList} target="_blank" rel="noreferrer">
            최신 공고 찾기 <ExternalLink />
          </a>
        </div>
        <div className="actions">
          {["전체", "고양시", "양주시"].map((city) => (
            <Toggle key={city} pressed={filter === city} onClick={() => setFilter(city)}>
              {city}
            </Toggle>
          ))}
        </div>
        <CheckField checked={hide} onCheck={setHide}>
          접수 종료 공고 숨기기
        </CheckField>
        <NoticesPanel source={latest} choose={choose} city={filter} hideEnded={hide} />
        <small>수록한 공고 {notices.length}건 · 별도로 정리한 계약 조건과 과거 사례예요.</small>
        {!notices.length && (
          <p className="note">
            이 조건에 맞는 수록 공고가 없어요. 종료된 사례를 보거나 LH 최신 목록을 확인해 보세요.
          </p>
        )}
        {notices.map((notice) => (
          <NoticeCard key={notice.id} notice={notice} now={now} choose={choose} />
        ))}
      </div>
    </Modal>
  );
}

export function NoticeSource({ room, editing = false }: { room: RentalChoice; editing?: boolean }) {
  const notice = publicHousing.find((n) => n.id === room.notice?.id);
  if (!notice) return null;
  const item = notice.options.find((o) => o.label === room.notice?.option);
  return (
    <div className="note substack">
      <strong>공공임대 가정 · {notice.title}</strong>
      <small>{notice.published} 공고 참고 · 입주와 계약 조건은 미확정이에요.</small>
      {item && (
        <p>
          공고 당시 {item.label} · 보증금 {shortWon(item.depositKrw)}, 월 {won(item.rentKrw)}
        </p>
      )}
      {editing && (
        <p>
          비교용 계약일과 납부기간은 직접 바꿀 수 있어요. 관리비·교통비와 입주 시점을 확인하세요.
        </p>
      )}
      <NoticeLinks notice={notice} />
    </div>
  );
}
