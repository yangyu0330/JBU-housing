import {
  ArrowRight,
  BookOpen,
  BusFront,
  CalendarDays,
  ChevronRight,
  GraduationCap,
  House,
  LockKeyhole,
  MapPinned,
  Play,
  RotateCcw,
  School,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useInteractive } from "@/lib/use-interactive";
import { Button } from "@/components/ui/button";
import { Launch } from "../assist/launch";
import { AccountLink } from "../account";
import { Modal } from "@/components/ui/dialog";
import { Campus } from "./campus";
import { schoolUrl, campusPoint } from "@/config/shuttles";
import { asOf, demoInput, rules, snapshotId, sources } from "@/config";
import { checkedOn, lhList } from "@/config/public-housing";
import index from "@/config/rent-index-202611.json";
import { attendance, weekdays } from "@/domain/calendar";
import { dateLabel, shortWon } from "@/lib/format";
import { goyangBoard } from "@/lib/room-posts";
import type { ComparisonInput, RentalData } from "@/domain/types";

export function Header({
  start,
  demo,
  reset,
  info,
  changed,
}: {
  start: boolean;
  demo: boolean;
  reset: () => void;
  info: () => void;
  changed: boolean;
}) {
  const ready = useInteractive();
  return (
    <header className="header">
      <div className="wrap header-in">
        <button
          type="button"
          aria-label={start ? "집부대" : "집부대 처음부터"}
          disabled={!ready}
          className="brand"
          onClick={reset}
        >
          <svg width="36" height="36" viewBox="0 0 40 40" aria-hidden="true">
            <path fill="currentColor" d="M1 16 20 2l19 14v17a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5z" />
            <path fill="white" d="M6 17 20 11l14 6-14 6zm5 5 9 4 9-4v6q-9 7-18 0z" />
            <path stroke="#ffcf65" strokeWidth="2.5" d="M33 18v9" />
          </svg>
          집부대
        </button>
        {start ? (
          <div className="header-campus">중부대학교 고양창의캠퍼스</div>
        ) : (
          <span className="badge">
            {demo ? (changed ? "예시 변경됨" : "학생 A 예시") : "내 조건"}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2 header-actions">
          <Button
            disabled={!ready}
            variant="ghost"
            size="sm"
            onClick={info}
            className={start ? "" : "hide-phone"}
          >
            <BookOpen />
            계산 기준과 자료
          </Button>
          {!start && (
            <Button variant="ghost" size="sm" onClick={reset}>
              <RotateCcw />
              처음부터
            </Button>
          )}
          <AccountLink />
        </div>
      </div>
    </header>
  );
}

export function Start({
  showBoard,
  decisionDemo,
  begin,
  info,
  data,
}: {
  begin: (demo: boolean) => void;
  showBoard: () => void;
  decisionDemo: () => void;
  info: () => void;
  data: RentalData | null;
}) {
  const ready = useInteractive();
  const max = attendance({ weekdays, add: [], remove: [] }, rules).maxDays;
  const stats = [
    { icon: CalendarDays, name: "학사일정", value: "정규학기 평일 " + max + "일" },
    { icon: School, name: "수경재 입사비", value: "1학기 " + shortWon(rules.terms[0].feeKrw) },
    {
      icon: MapPinned,
      name: "월세 실거래",
      value: data
        ? data.areas.length + "개 권역 · " + data.deals.length.toLocaleString("ko-KR") + "건"
        : "과거 계약 기준",
    },
  ];
  return (
    <main className="wrap landing">
      <div className="intro">
        <div className="intro-copy">
          <span className="intro-tag">
            <GraduationCap />
            2027학년도 <span className="sm:hidden">중부대 고양창의캠퍼스</span> 주거비 비교
          </span>
          <h1>
            이번 학기엔
            <br />
            <em>어디서</em> 다닐까?
          </h1>
          <p>
            본가 통학부터 수경재, 자취까지.
            <br />내 시간표로 1년 비용과 이동시간을 비교해요.
          </p>
        </div>
        <div className="intro-image">
          <Campus />
        </div>
        <div className="intro-actions">
          <Button size="lg" disabled={!ready} onClick={() => begin(false)}>
            내 조건으로 비교하기 <ArrowRight />
          </Button>
          <form
            className="contents"
            method="get"
            action="/rooms"
            onSubmit={(event) => {
              event.preventDefault();
              showBoard();
            }}
          >
            <Button size="lg" type="submit" variant="outline" aria-haspopup="dialog">
              <House /> 최근 자취방 보기
            </Button>
          </form>
          <Launch page="areas" className="ai-start" disabled={!ready}>
            AI로 자취방 고르기
          </Launch>
          <div className="intro-examples">
            <Button disabled={!ready} size="sm" variant="ghost" onClick={() => begin(true)}>
              <Play className="play" />주 4일 학생 예시 보기
            </Button>
            <Button
              disabled={!ready}
              size="sm"
              variant="ghost"
              className="decision-start"
              onClick={decisionDemo}
            >
              <Play />
              수강신청 전 주거 선택 예시
            </Button>
          </div>
          <small>
            <LockKeyhole />
            {ready ? "비교 조건은 새로고침하면 사라져요." : "비교 기능을 준비하고 있어요."}
          </small>
        </div>
      </div>
      <button type="button" disabled={!ready} className="stats" onClick={info}>
        {stats.map(({ icon: Icon, name, value }) => (
          <span className="stat" key={name}>
            <i>
              <Icon />
            </i>
            <span>
              <small>{name}</small>
              <strong>{value}</strong>
            </span>
          </span>
        ))}
        <ChevronRight className="stat-arrow" />
        <span className="sr-only">계산 기준과 자료 자세히 보기</span>
      </button>
    </main>
  );
}

function changedFields(input: ComparisonInput) {
  const original = demoInput();
  const { choices, ...rent } = input.rent;
  const { choices: initial, ...baseRent } = original.rent;
  const groups: [string, unknown, unknown][] = [
    ["등교 일정", input.schedule, original.schedule],
    ["비교 계획", input.plans, original.plans],
    ["본가 경로·비용", input.home, original.home],
    ["수경재 조건", input.dorm, original.dorm],
    ["검색 필터", input.filter, original.filter],
    ["자취 공통 조건", rent, baseRent],
    ["자취방 견적·경로", choices, initial],
    ["공통 부담", input.common ?? [], original.common ?? []],
  ];
  return groups
    .filter(([, now, before]) => JSON.stringify(now) !== JSON.stringify(before))
    .map(([name]) => name);
}
export function Sources({
  close,
  demo,
  input,
}: {
  close: () => void;
  demo: boolean;
  input?: ComparisonInput;
}) {
  const changes = demo && input ? changedFields(input) : [];
  return (
    <Modal title="계산 기준과 자료" onClose={close}>
      <div className="stack sources">
        <Link href="/privacy" prefetch={false} target="_blank" rel="noreferrer">
          외부 전송 안내와 이 기기의 저장 자료 삭제
        </Link>
        <section>
          <h3>
            <CalendarDays />
            2027학년도 정규학기
          </h3>
          <p>
            2027년 3월부터 2028년 2월까지 비교해요. 시험 주간에도 정한 요일에 등교하고, 방학과
            계절학기에는 등교하지 않는다고 봐요.
          </p>
          {rules.terms.map((t, i) => (
            <p key={t.start}>
              <a href={sources.calendar[i]} target="_blank" rel="noreferrer">
                {i + 1}학기 학사일정
              </a>{" "}
              · {dateLabel(t.start)} ~ {dateLabel(t.end)}
              <br />
              제외한 평일 {t.closed.map(dateLabel).join(", ")}
            </p>
          ))}
          <a href={sources.holidays} target="_blank" rel="noreferrer">
            한국천문연구원 특일정보
          </a>
        </section>
        <section>
          <h3>
            <School />
            수경재
          </h3>
          <p>
            1학기 입사비 {shortWon(rules.terms[0].feeKrw)}에서 만기 퇴사 등 조건을 충족해 장학금을
            받으면 {shortWon(rules.terms[0].scholarshipKrw)}을 빼요. 식비와 방학은 별도예요. 2학기
            금액은 1학기와 같다고 추정했어요.
          </p>
          <a href={sources.dorm} target="_blank" rel="noreferrer">
            2027학년도 1학기 모집 공지
          </a>
        </section>
        <section>
          <h3>
            <House />
            자취와 월세
          </h3>
          <p>
            <a href={goyangBoard} target="_blank" rel="noreferrer">
              중부대 고양 하숙·자취 게시판
            </a>
            의 최근 90일 모집 글에서 확인한 가격은 작성자가 제시한 금액이에요. 공실이나 학교의
            추천을 뜻하지 않아요. 찜은 이 브라우저에 글 번호만 남겨요.
          </p>
          <p>
            고양시 덕양구·일산동구와 양주시에서 2025.12.19~2026.12.18에 계약한 10~33㎡ 주택
            1,721건을 살펴봐요. 기간은 공개된 계약 연월의 차이예요. 실제 납부 횟수와 공실 여부는
            확인이 필요해요.
          </p>
          <p>
            보증금은 전액 반환을 가정해 연간 비용에서 빼요. 연간 비교비용은 두 학기 지출과 개강 전
            추가 지출을 더하고, 모든 선택에 공통인 청구액을 뺀 값이에요. 입주 잔액과 학년도 이후
            남은 비용은 따로 보여줘요.
          </p>
          <a href="https://rt.molit.go.kr/pt/xls/xls.do" target="_blank" rel="noreferrer">
            국토교통부 실거래가 공개시스템
          </a>
          <small className="block mt-2">
            {asOf} 수집 · {snapshotId}
          </small>
        </section>
        <section>
          <h3>
            <Wallet />
            생활비와 계약 계획
          </h3>
          <p>
            공동 자취는 보증금·월세·관리비의 본인 부담액을 계산해요. 연간 대출이자는 대출 원금에 연
            금리와 적용 개월 수를 곱한 뒤 12로 나눠요. 내 보증금에서 대출을 뺀 금액에만 기회비용을
            적용해요.
          </p>
          <p>
            기회비용과 예상 근로소득은 연간 지출에 반영하지 않아요. 4년 비교는 현재 조건에 학년별
            선택과 계약 잔여분을 반영한 가정이에요.
          </p>
          <p>
            <a href={lhList} target="_blank" rel="noreferrer">
              LH청약플러스
            </a>
            에서 {checkedOn}에 확인한 공고를 수록했어요. 입주 자격과 실제 접수 여부는 원문을
            확인하세요.
          </p>
          <p>
            <a href={index.source} target="_blank" rel="noreferrer">
              한국부동산원 월간 시계열
            </a>
            의 {index.from}~{index.to} 지역별 주택종합 월세지수는 1년치 소형 주택 실거래와 구분해요.
          </p>
        </section>
        <section>
          <h3>
            <BusFront />
            경로와 셔틀
          </h3>
          <p>
            편도 경로는 등교와 하교를 따로 정해요. 2026년 2학기 셔틀표는 참고용이고, 직접 넣은
            예상편은 운행이 확정되지 않았어요. 시간 가치는 공통 부담을 포함한 연간 현금지출에 더해
            별도로 비교합니다.
          </p>
          <p>
            위치와 비교 조건은 이 탭에서만 사용해요. 장소 검색을 누르면 검색어를 카카오에, 경로
            조회를 누르면 두 지점의 좌표를 ODsay에 전송해요. 예상 시간과 실제 운임은 다를 수 있어요.
          </p>
          <p>
            <a target="_blank" rel="noreferrer" href={schoolUrl}>
              학교 통학버스 운행 안내
            </a>{" "}
            ·{" "}
            <a target="_blank" rel="noreferrer" href={campusPoint.sourceUrl}>
              학교 앞 정류장 기준점
            </a>
          </p>
        </section>
        <section>
          <h3>
            <GraduationCap />
            {demo ? "학생 A 초기 시연 조건" : "내가 입력한 조건"}
          </h3>
          <p>
            {demo
              ? "월~목 등교, 본가 왕복 22,000원·180분, 두 학기 장학금 수령을 가정했어요. 월 관리비·공과금 8만 원, 연 방문비 22만 원, 이사·중개비 20만 원과 두 방의 통학비도 예시예요."
              : "입력한 항목만 합산해요. 비용과 시간은 각각 확인된 계획이 두 개 이상일 때 순위를 표시해요."}
          </p>
          {!!changes.length && (
            <p className="note">예시에서 직접 변경한 항목 · {changes.join(", ")}</p>
          )}
          <p>
            비용과 시간은 원과 분 단위로 계산해요. 도보를 포함한 실제 이동시간은 직접 입력해 주세요.
          </p>
        </section>
      </div>
    </Modal>
  );
}
