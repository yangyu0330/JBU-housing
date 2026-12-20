import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { button, checkWidth, click, dialog, expect, field, fill, test } from "./helpers";

const age = (days: number) =>
  new Date(Date.now() + 9 * 3600000 - days * 86400000).toISOString().slice(0, 10);
function payload(step = 0) {
  const checkedAt = new Date(Date.now() - (3 - step) * 60000).toISOString();
  const state = { checkedAt, stale: false, partial: false };
  const main = {
    source: "wishes",
    id: "33",
    area: "고양동",
    kind: "원룸",
    posted: age(9),
    updated: age(5),
    rentKrw: step === 2 ? 410000 : 450000,
    feeKrw: 80000,
    depositKrw: 10000000,
    trips: [
      { pick: { area: "고양동", line: "033", to: 79, from: 4 }, toMeters: 58, fromMeters: 61 },
      { pick: { area: "고양동", line: "85", to: 19, from: 136 }, toMeters: 58, fromMeters: 61 },
    ],
  };
  const far = {
    ...main,
    id: "84",
    area: "행신동",
    kind: "투룸",
    rentKrw: 650000,
    updated: age(1),
    trips: [
      { pick: { area: "행신동", line: "85", to: 91, from: 66 }, toMeters: 613, fromMeters: 567 },
    ],
  };
  const short = {
    source: "zalbang",
    id: "77",
    area: "화정동",
    kind: "단기숙박",
    posted: age(7),
    updated: age(6),
    trips: [
      { pick: { area: "화정동", line: "85", to: 100, from: 57 }, toMeters: 186, fromMeters: 157 },
    ],
  };
  return {
    checkedAt,
    stale: false,
    providers: {
      wishes: {
        ...state,
        partial: step === 1,
        items: step === 0 ? [main, far] : [main, far, { ...main, id: "36" }],
      },
      zalbang: { ...state, items: [short] },
    },
  };
}
async function stub(page: Page) {
  const state = { checkedAt: new Date().toISOString(), partial: false, stale: false };
  await page.route("**/api/room-posts", (r) => r.fulfill({ json: { ...state, posts: [] } }));
  await page.route("**/api/housing-notices", (r) => r.fulfill({ json: { ...state, items: [] } }));
}
async function open(page: Page) {
  await stub(page);
  await page.route("**/api/route-offers", (r) => r.fulfill({ json: payload() }));
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, "최근 자취방 보기");
  const d = dialog(page);
  await expect(d.getByRole("article", { name: "고양동 원룸" })).toBeVisible();
  return d;
}

test("노선 매물 · 주소와 선택 노선을 동기화하고 새로고침 시 예산은 현재 탭에만 복원한다", async ({
  page,
}) => {
  const d = await open(page);
  await click(d, "033번");
  await expect(page).toHaveURL(/\/rooms\?line=033$/);
  await click(d, "85번");
  await expect(page).toHaveURL(/\/rooms\?line=85$/);
  await click(d, "1km로 넓히기 +1");
  await click(d, "조건");
  await field(d, "노선 주변 동네").selectOption({ label: "고양동" });
  await fill(d, "노선 매물 월세 상한", "45");
  await fill(d, "노선 매물 보증금 상한", "1000");
  await expect(d).toContainText("월세 45만 원 이하");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    line: "85",
    stopMeters: "1000",
    area: "고양동",
  });
  await page.reload();
  await expect(button(d, "85번")).toHaveAttribute("aria-pressed", "true");
  await expect(button(d, "600m로 좁히기")).toBeVisible();
  await click(d, "조건 적용");
  await expect(field(d, "노선 주변 동네")).toHaveValue("고양동");
  await expect(field(d, "노선 매물 월세 상한")).toHaveValue("45");
  await expect(field(d, "노선 매물 보증금 상한")).toHaveValue("1000");
  await click(d, "조건 초기화");
  await expect(page).toHaveURL(/\/rooms\?line=85&stopMeters=1000$/);
  await page.reload();
  await click(d, "조건");
  await expect(field(d, "노선 매물 월세 상한")).toHaveValue("");
  await expect(field(d, "노선 매물 보증금 상한")).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/");
});

