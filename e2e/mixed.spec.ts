import {
  test,
  expect,
  click,
  personal,
  fill,
  select,
  fold,
  dialog,
  button,
  plan,
  headline,
} from "./helpers";

test("C27 · 첫 학기는 수경재, 둘째 학기에만 자취", async ({ page }) => {
  await personal(page);
  await fold(page, "학기별로 다르게");
  await click(page, "계획 추가");
  await select(page, "1학기 거주지", "dorm");
  await select(page, "2학기 거주지", "r:");
  await click(page, "다음");
  await click(page, "1학기 입사 확정");
  await click(page, "1학기 장학금 수령");
  await click(page, "다음");
  await fill(page, "월 관리비·공과금 공통값", "80000");
  await click(page, "자취방 직접 입력");
  const d = dialog(page);
  await fill(d, "방 이름", "학교 앞");
  await fill(d, "보증금", "200");
  await fill(d, "월세", "45");
  await click(d, "학기만");
  await click(d, "계약 구간 1 삭제");
  await click(d, "확인할 달 모두 전액");
  await click(d, "2027-08 요금 수정");
  await select(d, "2027-08 월세", "zero");
  await select(d, "2027-08 관리비·공과금", "zero");
  await expect(d.getByText(/출발지가 정해지지/)).toHaveCount(0);
  await click(d, "걸어서 등교 · 0원");
  await click(d, "비교에 추가");
  await click(page, "비교 결과 보기");
  await expect(page.locator(".cost-row")).toHaveCount(1);
  await expect(page.locator(".total")).toHaveText("322만 원");
  await expect(page.locator(".place")).toContainText("수경재 → 학교 앞");
  await page.locator(".cost-row > summary").click();
  await expect(page.locator(".terms-list")).toContainText("수경재 출발 57일");
  await expect(page.locator(".terms-list")).toContainText("학교 앞 출발 55일");
});
test("C28 · 학기별로 다른 방을 지정하고 입주 잔액을 분리", async ({ page }) => {
  await personal(page);
  await fold(page, "학기별로 다르게");
  await click(page, "계획 추가");
  await select(page, "1학기 거주지", "r:");
  await select(page, "2학기 거주지", "r:");
  await click(page, "다음");
  await fill(page, "월 관리비·공과금 공통값", "80000");
  for (const term of [1, 2]) {
    await click(page, "자취방 직접 입력");
    const d = dialog(page);
    if (term === 1) await d.getByText("계획 1 · 2학기", { exact: true }).click();
    await fill(d, "방 이름", term === 1 ? "A방" : "B방");
    await fill(d, "보증금", term === 1 ? "200" : "500");
    await fill(d, "월세", "45");
    await click(d, "학기만");
    await click(d, "계약 구간 " + (3 - term) + " 삭제");
    await click(d, "확인할 달 모두 전액");
    if (term === 2) {
      await click(d, "2027-08 요금 수정");
      await select(d, "2027-08 월세", "zero");
      await select(d, "2027-08 관리비·공과금", "zero");
    }
    await expect(d.getByText(/출발지가 정해지지/)).toHaveCount(0);
    await click(d, "걸어서 등교 · 0원");
    await click(d, "비교에 추가");
  }
  await click(page, "비교 결과 보기");
  await expect(page.locator(".cost-row")).toHaveCount(1);
  await expect(page.locator(".total")).toHaveText("424만 원");
  await expect(page.locator(".place")).toContainText("A방 → B방");
  await page.locator(".cost-row > summary").click();
  await expect(page.locator(".row-detail")).toContainText("2,530,000원");
  await expect(page.locator(".row-detail")).toContainText("입주 잔액 5,000,000원");
});
test("C35 · 혼합 거주에서 정기권의 월과 일반 운임을 확인", async ({ page }) => {
  await personal(page);
  await fold(page, "학기별로 다르게");
  await click(page, "계획 추가");
  await select(page, "1학기 거주지", "dorm");
  await select(page, "2학기 거주지", "home");
  await page.getByText("정기권을 써요", { exact: true }).click();
  await fill(page, "본가 왕복비", "0");
  await fill(page, "정기권 월 단가", "60000");
  for (const ym of [9, 10, 11, 12]) await click(page, ym + "월");
  await fill(page, "정기권 없는 달의 일반 왕복비", "0");
  await click(page, "다음");
  await click(page, "1학기 입사 확정");
  await click(page, "1학기 장학금 수령");
  await click(page, "비교 결과 보기");
  await expect(page.locator(".total")).toHaveText("정기권 확인");
  await click(page, "상세 수정");
  await click(page, "다음");
  await page.getByText(/본가 정기권 적용 월 확인/).click();
  await click(page, "변경 적용");
  await expect(page.locator(".total")).toHaveText("134만 원");
  await expect(plan(page, "home")).toHaveCount(0);
  await click(page, "상세 수정");
  await click(page, "9월");
  await click(page, "다음");
  await expect(page.getByRole("checkbox", { name: /정기권 적용 월 확인/ })).not.toBeChecked();
  await click(page, "취소");
  await expect(page.locator(".total")).toHaveText("134만 원");
});

