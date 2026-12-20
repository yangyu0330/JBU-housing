import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  button,
  checkWidth,
  click,
  dialog,
  expect,
  field,
  fill,
  headline,
  start,
  test,
} from "./helpers";

const endpoint = "**/api/room-posts";
const action = "최근 자취방 보기";
async function openBoard(page: Page) {
  await click(page, action);
  await click(dialog(page), "학교 모집 글");
}
const price20 = "화정역 복층 원룸텔 창문 없음 월 20만 원 이 조건으로 비교";
const price30 = "화정역 복층 원룸텔 창문 있음 월 30만 원 이 조건으로 비교";
const age = (days: number) =>
  new Date(Date.now() + 9 * 3600000 - days * 86400000).toISOString().slice(0, 10);
const post = {
  id: "1234",
  posted: age(5),
  location: "화정역",
  type: "원룸텔",
  loft: true,
  options: [
    { depositKrw: 3000000, rentKrw: 200000, window: "창문 없음" },
    { depositKrw: 3000000, rentKrw: 300000, window: "창문 있음" },
  ],
  earlier: ["1111"],
};
const feed = () => ({
  checkedAt: new Date().toISOString(),
  stale: false,
  partial: false,
  posts: [
    post,
    {
      ...post,
      id: "1100",
      posted: age(40),
      location: "고양동",
      type: "고시텔",
      loft: false,
      earlier: [],
      options: [],
    },
  ],
});

async function begin(page: Page) {
  await page.route(endpoint, (r) => r.fulfill({ json: feed() }));
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await openBoard(page);
  await expect(dialog(page)).toContainText("모집 글 2건");
}

test("방 찾기 · 첫 화면에서 시간표 없이 예산 필터 → 게시 가격 → 주 4일 바로 비교", async ({
  page,
}) => {
  await begin(page);
  const d = dialog(page);
  await expect(d.locator("article")).toHaveCount(2);
  await expect(d).toContainText("12개월 월세만 240만 원");
  await expect(d).toContainText("5일 전 등록");
  await d.getByText("주소와 가격이 같은 이전 글 1건").click();
  await expect(d.getByRole("link", { name: "이전 글 1 원문 보기" })).toHaveAttribute(
    "href",
    /list_no=1111$/,
  );
  await expect(d.getByRole("link", { name: "모집 글 원문 보기" }).first()).toHaveAttribute(
    "href",
    /joongbu\.ac\.kr\/board\.es\?.*bid=0022.*list_no=1234$/,
  );
  await click(d, "예산");
  await fill(d, "월세 상한", "25");
  await expect(d).toContainText("가격 미정 1건 제외");
  await expect(button(d, price30)).toHaveCount(0);
  await fill(d, "보증금 상한", "200");
  await expect(d).toContainText("조건에 맞는 모집 글이 없어요");
  await click(d, "예산 초기화");
  await click(d, "최근 30일");
  await expect(d).toContainText("모집 글 1건");
  await click(d, price20);
  await expect(field(d, "보증금")).toHaveValue("300");
  await expect(field(d, "월세")).toHaveValue("20");
  await expect(field(d, "월 관리비·공과금")).toHaveValue("");
  await expect(field(d, "자취방 왕복비")).toHaveValue("");
  await fill(d, "월 관리비·공과금", "5");
  await fill(d, "자취방 왕복비", "3000");
  await click(d, "비교에 추가");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "자취")).toHaveAttribute("aria-pressed", "true");
  await click(page, "이전");
  await expect(d).toContainText("입력한 조건을 지울까요");
  await click(d, "취소");
  await expect(page.locator("main")).toContainText("자취방 선택 완료");
  await click(page, "바로 비교");
  await expect(button(page, "월요일")).toBeFocused();
  await click(page, "월~목 · 주 4일");
  await expect(page.getByText("등교일을 하루 이상 선택해 주세요.")).toHaveCount(0);
  await expect(page.locator("#days")).toContainText("연 112일");
  await click(page, "바로 비교");
  await expect(headline(page)).toContainText("333.6만 원");
  const added = page.locator(".cost-row").first();
  await expect(added).toContainText("입주 잔액 325만 원");
  await added.locator("summary").first().click();
  await expect(added).toContainText("창문 없음");
  await expect(added.getByRole("link", { name: "중부대 게시글 원문" })).toHaveAttribute(
    "href",
    /list_no=1234$/,
  );
  await openBoard(page);
  await click(d, "화정역 복층 원룸텔 창문 없음 월 20만 원 담은 조건 수정");
  await expect(field(d, "자취방 왕복비")).toHaveValue("3000");
  await fill(d, "월세", "22");
  await expect(d).toContainText("직접 입력한 가격");
  await click(d, "변경 적용");
  await expect(page.locator(".cost-row")).toHaveCount(1);
  await expect(headline(page)).toContainText("357.6만 원");
  await click(page, "자취 지역 찾기");
  await expect(page.locator("main")).toContainText("과거 계약 678건");
  await openBoard(page);
  await expect(d).toContainText("모집 글 2건");
});