test("노선 매물 · 방 이름에 가격을 중복 표시하지 않고 계약 수정 후 새 월세로 비교한다", async ({
  page,
}) => {
  const d = await open(page);
  await click(d, "033번");
  await click(d, "이 방으로 비교");
  await expect(field(d, "방 이름")).toHaveValue("고양동 원룸");
  await click(d, "원문 관리비 8만 원으로 채우기");
  await fill(d, "자취방 왕복비", "3300");
  await click(d, "비교에 추가");
  await click(page, "월~목 · 주 4일");
  await expect(page.locator("main")).toContainText("고양동 원룸 · 월세 45만 원");
  await click(page, "바로 비교");
  await expect(page.locator("main h1")).toContainText("672.96만");
  await click(page, "상세 수정");
  await click(page, "다음");
  await click(page, "계약 수정");
  await fill(d, "월세", "50");
  await click(d, "변경 적용");
  await expect(page.getByText("고양동 원룸", { exact: true })).toBeVisible();
  await expect(page.locator("main")).toContainText("보증금 1,000만 원 · 월세 50만 원");
  await click(page, "변경 적용");
  await expect(page.locator("main h1")).toContainText("732.96만");
  await expect(page.locator("main h1")).not.toContainText("45만 원");
});

test("첫 화면 · 스크립트가 늦어도 첫 선택으로 자취방 목록을 연다", async ({ page }) => {
  await stub(page);
  await page.route("**/api/route-offers", (r) => r.fulfill({ json: payload() }));
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/_next/static/**", async (r) => {
    if (r.request().resourceType() === "script") await blocked;
    await r.continue().catch(() => {});
  });
  try {
    await page.goto("/", { waitUntil: "commit" });
    await expect(button(page, "내 조건으로 비교하기")).toBeDisabled();
    await button(page, "최근 자취방 보기").click({ noWaitAfter: true });
    await page.waitForURL((u) => u.pathname === "/rooms", { waitUntil: "commit" });
  } finally {
    release();
  }
  await expect(dialog(page).getByRole("article", { name: "고양동 원룸" })).toBeVisible();
});

test("노선 매물 · 잘못된 금액은 탭을 옮겨도 비교·알림 조건에 전달되지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const d = await open(page);
  await click(d, "조건");
  await fill(d, "노선 매물 월세 상한", "45");
  await fill(d, "노선 매물 월세 상한", "25만");
  await expect(button(d, "새 방 알림")).toBeDisabled();
  await expect(d.getByRole("article")).toHaveCount(0);
  await expect(d).not.toContainText("월세 45만 원 이하");
  await click(d, "조건 수정");
  await expect(field(d, "노선 매물 월세 상한")).toBeFocused();
  await click(d, "학교 모집 글");
  await click(d, "노선 매물");
  await expect(field(d, "노선 매물 월세 상한")).toHaveValue("25만");
  await fill(d, "노선 매물 보증금 상한", "200000");
  await fill(d, "노선 매물 월세 상한", "25");
  await expect(button(d, "새 방 알림")).toBeDisabled();
  await expect(d).toContainText("100,000만 원 이하");
  await click(d, "조건 초기화");
  await expect(button(d, "이 방으로 비교")).toBeVisible();
  await fill(d, "노선 매물 월세 상한", "25");
  await expect(button(d, "이 방으로 비교")).toHaveCount(0);
  await click(d, "새 방 알림");
  await expect(field(d, "최대 월세")).toHaveValue("25");
  await fill(d, "최대 월세", "2x");
  await expect(button(d, "맞춤 알림 켜기")).toBeDisabled();
  await expect(d).not.toContainText("현재 일치하는 글");
  expect(await page.evaluate(() => localStorage.getItem("jbu.alerts.v1"))).toBeNull();
  await fill(d, "최대 월세", "23");
  await click(d, "맞춤 알림 켜기");
  await expect(d).toContainText("새 소식 0건");
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("jbu.alerts.v1")!).rules.rent),
  ).toBe(230000);
});

test("노선 매물 · 주소 입력 없이 한 번에 비교하고 선택한 노선과 관리비가 이어진다", async ({
  page,
}) => {
  const outgoing: string[] = [];
  page.on("request", (r) => outgoing.push(r.url()));
  const d = await open(page);
  await expect(button(d, "노선 매물")).toHaveAttribute("aria-pressed", "true");
  await expect(d.getByRole("article", { name: "고양동 원룸" })).toHaveCount(1);
  await expect(d.getByRole("article", { name: "화정동 단기숙박" })).toBeVisible();
  await expect(d.getByRole("article", { name: "행신동 투룸" })).toHaveCount(0);
  await click(d, "85번");
  await expect(d.getByRole("button", { name: /고양동 원룸.*033번.*등하교 경로 보기/ })).toHaveCount(
    0,
  );
  await click(d, "1km로 넓히기 +1");
  await expect(d.getByRole("article", { name: "행신동 투룸" })).toContainText("613m");
  await click(d, "조건");
  await fill(d, "노선 매물 월세 상한", "45");
  await expect(d.getByRole("article")).toHaveCount(1);
  await d.getByRole("button", { name: /고양동 원룸.*85번.*천사의집.*등하교 경로 보기/ }).click();
  await expect(d).toContainText("천사의집");
  await click(d, "노선 매물");
  await expect(button(d, "85번")).toHaveAttribute("aria-pressed", "true");
  await click(d, "이 방으로 비교");
  await expect(field(d, "보증금")).toHaveValue("1000");
  await expect(field(d, "월세")).toHaveValue("45");
  await expect(field(d, "월 관리비·공과금")).toHaveValue("");
  await expect(d.getByRole("link", { name: "위시스 원문 보기" })).toHaveAttribute(
    "href",
    "https://wishes.co.kr/map/33",
  );
  await click(d, "원문 관리비 8만 원으로 채우기");
  await expect(field(d, "월 관리비·공과금")).toHaveValue("8");
  await click(d, "033·85번 정류장과 요금 보기");
  await expect(field(d, "출발 동네")).toHaveValue("고양동");
  await expect(d).toContainText("천사의집");
  await click(d, "85번 왕복 기본요금 5,300원 적용");
  await expect(field(d, "자취방 왕복비")).toHaveValue("5300");
  await click(d, "비교에 추가");
  await click(page, "화~목 · 주 3일");
  await expect(page.locator("main")).toContainText("고양동 원룸");
  expect(
    outgoing.some(
      (url) =>
        url.includes("wishes.co.kr") || url.includes("zalbang.com") || url.includes("maxRentMan"),
    ),
  ).toBe(false);
});

test("노선 매물 · 출처 하나가 중단돼도 유효한 숙소를 유지하고 갱신 지연을 공실 없음으로 표시하지 않는다", async ({
  page,
}) => {
  await stub(page);
  const response = payload();
  response.providers.wishes.stale = true;
  await page.route("**/api/route-offers", (r) => r.fulfill({ json: response }));
  await page.goto("/rooms?line=85&stopMeters=1000");
  const d = dialog(page);
  await expect(button(d, "85번")).toHaveAttribute("aria-pressed", "true");
  await expect(button(d, "600m로 좁히기")).toBeVisible();
  await expect(d).toContainText("일부 출처나 글");
  await expect(d).not.toContainText("조건에 맞는 월세가 없어요");
  await expect(d.getByRole("article", { name: "고양동 원룸" })).toHaveCount(0);
  await expect(d.getByRole("link", { name: "잘방 원문 보기" })).toHaveAttribute(
    "href",
    "https://zalbang.com/rooms/77",
  );
  await click(d, "학교 모집 글도 보기");
  await expect(button(d, "학교 모집 글")).toHaveAttribute("aria-pressed", "true");
});

