import type { Page } from "@playwright/test";
import {
  button,
  click,
  dialog,
  expect,
  field,
  fill,
  fold,
  plan,
  select,
  start,
  test,
} from "./helpers";
const origin = { lat: 37.65, lng: 126.89 },
  school = { lat: 37.7117333, lng: 126.8887833 };
const home = { label: "가상 출발지 31953", ...origin };
const option = { fareKrw: 1600, durationMin: 35, source: "odsay", walkMin: 7, transfers: 1 };
async function planner(page: Page, places = true) {
  await page.route("**/api/capabilities", (route) =>
    route.fulfill({ json: { places, transit: true } }),
  );
  await start(page);
  await click(page, "경로·셔틀 비교");
  const d = dialog(page);
  if (places) await expect(button(d, "장소 검색")).toBeVisible();
  else {
    await fill(d, "위도", String(origin.lat));
    await fill(d, "경도", String(origin.lng));
    await click(d, "출발 위치 지정");
  }
  return d;
}

test("P01 · 키가 없는 빌드에서 외부 조회 없이 직접 입력", async ({ page, request }) => {
  const flags = await request.get("/api/capabilities");
  expect(flags.headers()["cache-control"]).toBe("no-store");
  const capabilities = await flags.json();
  expect(capabilities).toEqual({ places: expect.any(Boolean), transit: expect.any(Boolean) });
  const invalid = await request.post("/api/places", { data: { query: " " } });
  expect(invalid.status()).toBe(400);
  const requests: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/(places|transit)/.test(r.url())) requests.push(r.url());
  });
  await start(page);
  await click(page, "경로·셔틀 비교");
  const d = dialog(page);
  if (!capabilities.places) {
    const result = await request.post("/api/places", { data: { query: "예시역" } });
    expect(result.status()).toBe(503);
    expect((await result.json()).error.code).toBe("NOT_CONFIGURED");
    await expect(button(d, "장소 검색")).toHaveCount(0);
  }
  if (!capabilities.transit) {
    const result = await request.post("/api/transit", { data: { from: origin, to: school } });
    expect(result.status()).toBe(503);
    expect((await result.json()).error.code).toBe("NOT_CONFIGURED");
    await expect(d.getByText("좌표로 지정하기")).toHaveCount(0);
  }
  await fill(d, "등교 요금", "0");
  await fill(d, "하교 요금", "1200");
  await click(d, "이 경로 적용");
  await expect(plan(page, "home").locator(".total")).toHaveText("13.44만 원");
  await expect(plan(page, "home").locator(".time")).toContainText("미확인");
  expect(requests).toEqual([]);
});

test("P01 · 주소를 보낸 뒤 각 방향을 따로 선택하고 실지출만 수정", async ({ page }) => {
  const places: unknown[] = [],
    requests: unknown[] = [],
    logs: string[] = [];
  page.on("console", (m) => logs.push(m.text()));
  await page.route("**/api/places", (route) => {
    places.push(route.request().postDataJSON());
    return route.fulfill({ json: { items: [home] } });
  });
  await page.route("**/api/transit", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        items: requests.length === 1 ? [option] : [{ ...option, fareKrw: 2200, durationMin: 47 }],
      },
    });
  });
  const d = await planner(page);
  await select(d, "경로를 적용할 곳", "gy");
  await click(d, "주소");
  await fill(d, "주소 검색어", "  가상 주소 31953  ");
  expect(places).toHaveLength(0);
  await expect(d).toContainText("카카오에 보내");
  await click(d, "장소 검색");
  await d.getByRole("button", { name: /가상 출발지/ }).click();
  expect(places).toEqual([{ query: "가상 주소 31953", kind: "address" }]);
  await expect(d).toContainText("두 지점의 좌표를 ODsay에 보내");
  expect(requests).toHaveLength(0);
  await fill(d, "등교 요금", "2300");
  await click(d, "등교 경로 조회");
  const item = d.getByRole("button", { name: /도보 7분 포함/ });
  await expect(item).toContainText("환승 1회");
  await expect(field(d, "등교 요금")).toHaveValue("2300");
  await item.click();
  await expect(field(d, "등교 요금")).toHaveValue("1600");
  await expect(field(d, "하교 요금")).toHaveValue("");
  await expect(d.locator(".preview-total")).toContainText("미정 · 미확인");
  await click(d, "하교 경로 조회");
  await item.click();
  expect(requests).toEqual([
    { from: origin, to: school },
    { from: school, to: origin },
  ]);
  await expect(d.locator(".preview-total")).toContainText("3,800원 · 1시간 22분");
  await fill(d, "등교 요금", "1500");
  await expect(d.locator(".preview-total")).toContainText("3,700원");
  await click(d, "이 경로 적용");
  await expect(plan(page, "rent/goyang").locator(".total")).toHaveText("659.44만 원");
  expect(page.url()).not.toContain("31953");
  expect(logs.join(" ")).not.toContain("31953");
  const saved = await page.evaluate(() =>
    [...Object.values(localStorage), ...Object.values(sessionStorage)].join(" "),
  );
  expect(saved).not.toContain("31953");
  await page.reload();
  await expect(button(page, "주 4일 학생 예시 보기")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("31953");
});

