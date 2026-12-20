import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft, BookOpen, Database, MapPin, MessagesSquare, ShieldCheck } from "lucide-react";
import { serviceInfo } from "@/server/deployment";
import { ClearSavedData } from "./clear-saved-data";
import { goyangBoard } from "@/lib/room-posts";
import { lhList } from "@/config/public-housing";

export const metadata: Metadata = {
  title: "정보 이용과 삭제 · 집부대",
  description: "비교 조건, 외부 전송, 브라우저 보관 자료와 삭제 방법을 확인하세요.",
};

export default async function Privacy() {
  await connection();
  const info = serviceInfo();
  const policyHere = !!info.origin && info.policy?.replace(/\/$/, "") === info.origin + "/privacy";
  const complete = info.origin && info.operator && info.contact && info.policy;
  return (
    <main className="privacy-page">
      <Link href="/" prefetch={false} className="icon-text">
        <ArrowLeft aria-hidden />
        집부대 홈
      </Link>
      <header>
        <h1>정보 이용과 삭제</h1>
        {policyHere && <p>집부대 개인정보 처리방침</p>}
        <p>
          기본 비용 비교와 직접 입력은 AI 없이 쓸 수 있어요. 자료를 어디에 보내고 무엇을 남기는지
          먼저 확인하세요.
        </p>
      </header>
      <nav aria-label="안내 바로가기">
        <a href="#device">저장 자료 삭제</a>
        <a href="#transfer">외부 서비스</a>
        <a href="#sources">자료 출처</a>
        <a href="#contact">문의와 정정</a>
      </nav>
      <section id="device">
        <h2>
          <Database aria-hidden />이 브라우저에 남는 정보
        </h2>
        <p>
          가져와서 보관한 방의 가격·조건·메모·링크, 찜한 글 번호, 맞춤 알림 조건과 기록은 이
          브라우저에 남아요. 공용 기기에서는 사용 후 지워 주세요.
        </p>
        <p>
          노선 매물의 보증금과 월세 상한, 이전 노선 검색 조건은 목록이 열린 탭에만 저장해요. 공유
          주소에는 동네, 노선, 거리 또는 동네별로 찾기의 화면과 등하교 방향, 선택한 정류장이 포함될
          수 있어요. 예산은 공유 주소에서 제외하며 조건 초기화로 지울 수 있어요. 작성 중인 비교표와
          시간표는 현재 탭에만 있어요. 다른 탭에 열린 비교표도 없애려면 그 탭을 닫아 주세요.
          브라우저의 알림·마이크·카메라 권한은 사이트 설정에서 따로 변경할 수 있어요.
        </p>
        <ClearSavedData />
      </section>
      <section id="transfer">
        <h2>
          <MessagesSquare aria-hidden />
          생성형 AI를 선택하면
        </h2>
        <p>
          조건·수업 일정·현장 답변을 정리하거나 확인할 질문을 만들 때 선택한 문장, 잘라낸 시간표
          이미지 또는 질문에 필요한 항목을 OpenAI로 보내요. 재판독을 누르면 같은 이미지가 한 번 더
          전송돼요. 매물 캡처의 기본 글자 인식은 이 기기에서 실행해요.
        </p>
        <p>
          실시간 안내는 합성 음성을 사용해요. 음성에 동의해 시작하면 마이크 소리와 연결 정보가
          전송되고, 영상에 따로 동의하고 켰을 때 카메라 화면도 전송돼요. 주변 사람의 동의를 받고
          이름·학번·연락처·상세 주소·계약서·얼굴은 제외하세요.
        </p>
        <p>
          AI 초안은 직접 검토한 뒤 적용하세요. 비용과 순위는 확인한 값을 이용해 계산합니다. API의
          응답 저장 옵션은 끄지만 제공자의 악용 방지 기록 등은 별도 기준을 따릅니다.{" "}
          <a
            href="https://developers.openai.com/api/docs/guides/your-data/"
            target="_blank"
            rel="noreferrer"
          >
            OpenAI 데이터 관리 안내
          </a>
        </p>
        <h2>
          <MapPin aria-hidden />
          장소와 이동 경로를 찾으면
        </h2>
        <p>
          장소 검색어는 카카오, 출발·도착 좌표는 ODsay, 버스 노선·정류장 번호는 경기도
          버스정보시스템으로 보낼 수 있어요. 지도를 열면 지도 제공자가 접속 정보와 조회한 지도
          영역을 처리할 수 있어요. 외부 공고나 지도 링크를 열면 해당 사이트의 정책이 적용돼요.
        </p>
      </section>
      <section>
        <h2>
          <ShieldCheck aria-hidden />
          접속과 사용량 기록
        </h2>
        <p>
          카카오로 로그인하면 카카오가 발급한 앱 회원번호를 서버에서 확인하고, 회원번호를 변환한
          값으로 사용자별 사용량을 구분해요. 닉네임·사진·이메일을 요청하지 않으며 카카오 토큰과 원래
          회원번호는 저장하지 않아요. 로그인 쿠키는 1시간 동안 유효하고 집부대에서 로그아웃하면 이
          브라우저의 로그인 쿠키와 AI 세션 쿠키가 삭제돼요. 카카오계정 자체의 로그인은 유지돼요.
        </p>
        <p>
          AI 연결과 중복 요청 확인에 쓰는 세션 쿠키는 1시간 동안 유효해요. 공개 환경에서 외부 호출을
          제한하기 위해 계정과 요청을 구별하는 변환값, 요청 종류·시각·예약액을 기록합니다. 최근
          24시간을 기준으로 확인하며 서버 가동 중 한 시간마다 지난 기록을 정리합니다.
        </p>
        <p>
          통화 종료를 복구하기 위한 연결 식별자는 종료 확인 후 삭제해요. 확인이 지연되면 서버 가동
          중 종료 시한이 6분 이상 지난 항목을 정리합니다. 운영 상태를 확인하는 기록에는 오류 종류나
          통화 사용 시간이 남을 수 있습니다.
        </p>
      </section>
      <section id="sources">
        <h2>
          <BookOpen aria-hidden />
          공고와 계약 자료
        </h2>
        <p>
          과거 실거래는 현재 공실이나 관리비를 알려 주지 않아요. 모집 글의 가격·계약 기간·입주 가능
          여부는 원문과 작성자에게 다시 확인하세요. 교통편·학사 일정·기숙사 비용의 기준은 홈의 ‘계산
          기준과 자료’에서 볼 수 있어요.
        </p>
        <div className="privacy-links">
          <a href={goyangBoard} target="_blank" rel="noreferrer">
            중부대학교 하숙·자취 게시판
          </a>
          <a href={lhList} target="_blank" rel="noreferrer">
            LH청약플러스
          </a>
          <a href="https://rt.molit.go.kr/pt/xls/xls.do" target="_blank" rel="noreferrer">
            국토교통부 실거래가 공개시스템
          </a>
          <a href="/third-party-notices.txt" target="_blank" rel="noreferrer">
            오픈소스 고지
          </a>
        </div>
      </section>
      <section id="contact">
        <h2>문의와 정정·삭제 요청</h2>
        {!complete && (
          <p className="note">
            공개 운영 정보가 확정되기 전입니다. 이 화면은 현재 기능의 정보 이용 안내입니다.
          </p>
        )}
        {info.operator && <p>운영 주체 · {info.operator}</p>}
        {info.origin && (
          <p>
            서비스 주소 · <a href={info.origin}>{info.origin}</a>
          </p>
        )}
        {info.policy && !policyHere && (
          <p>
            <a href={info.policy} target="_blank" rel="noreferrer">
              운영자 개인정보 처리방침
            </a>
          </p>
        )}
        {info.contact && (
          <p>
            자료 정정이나 삭제 요청은 <a href={"mailto:" + info.contact}>{info.contact}</a>로 보내
            주세요. 문제가 있는 자료의 출처와 확인 시점을 알려 주세요. 신분증이나 계약서 원본은
            첨부하지 마세요.
          </p>
        )}
      </section>
    </main>
  );
}