test("노선 매물 · 033번 새 글과 가격 인하를 한 번씩만 전하고 일부 수집 때는 보류한다", async ({
  page,
}) => {
  let step = 0;
  await stub(page);
  await page.route("**/api/route-offers", (r) => r.fulfill({ json: payload(step) }));
  await page.goto("/rooms?line=033");
  const d = dialog(page);
  await expect(button(d, "033번")).toHaveAttribute("aria-pressed", "true");
  await expect(button(d, "이 방으로 비교")).toBeVisible();
  await click(d, "새 방 알림");
  await expect(field(d, "통학 노선")).toHaveValue("033");
  await click(d, "맞춤 알림 켜기");
  await expect(d).toContainText("새 소식 0건");
  step = 1;
  await page.reload();
  await expect(d).toContainText("일부 출처나 글");
  await expect(button(d, "맞춤 알림")).toBeVisible();
  step = 2;
  await page.reload();
  await click(d, "맞춤 알림 2");
  await expect(d.locator(".watch-item")).toHaveCount(2);
  await expect(d).toContainText("월세 인하 45만 원 → 41만 원");
  await expect(d).toContainText("월 합계 53만 원 → 49만 원 (감소)");
  await expect(d).toContainText("새로 찾은 글");
  await expect(d.locator(".watch-item").last()).toHaveAttribute(
    "href",
    "https://wishes.co.kr/map/36",
  );
  await click(d, "모두 읽음");
  await page.reload();
  await expect(button(d, "이 방으로 비교")).toHaveCount(2);
  await click(d, "맞춤 알림");
  await expect(d).toContainText("새 소식 0건");
});