test("P01 · 늦은 편도 응답과 취소, 좌표 변경, 셔틀 연결 방향", async ({ page }) => {
  const requests: unknown[] = [];
  let release = () => {};
  const first = new Promise<void>((r) => (release = r));
  await page.route("**/api/transit", async (route) => {
    requests.push(route.request().postDataJSON());
    const n = requests.length;
    if (n === 1) await first;
    await route.fulfill({ json: { items: [n === 1 ? { ...option, fareKrw: 9999 } : option] } });
  });
  const d = await planner(page, false);
  await fill(d, "등교 요금", "2300");
  await fill(d, "등교 시간", "25");
  await click(d, "등교 경로 조회");
  await expect.poll(() => requests.length).toBe(1);
  await fill(d, "등교 요금", "1950");
  await click(d, "등교 경로 조회");
  const item = d.getByRole("button", { name: /도보 7분 포함/ });
  await expect(item).toContainText("1,600원");
  release();
  await expect(field(d, "등교 요금")).toHaveValue("1950");
  await item.click();
  await fill(d, "등교 요금", "1850");
  await click(d, "조회 전 직접 입력값 복원");
  await expect(field(d, "등교 요금")).toHaveValue("1950");
  await expect(field(d, "등교 시간")).toHaveValue("25");
  await expect(d).not.toContainText("9,999원");
  await d.getByText("하교 셔틀 이용", { exact: true }).click();
  await select(d, "하교 셔틀 정류장", "대곡");
  await click(d, "하교 연결 경로 조회");
  await item.click();
  expect(requests[2]).toEqual({ from: { lat: 37.6317813, lng: 126.8102838 }, to: origin });
  await expect(field(d, "하교 연결 요금")).toHaveValue("1600");
  await fill(d, "하교 연결 시간", "38");
  await click(d, "위치 지우기");
  await expect(field(d, "하교 연결 시간")).toHaveValue("38");
  await expect(field(d, "등교 요금")).toHaveValue("1950");
  await expect(field(d, "하교 연결 요금")).toHaveValue("");
  await click(d, "취소");
  await expect(plan(page, "home").locator(".total")).toHaveText("246.4만 원");
});

test("P01 · 오류, 한도, 미지원, 빈 응답에서도 기존 값 보존 및 자동 재시도 금지", async ({
  page,
}) => {
  const cases = [
    [504, "UPSTREAM_TIMEOUT", "조회 시간이 초과"],
    [502, "UPSTREAM_INVALID", "응답을 확인할 수 없어요"],
    [422, "UNSUPPORTED_ROUTE", "도시 내 길찾기"],
    [429, "RATE_LIMITED", "조회 한도"],
    [200, "", "경로를 찾지 못했어요"],
    [503, "NOT_CONFIGURED", ""],
  ] as const;
  let calls = 0;
  await page.route("**/api/transit", (route) => {
    const [status, code] = cases[calls++];
    return route.fulfill({
      status,
      json: code ? { error: { code, retryable: false } } : { items: [] },
    });
  });
  const d = await planner(page, false);
  await fill(d, "등교 요금", "2200");
  await fill(d, "등교 시간", "49");
  for (const [i, [, , text]] of cases.entries()) {
    await click(d, "등교 경로 조회");
    if (text) await expect(d.locator(".lookup-results").first()).toContainText(text);
    else await expect(button(d, "등교 경로 조회")).toHaveCount(0);
    expect(calls).toBe(i + 1);
    await expect(field(d, "등교 요금")).toHaveValue("2200");
    await expect(field(d, "등교 시간")).toHaveValue("49");
  }
});

test("P01 · 검색어 변경, 검색 중 취소, 폐기된 초안의 늦은 응답", async ({ page }) => {
  let release = () => {},
    calls = 0;
  const pending = new Promise<void>((r) => (release = r));
  await page.route("**/api/places", async (route) => {
    const n = ++calls;
    if (n !== 2) await pending;
    await route.fulfill({ json: { items: [n === 2 ? home : { ...home, label: "지연 응답" }] } });
  });
  const d = await planner(page);
  await fill(d, "장소명 검색어", "예시역");
  await click(d, "장소 검색");
  await expect.poll(() => calls).toBe(1);
  await fill(d, "장소명 검색어", "예시역2");
  await click(d, "장소 검색");
  await expect(d).toContainText(home.label);
  await click(d, "장소 검색");
  await expect.poll(() => calls).toBe(3);
  await click(d, "장소 검색 취소");
  await click(d, "장소 검색");
  await expect.poll(() => calls).toBe(4);
  await click(d, "취소");
  release();
  await click(page, "경로·셔틀 비교");
  await expect(field(d, "장소명 검색어")).toHaveValue("");
  await expect(d).not.toContainText("지연 응답");
  await fold(d, "좌표로 지정하기");
  await fill(d, "위도", "92");
  await fill(d, "경도", "127");
  await expect(button(d, "출발 위치 지정")).toBeDisabled();
});
