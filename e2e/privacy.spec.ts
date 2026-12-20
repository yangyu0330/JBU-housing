import { test, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const keys = ["jbu.alerts.v1", "jbu.imports.v1", "jbu.room-posts.favorites.v1"];
test("이용 안내 · 브라우저 자료만 확인 후 삭제하고 외부 데이터는 유지한다", async ({
  page,
  context,
}) => {
  const requests: string[] = [];
  await page.goto("/");
  const link = page.getByRole("contentinfo").getByRole("link", { name: /정보 이용과 삭제/ });
  await expect(link).toHaveAttribute("target", "_blank");
  const tabPromise = context.waitForEvent("page");
  await link.click();
  const tab = await tabPromise;
  tab.on("request", (r) => {
    if (r.method() !== "GET") requests.push(r.method());
  });
  await expect(tab.getByRole("heading", { name: "정보 이용과 삭제", exact: true })).toBeVisible();
  await expect(tab.locator("#contact")).toContainText("확정되기 전");
  await expect(tab.locator("main")).toContainText("OpenAI");
  await tab.evaluate((names) => {
    for (const key of names) localStorage.setItem(key, "synthetic");
    localStorage.setItem("other-app", "preserve");
  }, keys);
  const erase = tab.getByRole("button", { name: "이 브라우저의 집부대 자료 지우기" });
  await erase.click();
  await tab.getByRole("button", { name: "취소" }).click();
  const values = () =>
    page.evaluate((names) => names.map((key) => localStorage.getItem(key)), keys);
  expect(await values()).toEqual(keys.map(() => "synthetic"));
  await erase.click();
  await tab.getByRole("button", { name: "저장 자료 모두 삭제" }).click();
  await expect(tab.getByRole("status")).toContainText("삭제했어요");
  expect(await values()).toEqual([null, null, null]);
  expect(await page.evaluate(() => localStorage.getItem("other-app"))).toBe("preserve");
  expect(requests).toEqual([]);
});
test("이용 안내 · 휴대폰 폭과 접근성 및 배포 저작권 고지", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 715 });
  await page.goto("/privacy");
  await page.getByRole("button", { name: "이 브라우저의 집부대 자료 지우기" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  const notices = await request.get("/third-party-notices.txt");
  expect(notices.status()).toBe(200);
  const text = await notices.text();
  for (const name of [
    "react@",
    "react-dom@",
    "lucide-react@",
    "Copyright (c) Meta Platforms",
    "Lucide Icons and Contributors",
    "SIL Open Font License",
    "@tesseract.js-data/kor@",
    "Permission is hereby granted",
    "Permission to use, copy",
    "worker.min.js.LICENSE.txt",
  ])
    expect(text.includes(name)).toBe(true);
});