test("방 찾기 · 같은 모집 글의 두 조건에 명시적으로 비용을 적용해 차액 확인", async ({ page }) => {
  await begin(page);
  const d = dialog(page);
  await click(d, price20);
  await fill(d, "월 관리비·공과금", "5");
  await fill(d, "자취방 왕복비", "3000");
  await fill(d, "자취방 왕복 시간", "55");
  await click(d, "비교에 추가");
  await click(page, "월~목 · 주 4일");
  await click(page, "바로 비교");
  await openBoard(page);
  await click(d, price30);
  await expect(field(d, "월 관리비·공과금")).toHaveValue("");
  await expect(field(d, "자취방 왕복비")).toHaveValue("");
  await click(d, "관리비 5만 원 · 왕복비 3,000원 적용");
  await expect(field(d, "월 관리비·공과금")).toHaveValue("5");
  await expect(field(d, "자취방 왕복비")).toHaveValue("3000");
  await expect(field(d, "자취방 왕복 시간")).toHaveValue("");
  await expect(field(d, "월세")).toHaveValue("30");
  await click(d, "비교에 추가");
  await expect(page.locator(".cost-row .total")).toHaveText(["333.6만 원", "453.6만 원"]);
  await expect(headline(page)).toContainText("창문 없는 방이 연 120만 원 저렴해요");
});

