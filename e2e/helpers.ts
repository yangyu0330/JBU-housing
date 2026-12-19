import { expect, test as base, type Page, type Locator } from "@playwright/test";

export const test = base.extend<{ noBrowserErrors: void }>({
  noBrowserErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

type Root = Page | Locator;
export const button = (root: Root, name: string) => root.getByRole("button", { name, exact: true });
export const click = (root: Root, name: string) => button(root, name).click();
export const toolName = {
  work: "아르바이트 계산 추가 지출에 필요한 시간",
  years: "4년 누적 비용 학년별로 살 곳 바꾸기",
  public: "공공임대 공고 고양·양주 LH 임대조건",
  timing: "계약 시기 분석 5년 월세지수와 내 조건",
};
export const field = (root: Root, label: string) => root.getByLabel(label, { exact: true });
export const fill = (root: Root, label: string, value: string) => field(root, label).fill(value);
export const select = (root: Root, label: string, value: string) =>
  field(root, label).selectOption(value);
export const fold = (root: Root, label: string) =>
  root.locator("summary:visible").filter({ hasText: label }).first().click();
export const plan = (page: Page, id: string) => page.locator('[data-plan="' + id + '"]');
export const front = "rent/campus_front",
  gy = "rent/goyang";
export const area = (page: Page, code: string) =>
  page.locator('[data-area="' + code + '"]').first();
export const dialog = (page: Page) => page.getByRole("dialog").last();
export const headline = (page: Page) => page.locator("main h1");
export async function start(page: Page, demo = true, waitData = true) {
  await page.goto("/");
  if (waitData) await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, demo ? "주 4일 학생 예시 보기" : "내 조건으로 비교하기");
  await expect(page.locator(demo ? ".results" : ".builder")).toBeVisible();
}
export async function personal(page: Page, ...modes: string[]) {
  await start(page, false);
  for (const name of [...modes, "월요일", "화요일", "수요일", "목요일"]) await click(page, name);
}
export async function room(page: Page, name: string, price = "45") {
  const d = dialog(page);
  await fill(d, "방 이름", name);
  await fill(d, "보증금", "200");
  await fill(d, "월세", price);
  await select(d, "월 관리비·공과금", "zero");
  await click(d, "걸어서 등교 · 0원");
  await click(d, "비교에 추가");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
export async function goRooms(page: Page) {
  await click(page, "상세 수정");
  await click(page, "다음");
  await click(page, "다음");
  await expect(headline(page)).toContainText("자취방");
}
export async function checkWidth(page: Page) {
  const overflow = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    return [...document.querySelectorAll("button, input, summary, h1, select, [role=dialog],.card")]
      .filter((e) => {
        const box = e.getBoundingClientRect();
        return box.width > 0 && (box.left < -1 || box.right > w + 1);
      })
      .map((e) => e.tagName + " " + e.textContent?.slice(0, 50));
  });
  expect(overflow).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(1);
}
