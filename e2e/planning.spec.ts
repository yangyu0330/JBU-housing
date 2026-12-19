import {
  checkWidth,
  click,
  dialog,
  expect,
  field,
  fill,
  fold,
  front,
  personal,
  plan,
  select,
  start,
  test,
  toolName,
} from "./helpers";

test("H01·H02 공동 자취의 내 몫, 대출 한도, 입주 잔액과 원래 거래 유지", async ({ page }) => {
  await start(page);
  const r = plan(page, front);
  await fold(r, "학교 앞");
  await click(r, "계약 수정");
  const d = dialog(page);
  await d.getByText("공동 자취 비용 나누기").click();
  await expect(d).toContainText("내 보증금 1,000,000원");
  await expect(d).toContainText("내 월세 2,700,000원");
  await expect(d).toContainText("분담 전 방 전체");
  await d.getByText("보증금 대출이자 반영하기").click();
  await fill(d, "내 대출 원금", "101");
  await click(d, "변경 적용");
  await expect(d).toContainText("내 보증금보다 커요");
  await fill(d, "내 대출 원금", "60");
  await fill(d, "연 대출금리", "4");
  await d.getByText("자기자본 기회비용 보기").click();
  await fill(d, "자기자본 연 수익률", "3");
  await expect(d).toContainText("기회비용 12,000원");
  await expect(d).toContainText("입주 잔액 865,000원");
  await checkWidth(page);
  await click(d, "변경 적용");
  await expect(r.locator("summary").first()).toContainText("362.4만 원");
  await expect(r).toContainText("대출이자24,000원");
  await expect(r).toContainText("과거 대표 조합");
  await click(r, "계약 수정");
  await d.getByText("항목별로 내 비율 정하기").click();
  await fill(d, "월세 분담률", "30");
  await expect(d).toContainText("기본 월세 135,000원");
  await click(d, "취소");
  await expect(r).toContainText("내 월세 225,000원");
});
test("H02 대출 적용 월을 새로 확인하고 0원과 미정을 구별", async ({ page }) => {
  await start(page);
  const r = plan(page, front);
  await fold(r, "학교 앞");
  await click(r, "계약 수정");
  const d = dialog(page);
  await d.getByText("보증금 대출이자 반영하기").click();
  await fill(d, "내 대출 원금", "100");
  await fill(d, "연 대출금리", "3.6");
  await d.getByText("보증금 적용 월 직접 선택").click();
  await click(d, "3월");
  await expect(d).toContainText("11개월 기준 대출이자 33,000원");
  await click(d, "24개월");
  await expect(d).toContainText("기간 미정 기준 대출이자 미정");
  await click(d, "변경 적용");
  await expect(r.locator("summary").first()).toContainText("대출이자 미정");
  await click(r, "계약 수정");
  await click(d, "4월");
  await fill(d, "연 대출금리", "0");
  await click(d, "변경 적용");
  await expect(r.locator("summary").first()).toContainText("678만 원");
});
test("H03 아르바이트 계산은 현금 순위를 바꾸지 않고 초기화하면 지워진다", async ({ page }) => {
  await start(page);
  const r = plan(page, front);
  await fold(r, "학교 앞");
  await fill(r, "학교 앞 왕복 시간", "20");
  await click(page, toolName.work);
  const d = dialog(page);
  await select(d, "기준 계획", "home");
  await select(d, "바꿀 계획", front);
  await click(d, "시급·시간 예시");
  await expect(d).toContainText("주 약 12시간");
  await expect(d).toContainText("연간 최소 359시간 40분");
  await expect(d).toContainText("1,436,000원 부족");
  await fill(d, "실수령 시급", "0");
  await expect(d.getByText(/잘못 입력한 항목/)).toBeVisible();
  await expect(d).toContainText("1,436,000원 부족");
  await fill(d, "실수령 시급", "12000");
  await expect(d.getByText(/잘못 입력한 항목/)).toBeHidden();
  await fill(d, "주당 가능한 근무 시간", "12.5");
  await expect(d).toContainText("추가 지출 충당 가능");
  await select(d, "기준 계획", front);
  await expect(d).toContainText("추가 근무가 필요 없어요.");
  await expect(d).toContainText("등하교 시간이 연 298시간 40분 늘어요.");
  await select(d, "기준 계획", "home");
  await checkWidth(page);
  await click(d, "닫기");
  await expect(r.locator("summary").first()).toContainText("678만 원");
  await click(page, "상세 수정");
  await click(page, "수정 취소");
  await click(page, toolName.work);
  await expect(field(d, "주당 가능한 근무 시간")).toHaveValue("12.5");
  await click(d, "닫기");
  await click(page, "처음부터");
  await click(page, "지우기");
  await click(page, "주 4일 학생 예시 보기");
  await click(page, toolName.work);
  await expect(field(d, "실수령 시급")).toHaveValue("");
});
test("H04 두 안의 4년 누적, 조정액, 24개월 계약을 남기고 통학으로 변경", async ({ page }) => {
  await start(page);
  const r = plan(page, front);
  await fold(r, "학교 앞");
  await click(r, "계약 수정");
  const d = dialog(page);
  await click(d, "24개월");
  await click(d, "변경 적용");
  await click(page, toolName.years);
  await expect(d).toContainText("A안 9,856,000원");
  await click(d, "B안 편집");
  await select(d, "B안 4년 일괄 선택", front);
  await expect(d).toContainText("B안 26,520,000원");
  await select(d, "B안 2028학년도", "home");
  await expect(d).toContainText("이전 방에 남은 부담 6,360,000원 포함");
  await fold(d, "비용 내역과 조정");
  await select(d, "B안 2028학년도 변동", "save");
  await expect(d).toContainText("미정인 연도 확인 필요");
  await fill(d, "B안 2028학년도 조정 금액", "180000");
  await click(d, "학년도별");
  await expect(d.locator("table")).toContainText("8,644,000원");
  await fill(d, "B안 2028학년도 조정 금액", "-1");
  await expect(d.getByText(/잘못 입력한 조정액/)).toBeVisible();
  await expect(d.locator("table")).toContainText("8,644,000원");
  await fill(d, "B안 2028학년도 조정 금액", "180000");
  await expect(d.getByText(/잘못 입력한 조정액/)).toBeHidden();
  await checkWidth(page);
  await click(d, "닫기");
  await click(page, toolName.years);
  await click(d, "B안 편집");
  await expect(field(d, "B안 2028학년도")).toHaveValue("home");
  await select(d, "B안 2028학년도", front);
  await expect(field(d, "B안 4년 일괄 선택")).toHaveValue("");
  await select(d, "B안 4년 일괄 선택", front);
  await expect(d).toContainText("B안 26,520,000원");
  await expect(field(d, "B안 2028학년도 조정 금액")).toHaveCount(0);
});

