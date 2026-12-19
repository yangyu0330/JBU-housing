import {
  area,
  click,
  dialog,
  expect,
  fill,
  fold,
  front,
  gy,
  headline,
  plan,
  select,
  start,
  test,
} from "./helpers";

test("W7 · 발표 순서대로 한 번의 예시에서 일정, 장학금, 지역, 계약을 변경", async ({ page }) => {
  await start(page);
  const school = plan(page, front);
  const pair = page.locator(".pair-result");
  for (const [day, count, amount] of [
    ["금요일", "142일", "312.4만 원"],
    ["금요일", "112일", "246.4만 원"],
    ["월요일", "85일", "187만 원"],
    ["월요일", "112일", "246.4만 원"],
  ]) {
    await click(page, day);
    await expect(page.locator(".headline")).toContainText(count);
    await expect(plan(page, "home").locator(".total")).toHaveText(amount);
  }
  await expect(headline(page)).toContainText("수경재가 통학보다 연 4만 4천 원");
  await click(page, "2학기 장학금");
  const answer = "통학이 수경재보다 연 15만 6천 원";
  await expect(headline(page)).toContainText(answer);
  await click(page, "자취 지역 찾기");
  await fold(page, "필터 수정");
  await click(page, "기간 해제");
  await expect(page.getByRole("heading", { name: /353건/ })).toBeVisible();
  await select(page, "과거 계약기간", "12");
  await expect(page.getByRole("heading", { name: /132건/ })).toBeVisible();
  await expect(area(page, "campus_front")).toContainText("19건");
  await expect(area(page, "goyang")).toContainText("27건");
  await click(page, "이전");
  await expect(headline(page)).toContainText(answer);

  for (const [id, label, minutes] of [
    [front, "학교 앞", "20"],
    [gy, "고양동", "50"],
  ]) {
    await plan(page, id).locator("summary").first().click();
    await fill(page, label + " 왕복 시간", minutes);
  }
  await expect(pair).toContainText("26만 4천 원");
  await expect(pair).toContainText("56시간");
  await click(school, "조건 복사");
  const d = dialog(page);
  await click(d, "학기만");
  await click(d, "확인할 달 모두 전액");
  await click(d, "2027-08 요금 수정");
  await select(d, "2027-08 월세", "zero");
  await select(d, "2027-08 관리비·공과금", "zero");
  await expect(d).toContainText("합계 4,240,000원");
  await click(d, "비교에 추가");
  const copy = page.locator(".cost-row").filter({ hasText: "학교 앞 복사본" });
  await expect(copy.locator(".total")).toHaveText("466만 원");
  await expect(school.locator(".total")).toHaveText("678만 원");
  await expect(pair).toContainText("56시간");
  await expect(pair).toContainText("4,714원");
  await expect(headline(page)).toContainText(answer);
});