test("방 찾기 · 찜만 복구하고 가격 미상, 취소와 추가 설정을 구분", async ({ page }) => {
  await begin(page);
  const d = dialog(page);
  await click(d, "고양동 고시텔 찜");
  await click(d, "찜 1");
  await expect(d.locator("article")).toHaveCount(1);
  await click(d, "고양동 고시텔 가격 미정 가격 직접 입력");
  await expect(field(d, "보증금")).toHaveValue("");
  await expect(field(d, "월세")).toHaveValue("");
  await click(d, "비교에 추가");
  await expect(field(d, "보증금")).toBeFocused();
  await click(d, "계약기간·추가 비용 설정");
  await expect(button(d, "학기만")).toBeVisible();
  await fill(d, "방 이름", "임시이름");
  await click(d, "취소");
  await expect(d.locator("article")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(button(page, action)).toBeVisible();
  expect(await page.evaluate(() => Object.values(localStorage))).toEqual(['["1100"]']);
  await page.reload();
  await expect(page.locator(".stats")).toContainText("1,721건");
  await openBoard(page);
  await expect(button(d, "고양동 고시텔 찜")).toHaveAttribute("aria-pressed", "true");
  await click(d, "찜 1");
  await click(d, "이 브라우저의 찜 모두 지우기");
  await click(d, "취소");
  await expect(button(d, "찜 1")).toHaveAttribute("aria-pressed", "true");
  await click(d, "이 브라우저의 찜 모두 지우기");
  await click(d, "찜 모두 지우기");
  await expect(d).toContainText("최근 글 중 찜한 방이 없어요");
  await click(d, "전체 글 보기");
  await expect(d.locator("article")).toHaveCount(2);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
test("방 찾기 · 서버 장애를 0건과 구분하고, 기존 입력과 1,721건의 과거 자료 유지", async ({
  page,
}) => {
  let attempts = 0;
  await page.route(endpoint, async (route) => {
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 503, json: {} });
    if (attempts === 2) return route.fulfill({ json: { ...feed(), stale: true } });
    if (attempts === 3) return route.fulfill({ json: { ...feed(), partial: true } });
    return route.fulfill({ json: { ...feed(), posts: [] } });
  });
  await start(page);
  expect(attempts).toBe(0);
  await openBoard(page);
  const d = dialog(page);
  await expect(d).toContainText("목록을 불러오지 못했어요");
  await expect(d).not.toContainText("모집 글 0건");
  await click(d, "목록 다시 읽기");
  await expect(d).toContainText("갱신이 지연");
  await expect(d).toContainText("모집 글 2건");
  await click(d, "목록 다시 읽기");
  await expect(d).toContainText("일부 글만");
  await click(d, "목록 다시 읽기");
  await expect(d).toContainText("최근 고양 모집 글이 없어요");
  await click(d, "다른 곳에서 본 방 직접 입력");
  await expect(field(d, "월세")).toHaveValue("");
  await click(d, "취소");
  await click(d, "닫기");
  await expect(page.locator(".cost-row")).toHaveCount(4);
  await click(page, "자취 지역 찾기");
  await expect(page.locator("main")).toContainText("과거 계약 132건");
});
test("방 찾기 · 열어둔 목록에서 새 글과 삭제를 반영하고 기존 예산을 유지", async ({ page }) => {
  const now = new Date();
  await page.clock.install({ time: now });
  let count = 0;
  await page.route(endpoint, async (route) => {
    count++;
    if (count === 1) return route.fulfill({ json: feed() });
    if (count === 2)
      return route.fulfill({
        json: {
          ...feed(),
          posts: [{ ...post, id: "1235", location: "대자동", posted: age(0), earlier: [] }],
        },
      });
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await openBoard(page);
  const d = dialog(page);
  await click(d, "예산");
  await fill(d, "월세 상한", "25");
  await expect(button(d, price20)).toBeVisible();
  await page.clock.fastForward(16 * 60 * 1000);
  await expect(d).toContainText("대자동 복층 원룸텔");
  await expect(button(d, price20)).toHaveCount(0);
  await expect(field(d, "월세 상한")).toHaveValue("25");
  await expect(d).not.toContainText("월 30만 원");
  await page.clock.fastForward(16 * 60 * 1000);
  await expect(d).toContainText("갱신이 지연");
  await expect(d).toContainText("대자동 복층 원룸텔");
  await page.clock.fastForward(48 * 60 * 60 * 1000);
  await expect(d).toContainText("목록을 불러오지 못했어요");
  await expect(d.locator("article")).toHaveCount(0);
});
test("방 찾기 · 동네별 월세 목록과 빠른 입력은 게시판 실패 시에도 작동", async ({ page }) => {
  const urls: string[] = [];
  page.on("request", (req) => urls.push(req.url()));
  await page.route(endpoint, (r) => r.abort());
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await openBoard(page);
  const d = dialog(page);
  await click(d, "동네별로 찾기");
  await expect(d.locator(".district-links a")).toHaveCount(4);
  await expect(d.getByRole("link", { name: "자리톡 · 중부대 고양캠퍼스 주변" })).toHaveAttribute(
    "href",
    /^https:\/\/vacancy\.zaritalk\.com\/university\/중부대학교고양캠퍼스-295$/,
  );
  const link = d.getByRole("link", { name: "대자동" });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noreferrer");
  const price = "보증금 / 월세 (만 원)";
  await fill(d, price, "500/35~45");
  await expect(button(d, "방 조건 직접 입력")).toBeDisabled();
  await fill(d, price, "월세 1,000 / 42.5만원");
  await expect(d).toContainText("12개월 월세만 510만 원");
  await click(d, "이 가격으로 비교");
  await expect(field(d, "보증금")).toHaveValue("1000");
  await expect(field(d, "월세")).toHaveValue("42.5");
  await expect(d).not.toContainText("학교 게시글 참고");
  await click(d, "비교에 추가");
  await click(page, "화~목 · 주 3일");
  await click(page, "방 조건 수정");
  await expect(page.locator("main")).toContainText("저장한 방 1개");
  await click(page, "비교 결과 보기");
  await expect(page.locator(".cost-row .total")).toContainText(/관리비 미정|왕복비 입력/);
  await expect(page.getByRole("region", { name: "남은 비용 입력" })).toContainText(
    "월세만 510만 원",
  );
  await click(page, "자취방 1 · 관리비·왕복비 입력");
  await expect(button(d, "결과에 반영")).toBeDisabled();
  await fill(d, "월 관리비·공과금", "5");
  await click(d, "결과에 반영");
  await expect(page.locator(".cost-row .total")).toContainText("왕복비 입력");
  await click(page, "자취방 1 · 왕복비 입력");
  await fill(d, "하루 왕복비", "0");
  await click(d, "결과에 반영");
  await expect(headline(page)).toContainText("570만 원");
  await expect(page.getByRole("region", { name: "남은 비용 입력" })).toHaveCount(0);
  expect(
    urls.some(
      (url) => url.includes("daangn") || url.includes("zaritalk") || url.includes("42.5만원"),
    ),
  ).toBe(false);
});
test("방 찾기 · 찜 저장 차단, 기간 밖 글과 잘못된 응답에 대응", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("blocked");
      },
    });
  });
  let bad = true;
  await page.route(endpoint, (r) =>
    r.fulfill({
      json: bad
        ? { ...feed(), posts: [{ ...post, id: "../9" }] }
        : { ...feed(), posts: [post, { ...post, id: "4321", posted: age(90) }] },
    }),
  );
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await openBoard(page);
  const d = dialog(page);
  await expect(d).toContainText("목록을 불러오지 못했어요");
  bad = false;
  await click(d, "목록 다시 읽기");
  await expect(d.locator("article")).toHaveCount(1);
  await click(d, "화정역 복층 원룸텔 찜");
  await expect(d).toContainText("저장이 꺼져");
  await click(d, "찜 1");
  await expect(d.locator("article")).toHaveCount(1);
});
test("방 찾기 · 320px와 데스크톱의 키보드 초점, 폭, 접근성", async ({ page }) => {
  test.setTimeout(75000);
  await page.setViewportSize({ width: 320, height: 740 });
  await begin(page);
  const d = dialog(page);
  async function audit() {
    await checkWidth(page);
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  }
  await click(d, "예산");
  await audit();
  await button(d, price30).press("Enter");
  await audit();
  await page.keyboard.press("Escape");
  await expect(button(d, price30)).toBeFocused();
  await click(d, "동네별로 찾기");
  await audit();
  await page.setViewportSize({ width: 1280, height: 850 });
  await click(d, "학교 모집 글");
  await checkWidth(page);
  await click(d, "닫기");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