test("노선 매물 · 순차 조회 중 첫 묶음과 뒤늦게 확인된 기존 글을 새 글로 알리지 않는다", async ({
  page,
}) => {
  let step = 0;
  await stub(page);
  await page.route("**/api/route-offers", (r) => {
    const feed = payload(step);
    return r.fulfill({
      json: {
        ...feed,
        providers: {
          wishes: {
            ...feed.providers.wishes,
            partial: step === 0,
            rotating: true,
            items: feed.providers.wishes.items.map((o) => ({ ...o, verifiedAt: feed.checkedAt })),
          },
          zalbang: null,
        },
      },
    });
  });
  await page.goto("/rooms");
  const d = dialog(page);
  await expect(d).toContainText("나누어 확인");
  await click(d, "새 방 알림");
  await click(d, "맞춤 알림 켜기");
  await expect(d).toContainText("위시스 순차 확인 중");
  await expect(d).toContainText("잘방 알림 기준 대기 중");
  step = 2;
  await page.reload();
  await click(d, "맞춤 알림 1");
  await expect(d).toContainText("월 합계 53만 원 → 49만 원");
  await expect(d.locator(".watch-item")).not.toContainText("새로 찾은 글");
});

test("노선 매물 · 작은 화면과 데스크톱에서 지도 링크, 예산과 노선 버튼의 접근성을 확인한다", async ({
  page,
}) => {
  test.setTimeout(80000);
  await page.setViewportSize({ width: 320, height: 760 });
  const d = await open(page);
  await click(d, "1km로 넓히기 +1");
  await click(d, "조건");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 840 });
    await checkWidth(page);
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  }
  await d
    .getByRole("button", { name: /고양동 원룸.*033번.*교내.*58m.*61m.*등하교 경로 보기/ })
    .press("Enter");
  await expect(d).toContainText("천사의집");
});

