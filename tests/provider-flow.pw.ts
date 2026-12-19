import { button, click, dialog, expect, field, fill, plan, start, test } from "../e2e/helpers";

test("P01 · 실제 빌드의 장소·양방향·정류장 조회와 브라우저 노출 범위", async ({
  page,
  request,
}) => {
  const flags = await request.get("/api/capabilities");
  expect(await flags.json()).toEqual({ places: true, transit: true });
  const observed: string[] = [];
  const calls: string[] = [],
    external: string[] = [];
  const inspected: Promise<void>[] = [];
  page.on("console", (message) => observed.push(message.text()));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (["http:", "https:"].includes(url.protocol) && url.hostname !== "127.0.0.1")
      external.push(url.hostname);
    if (url.pathname === "/api/places" || url.pathname === "/api/transit")
      calls.push(r.method() + " " + url.pathname);
    observed.push(r.url(), r.postData() ?? "");
  });
  page.on("response", (r) => {
    if (["document", "script", "fetch"].includes(r.request().resourceType())) {
      inspected.push(
        r.text().then((body) => {
          observed.push(body);
        }),
      );
    }
  });
  await start(page);
  await click(page, "경로·셔틀 비교");
  const d = dialog(page);
  await fill(d, "장소명 검색어", " 테스트 정류장 ");
  expect(calls).toEqual([]);
  await click(d, "장소 검색");
  await d.getByRole("button", { name: /가상 정류장/ }).click();
  await click(d, "등교 경로 조회");
  await d.getByRole("button", { name: /1,550원 · 32분/ }).click();
  await expect(field(d, "하교 요금")).toHaveValue("");
  await click(d, "하교 경로 조회");
  await d.getByRole("button", { name: /1,850원 · 41분/ }).click();
  await expect(d.locator(".preview-total")).toContainText("3,400원 · 1시간 13분");
  await d.getByText("등교 셔틀 이용", { exact: true }).click();
  await fill(d, "등교 연결 요금", "700");
  await click(d, "등교 연결 경로 조회");
  await expect(d).toContainText("도시 내 길찾기로 조회할 수 없어요");
  await expect(field(d, "등교 연결 요금")).toHaveValue("700");
  await d.getByText("등교 셔틀 이용", { exact: true }).click();
  await d.getByText("하교 셔틀 이용", { exact: true }).click();
  await click(d, "하교 연결 경로 조회");
  await expect(d).toContainText("조회 한도");
  await d.getByText("하교 셔틀 이용", { exact: true }).click();
  await click(d, "이 경로 적용");
  await expect(button(page, "경로·셔틀 비교")).toBeVisible();
  await expect(plan(page, "home").locator(".total")).toHaveText("38.08만 원");
  await expect(plan(page, "home").locator(".time")).toContainText("136시간 16분");
  expect(calls).toEqual(["POST /api/places", ...Array(4).fill("POST /api/transit")]);
  await Promise.all(inspected);
  expect(external).toEqual([]);
  // The separate browser map SDK shares Kakao's domain with the REST API.
  const serverOnly =
    /fixture-place|fixture-route|omitted-fixture|dapi\.kakao\.com\/v2\/local\/|api\.odsay\.com/;
  expect(observed.flatMap((text) => text.match(serverOnly)?.[0] ?? [])).toEqual([]);
});
