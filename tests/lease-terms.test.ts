import { it, expect } from "vitest";
import { readListing } from "@/lib/listing-import";
import { leaseDuration } from "@/lib/lease-terms";
import { readOptions } from "@/server/room-board";

it("학교 글과 개인 메모 모두 기간제·조건부 월세를 매월 같은 금액으로 채우지 않는다", () => {
  for (const condition of [
    "첫 두 달은 반값",
    "처음 한 달만 적용",
    "반년 뒤 5% 인상",
    "2학기부터 52만원",
    "첫 학기에는 절반",
    "첫 달 무료",
    "1년 선납 시 39만 원",
    "3개월 후 월 51만원",
    "입주 후 한 달간 할인",
    "학기 중에만 5만 원 할인",
    "→ 49만원으로 조정",
  ]) {
    const text = "보증금 500만원 월세 45만원 (" + condition + ")";
    expect(readOptions(text), condition).toEqual([]);
    expect(readListing({ text }).values, condition).toMatchObject({
      depositKrw: 5000000,
      rentKrw: null,
    });
  }
});

it("부대비용과 이사 지원은 임대료에서 빼지 않고 바뀌는 관리비는 보류한다", () => {
  for (const [text, rent, fee, months] of [
    ["월세 800/41 관리비 6만 원 (주차 1대 3만 원 별도)", 41, 6, null],
    ["보증금 200만 원, 월세 33만 원. 전입신고 가능. 이사 지원비 10만 원 지급.", 33, null, null],
    ["월세 700/40 계약기간 6개월만 가능", 40, null, 6],
    ["월세 500/45 관리비 5만원, 첫 학기에만 절반", 45, null, null],
    ["월세 500/45 관리비 6만원, 두 사람은 9만원", 45, null, null],
    ["월세 500/45 관리비 6만원, 일 년 뒤 10% 인상", 45, null, null],
    ["월세 500/45 관리비 무료 첫 달만, 이후 월 8만원", 45, null, null],
    ["월세 500/45 관리비 6만원 · 인터넷 1만원 별도", 45, 6, null],
  ] as const)
    expect(readListing({ text }).values, text).toMatchObject({
      rentKrw: rent * 10000,
      feeKrw: fee === null ? null : fee * 10000,
      months,
    });
});
it("선택 가능한 임대기간은 한 값으로 확정하지 않는다", () => {
  for (const t of [
    "3개월 및 6개월 중 택일",
    "3개월과 1년 중 선택",
    "6개월~1년",
    "12개월 또는 24개월",
    "1년, 2년 중 선택",
  ])
    expect(leaseDuration("계약기간 " + t).months, t).toBeNull();
  expect(leaseDuration("계약기간 2년 3개월, 보증금 800만원").months).toBe(27);
  expect(leaseDuration("계약기간 6개월 이상")).toEqual({ months: null, minimumMonths: 6 });
});