test("H01~H04 직접 입력한 통학과 공동 자취를 비교하고 방을 지우면 재선택 요청", async ({
  page,
}) => {
  await personal(page, "본가 통학");
  await fill(page, "본가 왕복비", "22000");
  await click(page, "비교 결과 보기");
  await fold(page, "공동 자취·보증금 대출");
  await click(page, "분담할 방 추가");
  const d = dialog(page);
  await fill(d, "방 이름", "공동 주택");
  await fill(d, "보증금", "200");
  await fill(d, "월세", "45");
  await select(d, "월 관리비·공과금", "zero");
  await click(d, "걸어서 등교 · 0원");
  await d.getByText("공동 자취 비용 나누기").click();
  await d.getByText("보증금 대출이자 반영하기").click();
  await fill(d, "내 대출 원금", "60");
  await fill(d, "연 대출금리", "4");
  await click(d, "비교에 추가");
  const shared = page.locator("[data-plan]").filter({ hasText: "공동 주택" });
  await expect(shared.locator(".total")).toHaveText("272.4만 원");
  await expect(shared.locator("summary").first()).toContainText("62.5만 원");
  await click(page, toolName.work);
  await expect(d).toContainText("260,000원 추가 지출");
  await expect(field(d, "실수령 시급")).toHaveValue("");
  await click(d, "닫기");
  await click(page, toolName.years);
  await expect(d).toContainText("B안 10,896,000원");
  await click(d, "닫기");
  await fold(shared, "공동 주택");
  await click(shared, "삭제");
  await click(d, "삭제");
  await expect(shared).toHaveCount(0);
  await click(page, toolName.years);
  await expect(d).toContainText("미정인 연도 확인 필요");
  await click(d, "B안 편집");
  await expect(d).toContainText("제외된 계획이에요");
  await select(d, "B안 4년 일괄 선택", "home");
  await expect(d).toContainText("두 안의 지출이 같아요");
  await click(d, "닫기");
  await click(page, toolName.work);
  await expect(d).toContainText("비교할 수 있는 두 계획을 선택해 주세요.");
});
