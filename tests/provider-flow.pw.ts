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

test("집부대 AI · 실제 빌드의 세션·동일 출처·시간표 재판독·원문 확인과 노출 범위", async ({
  page,
}) => {
  const external: string[] = [],
    checked: Promise<void>[] = [],
    codes: number[] = [],
    calls: string[] = [];
  let exposed = false;
  const guard = (s: string) => {
    if (
      /fixture-ai-local|omitted-fixture|api\.openai\.com\/v1|Bearer fixture|expectedOpenaiSubset/.test(
        s,
      )
    )
      exposed = true;
  };
  page.on("console", (m) => guard(m.text()));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (/^https?:/.test(url.protocol) && url.hostname !== "127.0.0.1") external.push(url.hostname);
    guard(r.url());
    guard(r.postData() ?? "");
    guard(JSON.stringify(r.headers()));
    if (url.pathname === "/api/ai/drafts") {
      const body = r.postDataJSON();
      expect(r.headers()["x-jbu-csrf"]).toBeTruthy();
      expect(body).not.toHaveProperty("model");
      calls.push(body.source?.check ?? body.task);
    }
  });
  page.on("response", (r) => {
    if (["fetch", "script", "document"].includes(r.request().resourceType()))
      checked.push(r.text().then(guard));
    if (r.url().includes("/api/ai/drafts")) codes.push(r.status());
  });
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, "AI로 자취방 고르기");
  const d = dialog(page);
  await click(d, "예문 넣기 · 보증금 500만 원, 월세 50만 원");
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => document.cookie.includes("jbu-local-ai"))).toBe(false);
  await click(d, "조건 읽기");
  await click(d, "이 조건 미리 보기");
  await expect(d).toContainText("계약 132건");
  await click(d, "방 두 곳으로 한 주 체험");
  await click(d, "사진·문장으로 일정 추가");
  await click(d, "시간표 사진");
  await d.locator("input[type=file]").setInputFiles("docs/openai/examples/week-crop.png");
  await click(d, "이 부분만 읽기");
  await click(d, "Astra로 한 번 더 읽기");
  await expect(d).toContainText("두 결과의 일정이 같아요");
  await click(d, "입력 취소");
  await click(d, "앞 5회");
  await click(d, "5일 반영하고 질문 보기");
  await click(d, "AI로 공손하게 바꾸기");
  await expect(button(d, "AI로 공손하게 바꾸기")).toBeEnabled();
  await click(d, "이 질문 들고 방 보러 가기");
  await expect(button(d, "음성 안내 시작")).toHaveCount(0);
  await click(d, "예문 넣기 · 말 정정");
  await click(d, "답변 정리");
  await expect(d).toContainText("정정된 답변");
  await expect(d).toContainText("월 인터넷 추가액 미정 → 0원");
  await expect(button(d, "이 방에 반영")).toBeDisabled();
  await Promise.all(checked);
  expect(calls).toEqual(["search", "week", "independent", "ask", "answer"]);
  expect(codes).toEqual([200, 200, 200, 200, 200]);
  expect(external).toEqual([]);
  expect(exposed).toBe(false);
});
