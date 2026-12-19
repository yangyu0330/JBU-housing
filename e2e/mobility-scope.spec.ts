import {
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
} from "./helpers";

test("P1 · 정기권 이용 월의 추가 운임보다 특정일 경로가 우선", async ({ page }) => {
  await personal(page, "본가 통학");
  await page.getByText("정기권을 써요", { exact: true }).click();
  await fill(page, "정기권 월 단가", "60000");
  await click(page, "3월");
  await click(page, "본가 경로·셔틀 비교");
  const d = dialog(page);
  await fill(d, "등교 요금", "1500");
  await fill(d, "하교 요금", "1500");
  await fill(d, "등교 시간", "20");
  await fill(d, "하교 시간", "30");
  await fill(d, "등교 정기권 추가 운임", "0");
  await fill(d, "하교 정기권 추가 운임", "100");
  await expect(d.locator(".preview-total")).toContainText("100원 · 50분");
  await select(d, "등교일 미리보기", "2027-04-01");
  await expect(d.locator(".preview-total")).toContainText("3,000원 · 50분");
  await click(d, "이 경로 적용");
  await fold(page, "요일·학기별로 다름");
  await click(page, "경로 예외 추가");
  await select(page, "적용 기준", "day");
  await expect(field(page, "예외 적용일")).toHaveValue("2027-03-02");
  await click(page, "예외 경로·셔틀 비교");
  await expect(field(d, "등교일 미리보기").locator("option")).toHaveCount(1);
  await fill(d, "등교 요금", "300");
  await fill(d, "하교 요금", "0");
  await fill(d, "등교 시간", "35");
  await fill(d, "하교 시간", "25");
  await click(d, "이 경로 적용");
  await click(page, "비교 결과 보기");
  // 94 × 3,000 + 17 × 100 + 300 + 60,000
  await expect(plan(page, "home").locator(".total")).toHaveText("34.4만 원");
  await expect(plan(page, "home").locator(".time")).toContainText("93시간 30분");
  await click(page, "경로·셔틀 비교");
  const options = field(d, "등교일 미리보기").locator("option");
  await expect(options).toHaveCount(111);
  await expect(options.first()).toHaveAttribute("value", "2027-03-03");
  await click(d, "취소");
  await fold(page, "통학 이동 내역");
  await expect(page.locator(".mobility-detail")).toContainText("최대 편도 35분");
});

test("P1 · 자취 계약 공백 7일만 별도 경로와 시간 적용", async ({ page }) => {
  await start(page);
  const r = plan(page, front);
  await r.locator("summary").first().click();
  await click(r, "계약 수정");
  const d = dialog(page);
  await fill(d, "계약 1 시작일", "2027-03-15");
  await select(d, "납부 기준", "anniversary");
  await select(d, "계약 밖 등교 경로", "custom");
  await click(d, "계약 밖 경로·셔틀 비교");
  await expect(d.getByRole("heading", { name: "경로·셔틀 비교" })).toBeVisible();
  await expect(field(d, "등교일 미리보기").locator("option")).toHaveCount(7);
  await fill(d, "등교 요금", "1200");
  await fill(d, "하교 요금", "1800");
  await fill(d, "등교 시간", "30");
  await fill(d, "하교 시간", "45");
  await click(d, "이 경로 적용");
  await expect(d).toContainText("7일의 출발지");
  await fill(d, "자취방 왕복 시간", "20");
  await click(d, "변경 적용");
  // 6,780,000 + 7 × 3,000 / 7 × 75 + 105 × 20
  await expect(r.locator(".total")).toHaveText("680.1만 원");
  await expect(r.locator(".time")).toContainText("43시간 45분");
  await click(r, "학교 앞 경로·셔틀 비교");
  await expect(field(d, "등교일 미리보기").locator("option")).toHaveCount(105);
  await expect(field(d, "등교일 미리보기")).toHaveValue("2027-03-15");
  await click(d, "취소");
  await fold(page, "학교 앞 이동 내역");
  await expect(page.locator(".mobility-detail")).toContainText("편도별 계산 7/112일");
  await expect(page.locator(".mobility-detail")).toContainText("최대 편도 미확인");
});

test("P1 · 편도 합이 하루를 넘으면 편집을 유지하고 고칠 수 있다", async ({ page }) => {
  await start(page);
  await click(page, "경로·셔틀 비교");
  const d = dialog(page);
  await fill(d, "등교 시간", "850");
  await fill(d, "하교 시간", "600");
  await click(d, "이 경로 적용");
  await expect(d.getByRole("alert")).toContainText("하루를 넘을 수 없어요");
  await expect(field(d, "등교 시간")).toHaveValue("850");
  await fill(d, "등교 시간", "80");
  await fill(d, "하교 시간", "60");
  await click(d, "이 경로 적용");
  await expect(plan(page, "home").locator(".time")).toContainText("261시간 20분");
  await expect(plan(page, "home").locator(".total")).not.toHaveText("0원");
});