test("노선 매물 · 실제 비교용 계약과 노선·가격 알림을 중복 입력 없이 확인한다", async ({
  page,
}) => {
  const checkedAt = new Date().toISOString();
  await page.route("**/api/rent-market", (r) =>
    r.fulfill({
      json: {
        checkedAt,
        from: age(89),
        to: age(0),
        stale: false,
        deals: Array.from({ length: 6 }, (_, i) => ({
          area: "행신동",
          depositKrw: i === 5 ? 3000000 : 10000000,
          rentKrw: 400000 + i * 10000,
          sqm: 27,
          signedOn: age(i + 2),
          months: 12,
          house: "연립다세대",
        })),
      },
    }),
  );
  const d = await open(page);
  await expect(d.getByRole("article", { name: "고양동 원룸" })).toContainText(
    "평균 관리비 8만 원 포함 시 월 53만 원",
  );
  await click(d, "85번");
  await click(d, "1km로 넓히기 +1");
  await click(d, "조건");
  await field(d, "노선 주변 동네").selectOption("행신동");
  await fill(d, "노선 매물 월세 상한", "67");
  await fill(d, "노선 매물 보증금 상한", "1000");
  await d.getByText("같은 보증금의 행신동 실거래 보기").click();
  await expect(d).toContainText("행신동 과거 계약 5건");
  await expect(d).toContainText("월세 중간값 42만 원");
  await click(d, "새 방 알림");
  await expect(field(d, "통학 노선")).toHaveValue("85");
  await expect(field(d, "등하교 정류장 거리")).toHaveValue("1000");
  await expect(field(d, "찾는 동네")).toHaveValue("행신동");
  await expect(field(d, "최대 월세")).toHaveValue("67");
  await expect(field(d, "최대 보증금")).toHaveValue("1000");
  await click(d, "노선 매물로 돌아가기");
  await expect(d.getByRole("article")).toHaveCount(1);
  expect(await page.evaluate(() => Object.keys(localStorage))).not.toContain("jbu.alerts.v1");
});

test("노선 매물 · 삼송역 주변 동네와 85번 필터에 따라 외부 검색 위치만 바꾸고 직접 요청하지 않는다", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (/daangn\.com|naver\.com/.test(r.url())) external.push(r.url());
  });
  const d = await open(page);
  const find = d.getByRole("complementary", { name: "다른 사이트에서 더 찾기" });
  await expect(find.getByRole("link")).toHaveCount(2);
  await click(d, "033번");
  await expect(find.getByRole("link", { name: /삼송역6번출구 주변/ })).toHaveAttribute(
    "href",
    /37\.6534667,126\.8962833,16&b=B2/,
  );
  await click(d, "조건");
  const area = field(d, "노선 주변 동네");
  await area.selectOption("동산동");
  await expect(d.getByRole("article")).toHaveCount(0);
  await expect(find.getByRole("link", { name: /동산동 원룸/ })).toHaveAttribute(
    "href",
    /realty\.daangn\.com.*동산동\/원룸\/월세/,
  );
  await area.selectOption("원흥동");
  await expect(find.getByRole("link", { name: /삼송리슈빌센트럴파크/ })).toBeVisible();
  await click(d, "85번");
  await expect(area).toHaveValue("");
  await expect(find.getByRole("link", { name: /화정역4번출구 주변/ })).toBeVisible();
  await area.selectOption("벽제동");
  await expect(find.getByRole("link", { name: /고양동삼거리 주변/ })).toBeVisible();
  await expect(area.locator('option[value="지축동"]')).toHaveCount(0);
  expect(external).toEqual([]);
});

