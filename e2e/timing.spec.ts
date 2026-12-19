import { checkWidth, click, dialog, expect, field, select, start, test, toolName } from "./helpers";

test("H06 월세지수와 실거래 체결일·입주월, 연말 경계, 표본 없음", async ({ page }) => {
  await start(page);
  await click(page, toolName.timing);
  const d = dialog(page);
  await expect(d).toContainText("변동률 중앙값 +0.09%");
  await expect(d).toContainText("상승 4회 · 하락 1회");
  await expect(d).toContainText("선택 표본 73건");
  await select(d, "실거래 권역", "campus_front");
  await expect(d).toContainText("2월 · 8건");
  await click(d, "임대 시작월");
  await expect(field(d, "실거래 권역")).toHaveValue("campus_front");
  await expect(d).toContainText("선택 표본 19건");
  await expect(d).toContainText("2월 · 10건");
  await expect(d).toContainText("3월 · 3건");
  await page.setViewportSize({ width: 320, height: 840 });
  await select(d, "시작 월", "6");
  await select(d, "비교 월", "8");
  await expect(d).toContainText("-0.0043%");
  await checkWidth(page);
  await select(d, "시작 월", "3");
  await select(d, "비교 월", "11");
  await expect(d).toContainText("+0.0045%");
  await checkWidth(page);
  await select(d, "시작 월", "2");
  await select(d, "비교 월", "3");
  await select(d, "지수 지역", "41630");
  await expect(d).toContainText("선택 표본 2건");
  await expect(d).toContainText("가격 자료 없음");
  await select(d, "시작 월", "12");
  await select(d, "비교 월", "2");
  await expect(d).toContainText("12월 → 다음 해 2월");
  await expect(d).toContainText("2021-12 → 2022-02");
  await checkWidth(page);
});
test("H06 실거래 로딩 실패여도 지수와 원문 유지", async ({ page }) => {
  await page.route("**/data/rent-*.json", (route) => route.abort());
  await start(page, true, false);
  await click(page, toolName.timing);
  const d = dialog(page);
  await expect(d).toContainText("지역 지수만");
  await expect(d).toContainText("변동률 중앙값 +0.09%");
  await expect(d.getByRole("link", { name: "한국부동산원 월간 시계열 통계표" })).toHaveAttribute(
    "href",
    /www.reb.or.kr/,
  );
});
