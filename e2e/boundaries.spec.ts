import {
  test,
  expect,
  start,
  click,
  personal,
  fill,
  select,
  fold,
  dialog,
  field,
  plan,
  headline,
  front,
  checkWidth,
} from "./helpers";

test("C29 · 입주 전 추가 부담, 선납, 기존 계약을 구분", async ({ page }) => {
  await personal(page, "자취");
  await click(page, "다음");
  await fill(page, "월 관리비·공과금 공통값", "80000");
  await click(page, "자취방 직접 입력");
  const d = dialog(page);
  await fill(d, "보증금", "200");
  await fill(d, "월세", "45");
  await fill(d, "계약 1 시작일", "2027-02-01");
  await expect(field(d, "계약 1 종료일")).toHaveValue("2028-01-31");
  await fill(d, "개강 전 추가 지출", "530000");
  await fill(d, "이미 낸 입주 금액", "2530001");
  await click(d, "비교에 추가");
  await expect(d.getByRole("alert")).toContainText("입주 자금보다 커요");
  await fill(d, "이미 낸 입주 금액", "2000000");
  await click(d, "걸어서 등교 · 0원");
  await click(d, "비교에 추가");
  await click(page, "비교 결과 보기");
  await expect(headline(page)).toContainText("636만 원");
  await expect(page.locator(".entry")).toContainText("53만 원");
  await page.locator(".cost-row > summary").click();
  await expect(page.locator(".row-detail")).toContainText("개강 전 추가 지출");
  await click(page, "계약 수정");
  await click(d, "이미 거주 중");
  await click(d, "변경 적용");
  await expect(page.locator(".total")).toHaveText("583만 원");
  await expect(page.locator(".entry")).toContainText("0원");
  await expect(page.locator(".row-detail")).toContainText("반환 예정 보증금 2,000,000원");
});

test("C30 · 15일 기준 선불 계약과 첫 7일의 미확인 출발지", async ({ page }) => {
  await start(page);
  const r = plan(page, front);
  await r.locator("summary").first().click();
  await click(r, "계약 수정");
  const d = dialog(page);
  await fill(d, "계약 1 시작일", "2027-03-15");
  await select(d, "납부 기준", "anniversary");
  await expect(d).toContainText("전체 계약 12개 청구월 · 마지막 회차 2028-02-15 시작");
  await expect(d).toContainText("합계 6,360,000원");
  await expect(d).toContainText("7일의 출발지");
  await select(d, "계약 밖 등교 경로", "home");
  await click(d, "변경 적용");
  await expect(r.locator(".total")).toHaveText("693.4만 원");
  await expect(r).toContainText("직접 설정");
  await fold(r, "월별 납부 내역");
  await expect(r).toContainText("학년도 이후 잔여 월세 0원");
});

test("C33 · 요일 운임 변경 시 학기별 금액과 차액을 함께 표시", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await start(page);
  await click(page, "상세 수정");
  await fold(page, "요일·학기별로 다름");
  for (const term of ["1", "2"]) {
    await click(page, "경로 예외 추가");
    const last = page
      .locator(".inset")
      .filter({ hasText: "경로 예외 " + term })
      .last();
    await select(last, "적용 학기", term);
    await fill(last, "예외 왕복비", "20000");
    await fill(last, "예외 왕복 시간", "180");
  }
  await click(page, "다음");
  await click(page, "다음");
  await click(page, "변경 적용");
  await expect(plan(page, "home").locator(".total")).toHaveText("241만 원");
  const table = page.locator(".term-breakdown");
  await expect(table).toContainText("통학이 1만 원 저렴해요");
  await click(page, "월요일");
  await expect(table).toContainText("통학이 55만 원 저렴해요");
  await expect(page.locator(".graph-card")).toHaveCount(0);
  await checkWidth(page);
});

test("F07, F09 · 수정 중 마지막 정상 금액과 변경한 시연 항목의 근거", async ({ page }) => {
  await start(page);
  const r = plan(page, front);
  await r.locator("summary").first().click();
  await expect(r).toContainText("19건 중 이 조합 16건");
  await fill(page, "학교 앞 왕복비", "-1");
  await expect(r).toContainText("수정 중");
  await expect(r.locator(".total")).toHaveText("678만 원");
  await fill(page, "학교 앞 왕복비", "1000");
  await expect(r.locator(".total")).toHaveText("689.2만 원");
  await click(page, "월요일");
  await click(page.locator("main"), "계산 기준과 자료");
  await expect(dialog(page)).toContainText("직접 변경한 항목 · 등교 일정, 자취방 견적·경로");
});

test("F10 · 안전한 정수 범위를 넘는 합계에서 계약 수정 복구", async ({ page }) => {
  await start(page);
  const r = plan(page, front);
  await r.locator("summary").first().click();
  await click(r, "계약 수정");
  const d = dialog(page);
  await fill(d, "월세", "900000000000");
  await expect(d).toContainText("금액의 범위");
  await fill(d, "월세", "45");
  await expect(d).toContainText("합계 6,360,000원");
  await click(d, "변경 적용");
  await expect(r.locator(".total")).toHaveText("678만 원");
});
