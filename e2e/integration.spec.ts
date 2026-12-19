import {
  click,
  dialog,
  expect,
  field,
  fill,
  fold,
  front,
  gy,
  plan,
  select,
  start,
  test,
} from "./helpers";

test("U05·U21 · 선발 가정과 비교 방향을 지역 탐색, 수정 취소 뒤에도 유지", async ({ page }) => {
  await start(page);
  await select(page, "1학기 입사", "pending");
  const selected = page.locator(".scenario-list button").last();
  await selected.click();
  await select(page, "기준", front);
  await expect(field(page, "비교 대상")).toHaveValue(gy);
  const total = await plan(page, "dorm").locator(".total").innerText();
  const check = async () => {
    await expect(selected).toHaveAttribute("aria-pressed", "true");
    await expect(plan(page, "dorm").locator(".total")).toHaveText(total);
    await expect(field(page, "기준")).toHaveValue(front);
    await expect(field(page, "비교 대상")).toHaveValue(gy);
  };
  await click(page, "지역 더 보기");
  await click(page, "이전");
  await check();
  await click(page, "상세 수정");
  await click(page, "다음");
  await click(page, "1학기 입사 확정");
  await click(page, "수정 취소");
  await check();
  await page.locator(".scenario-list button").first().click();
  await selected.click();
  await check();
});

test("U05·U21 · 학기별 비교를 복원하고 확정되지 않은 학기의 선발 가정을 유지", async ({ page }) => {
  await start(page);
  await select(page, "1학기 입사", "pending");
  await select(page, "첫 번째 계획", gy);
  await select(page, "두 번째 계획", front);
  await click(page, "자취 지역 찾기");
  await click(page, "이전");
  await expect(field(page, "첫 번째 계획")).toHaveValue(gy);
  await expect(field(page, "두 번째 계획")).toHaveValue(front);
  await select(page, "2학기 입사", "pending");
  const selected = page.locator(".scenario-list button").last();
  await selected.click();
  await select(page, "1학기 입사", "selected");
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await expect(selected).toContainText("2학기 선발");
  await expect(plan(page, "dorm").locator(".total")).toHaveText("242만 원");
});

test("U14 · 다른 방이 남아도 이탈한 비교 대상을 자동 교체하지 않음", async ({ page }) => {
  await start(page);
  await plan(page, gy).locator("summary").first().click();
  await click(plan(page, gy), "조건 복사");
  await click(dialog(page), "비교에 추가");
  await select(page, "비교 대상", gy);
  await select(page, "기준", front);
  await click(page, "지역 더 보기");
  await fold(page, "필터 수정");
  await fill(page, "월세 상한", "43");
  await click(page, "이전");
  await expect(page.locator(".pair-result")).toHaveCount(0);
  await expect(field(page, "기준")).toHaveValue("");
  await expect(field(page, "비교 대상")).toHaveValue(gy);
  await field(page, "기준").selectOption({ label: "고양동 복사본" });
  await expect(page.locator(".pair-result")).toContainText("연간 비용이 같아요");
});

test("C29 · 기존 계약 월세 수정 시 숨은 개강 전 비용을 미정으로 남기지 않음", async ({ page }) => {
  await start(page);
  await plan(page, front).locator("summary").first().click();
  await click(plan(page, front), "계약 수정");
  const d = dialog(page);
  await fill(d, "계약 1 시작일", "2027-02-01");
  await click(d, "이미 거주 중");
  await fill(d, "월세", "46");
  await expect(d).toContainText("기존 부담");
  await click(d, "변경 적용");
  await expect(plan(page, front).locator(".total")).toHaveText("616만 원");
});

test("C28·U14 · 두 학기 중 검색 조건을 이탈한 방만 삭제 대상으로 표시", async ({ page }) => {
  await start(page);
  await click(page, "상세 수정");
  await fold(page, "학기별로 다르게");
  await click(page, "계획 추가");
  await select(page, "1학기 거주지", "r:gy");
  await select(page, "2학기 거주지", "r:front");
  await click(page, "다음");
  await click(page, "다음");
  await click(page, "변경 적용");
  await click(page, "지역 더 보기");
  await fold(page, "필터 수정");
  await fill(page, "월세 상한", "43");
  await click(page, "이전");
  const mixed = page.locator('.omitted[data-plan^="mix/"]');
  await expect(mixed).toContainText("고양동 → 학교 앞");
  await click(mixed, "삭제");
  await expect(dialog(page)).toContainText("학교 앞 조건을 지울까요?");
  await click(dialog(page), "삭제");
  await expect(plan(page, gy)).toBeVisible();
  await expect(plan(page, front)).toHaveCount(0);
});