test("노선 매물 · 85번에서 고시원 시설 정보로 이동하되 모집과 구분하고 돌아오면 노선을 유지한다", async ({
  page,
}) => {
  const d = await open(page);
  await click(d, "85번");
  await click(d, "조건");
  await field(d, "노선 주변 동네").selectOption("화정동");
  await d.getByText("고시원 주소 14곳 · 공실 미확인").click();
  await expect(d).toContainText("예산을 적용하지 않아요");
  await expect(d.getByRole("article")).toHaveCount(1);
  await click(d, "화정동 14곳 보기");
  await expect(button(d, "동네별로 찾기")).toHaveAttribute("aria-pressed", "true");
  await expect(d.getByRole("heading", { name: "화정동 고시원 · 주소 14곳" })).toBeVisible();
  await expect(
    d.getByRole("article", { name: "그린고시텔" }).getByRole("link", { name: "고방 시설 정보" }),
  ).toHaveAttribute("href", "https://gobang.kr/place/10107");
  await click(d, "노선 매물");
  await expect(button(d, "85번")).toHaveAttribute("aria-pressed", "true");
  await expect(field(d, "노선 주변 동네")).toHaveValue("화정동");
});

test("노선 매물 · 작은 화면에서 동네 이름을 한 줄로 읽고 44px 이상 버튼을 누른다", async ({
  page,
}) => {
  const d = await open(page);
  await click(d, "85번");
  await d.getByText("고시원 주소 37곳 · 공실 미확인").click();
  async function controls() {
    const targets = d.locator(".facility-grid:visible button");
    await expect(targets).toHaveCount(6);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 816 });
      await checkWidth(page);
      const boxes = await targets.evaluateAll((elements) =>
        elements.map((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return {
            top: element.getBoundingClientRect().top,
            height: element.getBoundingClientRect().height,
            textHeight: range.getBoundingClientRect().height,
          };
        }),
      );
      expect(new Set(boxes.map((b) => b.top)).size).toBeGreaterThan(1);
      expect(boxes.every((b) => b.height >= 44 && b.textHeight <= 26)).toBe(true);
    }
  }
  await controls();
  await click(d, "화정동 14곳 보기");
  await controls();
});

test("운영 점검 · 동네 검색 새로고침과 노선 복귀를 분리하고 홈 제목을 복원", async ({ page }) => {
  await stub(page);
  await page.route("**/api/route-offers", (r) => r.fulfill({ json: payload() }));
  await page.goto("/rooms?line=85&stopMeters=1000&area=행신동");
  const d = dialog(page);
  await click(d, "조건 적용");
  await fill(d, "노선 매물 월세 상한", "70");
  await d.getByRole("button", { name: /행신동 투룸.*등하교 경로 보기/ }).click();
  await field(d, "방을 찾을 동네").selectOption("삼송동");
  await click(d, "하교");
  await expect(page).toHaveTitle("삼송동 동네별로 찾기 · 집부대");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    tab: "nearby",
    area: "삼송동",
    view: "route",
    line: "033",
    bound: "from",
  });
  const response = await page.reload();
  expect(await response?.text()).toContain("<title>삼송동 동네별로 찾기 · 집부대</title>");
  await expect(button(d, "동네별로 찾기")).toHaveAttribute("aria-pressed", "true");
  await expect(field(d, "방을 찾을 동네")).toHaveValue("삼송동");
  await expect(button(d, "하교")).toHaveAttribute("aria-pressed", "true");
  await expect(d.locator(".bus-panel")).toContainText("033번");
  await expect(page).toHaveTitle("삼송동 동네별로 찾기 · 집부대");
  await click(d, "매물 찾기");
  await expect(page).toHaveURL(/view=links/);
  await page.reload();
  await expect(button(d, "매물 찾기")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveTitle("삼송동 동네별로 찾기 · 집부대");
  await click(d, "노선 매물");
  await expect(button(d, "85번")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveTitle("033번·85번 노선 매물 · 집부대");
  await expect(button(d, "600m로 좁히기")).toBeVisible();
  await click(d, "조건 적용");
  await expect(field(d, "노선 매물 월세 상한")).toHaveValue("70");
  await expect(field(d, "노선 주변 동네")).toHaveValue("행신동");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    line: "85",
    stopMeters: "1000",
    area: "행신동",
  });
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/");
  await expect(page).toHaveTitle("집부대 · 중부대 주거비 비교");
});
