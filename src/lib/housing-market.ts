import { z } from "zod";
import { koreaTime } from "./room-posts";

export const districts = [
  "화정동",
  "삼송동",
  "대자동",
  "고양동",
  "신원동",
  "관산동",
  "성사동",
  "주교동",
  "행신동",
  "토당동",
  "내유동",
  "벽제동",
  "원흥동",
  "지축동",
  "동산동",
  "백석동",
  "장흥면",
  "향동동",
  "식사동",
] as const;
export const district = z.enum(districts);
export type District = z.infer<typeof district>;
export function districtFor(label?: string): District | undefined {
  if (!label) return;
  const stations: Record<string, District> = {
    "중부대 정문": "대자동",
    "중부대 후문": "대자동",
    삼송역: "삼송동",
    화정역: "화정동",
    원당역: "성사동",
    행신역: "행신동",
    백석역: "백석동",
    원흥역: "원흥동",
    지축역: "지축동",
  };
  return (
    district.safeParse(label).data ?? (Object.hasOwn(stations, label) ? stations[label] : undefined)
  );
}
export function districtSlug(area: District) {
  if (area === "장흥면") return "양주시";
  if (area === "백석동" || area === "식사동") return "고양시 일산동구";
  return "고양시 덕양구";
}
export const molitPage = "https://rt.molit.go.kr/pt/xls/xls.do";
export const marketWindow = 90;
export const marketPeriod = (at: number) => ({
  from: koreaTime(at - (marketWindow - 1) * 86400000).slice(0, 10),
  to: koreaTime(at).slice(0, 10),
});
export const homeTypes = ["단독다가구", "연립다세대", "오피스텔"] as const;
export const contract = z.strictObject({
  area: district,
  house: z.enum(homeTypes),
  signedOn: z.iso.date(),
  sqm: z.number().min(10).max(33),
  depositKrw: z.int().nonnegative(),
  rentKrw: z.int().positive(),
  months: z.int().positive().max(600).nullable(),
});
export type Contract = z.infer<typeof contract>;
export const marketSnapshot = z.strictObject({
  checkedAt: z.iso.datetime(),
  from: z.iso.date(),
  to: z.iso.date(),
  deals: z.array(contract).max(25000),
});
export const marketFeed = marketSnapshot.extend({ stale: z.boolean() });
export type MarketFeed = z.infer<typeof marketFeed>;
export const verifiedMarket = marketSnapshot.refine((s) => {
  const { from, to } = marketPeriod(Date.parse(s.checkedAt));
  return (
    s.from === from && s.to === to && s.deals.every((d) => d.signedOn >= from && d.signedOn <= to)
  );
});

const areaLabel = z
  .string()
  .min(1)
  .max(50)
  .regex(/^[가-힣A-Za-z0-9 .·()-]+$/);
const supply = z.strictObject({
  place: areaLabel,
  units: z.int().nonnegative(),
  applicants: z.int().nonnegative(),
});
export const liveNotice = z.strictObject({
  id: z.string().regex(/^\d{10,20}$/),
  service: z.string().regex(/^\d{2}$/),
  group: z.enum(["06", "13"]),
  kind: z.string().regex(/^\d{2}$/),
  title: z.string().min(1).max(240),
  published: z.iso.date(),
  deadline: z.iso.date().nullable(),
  status: z.enum(["공고중", "접수중", "정정공고중", "접수마감", "상담요청", "접수종료"]),
  listFile: z
    .string()
    .regex(/^\d{5,15}$/)
    .optional(),
  from: z.iso.datetime({ local: true }).optional(),
  to: z.iso.datetime({ local: true }).optional(),
  regions: z.array(z.enum(["고양시", "양주시"])).max(2),
  supply: z.array(supply).max(150),
});
export type LiveNotice = z.infer<typeof liveNotice>;
export const noticesSnapshot = z.strictObject({
  checkedAt: z.iso.datetime(),
  partial: z.boolean(),
  items: z.array(liveNotice).max(100),
});
export const noticesFeed = noticesSnapshot.extend({ stale: z.boolean() });
export type NoticesFeed = z.infer<typeof noticesFeed>;

export function noticeUrl(item: Pick<LiveNotice, "id" | "service" | "group" | "kind">) {
  const params = new URLSearchParams({
    aisTpCd: item.kind,
    ccrCnntSysDsCd: item.service,
    mi: "1026",
    panId: item.id,
    uppAisTpCd: item.group,
  });
  return "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?" + params;
}
export function liveStage(item: LiveNotice, now: number) {
  if (
    item.status === "접수마감" ||
    item.status === "접수종료" ||
    (item.to && Date.parse(item.to + "+09:00") <= now) ||
    (item.deadline && item.deadline < koreaTime(now).slice(0, 10))
  )
    return "접수 종료";
  if (item.status === "정정공고중") return "정정 공고 확인";
  if (item.from && Date.parse(item.from + "+09:00") > now) return "접수 예정";
  if (item.from && item.to) return "접수 기간";
  return item.status;
}
