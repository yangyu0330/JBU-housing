import type { Pair } from "@/domain/types";

export type HousingOption = Pair & { label: string; sqm: number };
export type HousingNotice = {
  id: string;
  title: string;
  region: "고양시" | "양주시";
  published: string;
  from: string;
  to: string;
  url: string;
  file: string;
  note: string;
  options: HousingOption[];
};

export const checkedOn = "2026-12-19";
export const lhList = "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancList.do?mi=1026";
const file = (id: string) => "https://apply.lh.or.kr/lhapply/lhFile.do?fileid=" + id;

// The student rows in both official tables use thousands of won for the
// total deposit and won for monthly rent. Do not add the down payment again.
function student(
  label: string,
  sqm: number,
  depositThousands: number,
  rentKrw: number,
): HousingOption {
  return { label, sqm, depositKrw: depositThousands * 1000, rentKrw };
}

export const publicHousing: HousingNotice[] = [
  {
    id: "2015122300021154",
    title: "경기북부 청년 매입임대 · 2026년 3차",
    region: "고양시",
    published: "2026-12-10",
    from: "2026-12-21T10:00",
    to: "2026-12-23T16:00",
    url: "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=26&ccrCnntSysDsCd=03&mi=1026&otxtPanId=&panId=2015122300021154&panKdCd=&uppAisTpCd=13",
    file: file("69849211"),
    note: "고양시 등 경기북부 예비입주자 모집이에요. 정정 공고 유무와 공급대상 주택 목록에서 순위·주택별 금액을 확인한 뒤 직접 입력해 주세요.",
    options: [],
  },
  {
    id: "2015122300019804",
    title: "양주시 행복주택 · 정정 공고",
    region: "양주시",
    published: "2026-04-14",
    from: "2026-05-06T10:00",
    to: "2026-05-08T16:00",
    url: "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=10&ccrCnntSysDsCd=03&mi=1026&panId=2015122300019804&uppAisTpCd=06",
    file: file("66466300"),
    note: "입주자격 완화·선계약 후 검증 공고예요. 최대 거주기간이 정정됐어요. 정정본 3~4쪽의 대학생·소득 없는 청년 기본 임대조건을 옮겼어요.",
    options: [
      student("양주고읍14 21A형", 21.87, 23429, 105430),
      student("양주옥정25 26형", 26.49, 27560, 124020),
      student("양주옥정25 36형", 36.52, 37651, 169430),
      student("양주회천15 21형", 21.81, 24976, 112390),
      student("양주회천15 26형", 26.97, 30331, 136490),
      student("양주회천10(2) 21형", 21.79, 23388, 105240),
      student("양주회천10(2) 26형", 26.09, 26962, 121320),
    ],
  },
  {
    id: "2015122300019669",
    title: "고양시 행복주택 · 예비입주자",
    region: "고양시",
    published: "2026-04-06",
    from: "2026-04-21T10:00",
    to: "2026-04-23T16:00",
    url: "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=10&ccrCnntSysDsCd=03&mi=1026&panId=2015122300019669&uppAisTpCd=06",
    file: file("66321076"),
    note: "공고문 2~4쪽에서 대학생 기본 임대조건을 옮겼어요. 보증금 전환 전 금액이며 실제 계약 시 금액이 바뀔 수 있어요.",
    options: [
      student("고양삼송10 26형", 26.65, 36512, 155170),
      student("고양삼송11 21형", 21.75, 26163, 111190),
      student("고양삼송13 21형", 21.91, 30943, 131500),
      student("고양지축3 16형", 16.65, 23830, 101280),
      student("고양지축4 16형", 16.7, 23347, 99220),
      student("고양행신12 16형", 16.48, 22868, 97190),
      student("고양행신12 21형", 21.26, 28906, 122850),
      student("고양장항1 21형", 21.9, 32524, 143640),
    ],
  },
];

export function noticeStage(notice: HousingNotice, at: number) {
  const start = Date.parse(notice.from + ":00+09:00");
  const end = Date.parse(notice.to + ":00+09:00");
  if (!Number.isFinite(at) || !Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return "일정 확인 필요";
  return at < start ? "접수 예정" : at < end ? "접수 기간" : "접수 종료";
}