test("U21·C35 · 수경재 선발 조합에 따라 정기권을 해당 학기에만 반영", async ({ page }) => {
  await personal(page, "수경재");
  await click(page, "다음");
  for (const t of [1, 2]) {
    await select(page, t + "학기 미선발 시 대안", "home");
    await click(page, t + "학기 장학금 수령");
  }
  await page.getByText("정기권을 써요", { exact: true }).click();
  await fill(page, "본가 왕복비", "0");
  await fill(page, "정기권 월 단가", "60000");
  for (const ym of [3, 4, 5, 6, 9, 10, 11, 12]) await click(page, ym + "월");
  await fill(page, "정기권 없는 달의 일반 왕복비", "22000");
  const first = page.getByRole("checkbox", { name: /1학기 선발 시 · 본가 정기권/ });
  const second = page.getByRole("checkbox", { name: /2학기 선발 시 · 본가 정기권/ });
  await first.check();
  await expect(second).not.toBeChecked();
  const months = page.getByRole("group", { name: /1학기 선발 시 · 본가 정기권 이용 월/ });
  await expect(button(months, "3월")).toHaveAttribute("aria-pressed", "false");
  await expect(button(months, "9월")).toHaveAttribute("aria-pressed", "true");
  await click(page, "비교 결과 보기");
  const choices = page.locator(".scenario-list button");
  await expect(choices).toHaveCount(4);
  await choices.nth(1).click();
  await expect(plan(page, "dorm").locator(".total")).toHaveText("138.4만 원");
  await choices.nth(2).click();
  await expect(plan(page, "dorm").locator(".total")).toHaveText("정기권 확인");
  await choices.nth(3).click();
  await expect(plan(page, "dorm").locator(".total")).toHaveText("220만 원");
});

test("U22 · 본가 비용의 미리보기와 결과가 전체 통학과 2학기 통학을 구분", async ({ page }) => {
  await personal(page, "본가 통학");
  await fold(page, "학기별로 다르게");
  await click(page, "계획 추가");
  await select(page, "1학기 거주지", "dorm");
  await select(page, "2학기 거주지", "home");
  await fill(page, "본가 왕복비", "22000");
  const home = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "본가에서 출발" }) });
  await fold(home, "비용 더하기");
  await click(home, "본가 비용·절감 추가");
  await fill(home, "항목 이름", "식비");
  await fill(home, "단가", "500");
  await select(home, "계산 기준", "schoolDay");
  await expect(home.locator(".note")).toContainText("통학 · 112회 · 5.6만 원");
  await expect(home.locator(".note")).toContainText("수경재 → 통학 · 55회 · 2.75만 원");
  await select(home, "계산 기준", "term");
  await expect(home.locator(".note")).toContainText("수경재 → 통학 · 1회 · 500원");
  await select(home, "계산 기준", "schoolDay");
  await click(page, "다음");
  await click(page, "1학기 입사 확정");
  await click(page, "비교 결과 보기");
  const mix = page.locator('.cost-row[data-plan^="mix/"]');
  await mix.locator("summary").first().click();
  await expect(mix.locator(".ledger").first()).toContainText("55일 × 500원");
  await expect(mix.locator(".ledger").first()).toContainText("27,500원");
});

test("예시를 나갔다가 수경재만 선택하면 본가 요금을 묻지 않음", async ({ page }) => {
  await personal(page, "수경재");
  await click(page, "다음");
  await expect(headline(page)).toContainText("수경재");
  await expect(button(page, "1학기 장학금 수령")).toHaveAttribute("aria-pressed", "false");
  await click(page, "1학기 입사 확정");
  await click(page, "2학기 입사 확정");
  await click(page, "비교 결과 보기");
  await expect(page.locator(".total")).toHaveText("260만 원");
  await expect(page.locator(".cost-row")).toHaveCount(1);
});
