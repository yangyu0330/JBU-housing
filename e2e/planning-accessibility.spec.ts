import AxeBuilder from "@axe-core/playwright";
import {
  button,
  checkWidth,
  click,
  dialog,
  expect,
  field,
  fill,
  fold,
  front,
  plan,
  select,
  start,
  test,
  toolName,
} from "./helpers";

test("H01 결과에서 공동 계약을 복사하고 원래 계획과 비교", async ({ page }) => {
  await start(page);
  const d = dialog(page);
  await fold(page, "공동 자취·보증금 대출");
  await select(page, "분담·대출을 계산할 방", "front");
  await click(page, "복사해서 비교");
  await expect(d.getByRole("heading", { name: "공동 자취와 보증금" })).toBeFocused();
  await d.getByText("공동 자취 비용 나누기").click();
  await fill(d, "나를 포함한 인원", "1");
  await click(d, "비교에 추가");
  await expect(field(d, "나를 포함한 인원")).toBeFocused();
  await fill(d, "나를 포함한 인원", "2");
  await d.getByText("항목별로 내 비율 정하기").click();
  await fill(d, "월세 분담률", "37.5");
  await click(d, "비교에 추가");
  await expect(plan(page, front).locator("summary").first()).toContainText("678만 원");
  const clone = page.locator("[data-plan]").filter({ hasText: "학교 앞 복사본" });
  await expect(clone.locator("summary").first()).toContainText("292.5만 원");
  await expect(page.locator("[data-plan]")).toHaveCount(5);
});

for (const width of [320, 360, 768, 1280]) {
  test("H07 계약·계획 도구 키보드와 폭 " + width, async ({ page }) => {
    test.setTimeout(85000);
    await page.setViewportSize({ width, height: 820 });
    await start(page);
    await fold(page, "공동 자취·보증금 대출");
    await checkWidth(page);
    const d = dialog(page);
    const check = async () => {
      await checkWidth(page);
      expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      if (width === 360) {
        const audit = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
      }
    };
    for (const label of [...Object.values(toolName), "이 방에 설정"]) {
      const trigger = button(page, label);
      await expect(trigger).toHaveAccessibleName((await trigger.innerText()).replace(/\s+/g, " "));
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(d).toBeVisible();
      if (label === "이 방에 설정") {
        await d.getByText("공동 자취 비용 나누기").click();
        await d.getByText("항목별로 내 비율 정하기").click();
        await d.getByText("보증금 대출이자 반영하기").click();
        await d.getByText("보증금 적용 월 직접 선택").click();
      }
      if (label === toolName.work) await click(d, "시급·시간 예시");
      if (label === toolName.years) {
        await fold(d, "비용 내역과 조정");
        await select(d, "A안 2028학년도 변동", "add");
        await fill(d, "A안 2028학년도 조정 금액", "300000");
      }
      await check();
      await page.keyboard.press("Escape");
      if (label === "이 방에 설정") {
        await expect(d).toHaveAccessibleName("입력한 조건을 버릴까요?");
        await check();
        await page.keyboard.press("Escape");
        await expect(d.getByRole("checkbox", { name: "공동 자취 비용 나누기" })).toBeChecked();
        await page.keyboard.press("Escape");
        await expect(d).toHaveAccessibleName("입력한 조건을 버릴까요?");
        await button(d, "변경 버리기").press("Enter");
      }
      await expect(d).not.toBeVisible();
      await expect(trigger).toBeFocused();
    }
  });
}
