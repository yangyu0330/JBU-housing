import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  button,
  click,
  dialog,
  expect,
  field,
  fill,
  select,
  test,
  checkWidth,
  fold,
} from "./helpers";

const today = (shift = 0) =>
  new Date(Date.now() + 9 * 3600000 + shift * 86400000).toISOString().slice(0, 10);
const sample = {
  id: "30301",
  posted: today(-3),
  location: "화정역",
  type: "원룸",
  loft: false,
  termMonths: 12,
  options: [{ depositKrw: 5000000, rentKrw: 450000 }],
  earlier: [],
};
const notice = {
  id: "2015122300021154",
  kind: "26",
  group: "13",
  service: "03",
  title: "[경기북부] 청년 모집공고",
  published: today(-2),
  deadline: today(4),
  status: "공고중",
  regions: ["고양시"],
  supply: [
    { place: "고양시 덕양구 향동동", units: 1, applicants: 3 },
    { place: "고양시 일산동구 식사동", units: 6, applicants: 18 },
  ],
};
async function open(page: Page, withBoard = true) {
  const current = new Date().toISOString();
  if (withBoard)
    await page.route("**/api/room-posts", (r) =>
      r.fulfill({ json: { checkedAt: current, partial: false, stale: false, posts: [sample] } }),
    );
  await page.route("**/api/housing-notices", (r) =>
    r.fulfill({ json: { checkedAt: current, partial: false, stale: false, items: [notice] } }),
  );
  await page.route("**/api/rent-market", (r) =>
    r.fulfill({
      json: {
        checkedAt: current,
        from: today(-89),
        to: today(),
        stale: false,
        deals: Array.from({ length: 8 }, (_, i) => ({
          area: i === 6 ? "삼송동" : i === 7 ? "행신동" : "화정동",
          house: "연립다세대",
          sqm: 20,
          months: 12,
          signedOn: today(-1 - i),
          depositKrw: 5000000,
          rentKrw: (i >= 6 ? 41 : 40 + i) * 10000,
        })),
      },
    }),
  );
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, "최근 자취방 보기");
  await click(dialog(page), "학교 모집 글");
  return dialog(page);
}

test("보관한 방 · 저장 공간이 부족해도 비교와 재저장은 가능하고 창 오류를 남기지 않는다", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.name));
  const d = await open(page);
  await click(d, "매물 가져오기");
  await fill(d, "매물 내용", "화정동 원룸 월세 500/45 관리비 5만원");
  await click(d, "조건 읽기");
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "jbu.imports.v1") {
        Storage.prototype.setItem = write;
        throw new DOMException("Synthetic quota", "QuotaExceededError");
      }
      return write.call(this, k, v);
    };
  });
  await click(d, "이 기기에 보관");
  await expect(d).toContainText("이 브라우저에서 보관할 수 없어요");
  await expect(button(d, "확인하고 비교하기")).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem("jbu.imports.v1"))).toBeNull();
  await click(d, "이 기기에 보관");
  await expect(d).toContainText("보관한 방 1개");
  expect(errors).toEqual([]);
});

test("보관한 방 · 두 탭의 월세 및 관리비를 합치고 충돌·삭제를 덮어쓰지 않는다", async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  const a = await open(page);
  await click(a, "매물 가져오기");
  await fill(
    a,
    "매물 내용",
    "화정동 월세 500/45 관리비 5만원\nhttps://new.land.naver.com/rooms?articleNo=1234567890&ms=37.55555,126.55555,16",
  );
  await click(a, "조건 읽기");
  await click(a, "이 기기에 보관");
  await expect(a).toContainText("보관한 방 1개");
  const raw = await page.evaluate(() => localStorage.getItem("jbu.imports.v1"));
  expect(raw).toContain("1234567890");
  expect(raw).not.toMatch(/37.55555|126.55555|ms=/);
  const other = await context.newPage();
  const b = await open(other);
  await click(b, "매물 가져오기");
  await click(b, "조건 확인·비교");
  await fill(b, "월 관리비", "7");
  await page.bringToFront();
  await click(a, "조건 확인·비교");
  await fill(a, "월세", "49");
  await click(a, "보관한 조건 변경");
  await expect(a).toContainText("보관한 방 1개");
  await other.bringToFront();
  await expect(field(b, "월세")).toHaveValue("49");
  await expect(field(b, "월 관리비")).toHaveValue("7");
  await expect(b).toContainText("다른 탭");
  await expect(b).toContainText("합계 56만 원");
  await expect(b).not.toContainText("내렸어요");
  await click(b, "보관한 조건 변경");
  await expect(b).toContainText("보관한 방 1개");
  await click(b, "조건 확인·비교");
  await fill(b, "월세", "52");
  await page.bringToFront();
  await click(a, "조건 확인·비교");
  await expect(field(a, "월 관리비")).toHaveValue("7");
  await fill(a, "월세", "50");
  await click(a, "보관한 조건 변경");
  await expect(a).toContainText("보관한 방 1개");
  await other.bringToFront();
  await expect(b).toContainText("같은 항목을 변경");
  await expect(button(b, "보관한 조건 변경")).toBeDisabled();
  await click(b, "내 수정 취소하고 최신 조건 열기");
  await expect(field(b, "월세")).toHaveValue("50");
  await page.bringToFront();
  await click(a, "보관 삭제");
  await click(dialog(page), "보관 삭제");
  await other.bringToFront();
  await expect(b).toContainText("다른 탭에서 이 방을 삭제");
  await expect(button(b, "보관한 조건 변경")).toBeDisabled();
  expect(await other.evaluate(() => localStorage.getItem("jbu.imports.v1"))).toBeNull();
  await other.close();
});

test("잘못된 한도에서 이전 모집 글과 계약 사례를 선택할 수 없다", async ({ page }) => {
  const d = await open(page);
  await click(d, "예산");
  await fill(d, "월세 상한", "45");
  await expect(d).toContainText("모집 글 1건");
  await fill(d, "월세 상한", "25만");
  await expect(d).toContainText("예산을 고치면");
  await expect(button(d, "이 조건으로 비교")).toHaveCount(0);
  await click(d, "예산 초기화");
  await expect(d).toContainText("모집 글 1건");
  await click(d, "동네별로 찾기");
  await click(d, "실거래");
  await fill(d, "월세 한도", "45");
  await expect(d).toContainText("신규 계약 6건");
  await fill(d, "월세 한도", "25만");
  await expect(d).toContainText("금액을 고치면");
  await expect(d.getByRole("button", { name: /가격으로 계산/ })).toHaveCount(0);
  await fill(d, "보증금 한도", "음수");
  await fill(d, "월세 한도", "42");
  await expect(d).toContainText("금액을 고치면");
  await fill(d, "보증금 한도", "500");
  await expect(d).toContainText("신규 계약 3건");
});
test("매물 가져오기 · 네이버 링크와 복사본은 이 기기에서 검토 후 비교, 85번 원클릭 왕복비", async ({
  page,
}) => {
  const outgoing: string[] = [];
  page.on("request", (r) => outgoing.push(r.url() + "/" + r.postData()));
  const d = await open(page);
  await click(d, "매물 가져오기");
  await fill(
    d,
    "원문 링크 (선택)",
    "https://new.land.naver.com/rooms?articleNo=1234567890&utm_campaign=remove",
  );
  await fill(
    d,
    "매물 내용",
    "화정동 원룸 월세 500/45 관리비 5만 원 전용 20㎡ 계약기간 1년 연락처 010-2222-3333",
  );
  await click(d, "조건 읽기");
  await expect(field(d, "월세")).toHaveValue("45");
  await expect(field(d, "계약기간")).toHaveValue("12");
  await expect(d).toContainText("월세와 관리비 합계 50만 원");
  await expect(button(d, "85번 · 화정역4번출구에서 등교")).toBeVisible();
  await expect(d).toContainText("중부대학교입구 하차 · 왕복 기본 5,300원");
  await expect(d).toContainText("화정동 과거 계약 6건");
  await expect(d).toContainText("월세 중간값 42.5만 원");
  await expect(d.getByRole("link", { name: "네이버 부동산 원문 보기" })).toHaveAttribute(
    "href",
    "https://new.land.naver.com/rooms?articleNo=1234567890",
  );
  await d.getByText("월 관리비를 공과금 포함 예상액으로 사용").click();
  await click(d, "확인하고 비교하기");
  await expect(field(d, "월 관리비·공과금")).toHaveValue("5");
  await click(d, "033·85번 정류장과 요금 보기");
  await expect(field(d, "출발 동네")).toHaveValue("화정동");
  await expect(d).toContainText("화정역4번출구");
  await click(d, "85번 왕복 기본요금 5,300원 적용");
  await expect(field(d, "자취방 왕복비")).toHaveValue("5300");
  await expect(field(d, "자취방 왕복 시간")).toHaveValue("");
  await click(d, "비교에 추가");
  await click(page, "화~목 · 주 3일");
  await expect(page.locator("main")).toContainText("화정동 원룸");
  expect(
    outgoing.filter((u) =>
      /naver.com|api\/listings\/import|010-2222|articleNo=|1234567890/.test(u),
    ),
  ).toEqual([]);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("외부 광고의 전용면적, 관리비와 최소 거주 기간을 확인하고 계약기간을 직접 정한다", async ({
  page,
}) => {
  const d = await open(page);
  await click(d, "매물 가져오기");
  await fill(
    d,
    "매물 내용",
    "화정동 원룸 월세500/45\n관리비 5만 5000원\n공급/전용면적 31㎡/20㎡\n계약기간 6개월 이상",
  );
  await click(d, "조건 읽기");
  await expect(field(d, "전용면적")).toHaveValue("20");
  await expect(field(d, "월 관리비")).toHaveValue("5.5");
  await expect(field(d, "계약기간")).toHaveValue("");
  await expect(d).toContainText("최소 6개월");
  await expect(d).toContainText("월세와 관리비 합계 50.5만 원");
  await click(d, "확인하고 비교하기");
  await expect(d).toContainText("최소 기간만 적혀 있어요");
  await fill(d, "계약기간", "4");
  await click(d, "확인하고 비교하기");
  await expect(d).toContainText("최소 6개월 이상으로");
  await fill(d, "계약기간", "12");
  await click(d, "확인하고 비교하기");
  await expect(field(d, "월세")).toHaveValue("45");
  await expect(d.getByRole("button", { name: "비교에 추가", exact: true })).toBeVisible();
});

test("매물 가져오기 · 실물 OCR 엔진은 자체 파일만 쓰고 캡처를 전송하지 않는다", async ({
  page,
}) => {
  test.setTimeout(90000);
  const probe = await page.context().newPage();
  await probe.setContent(
    '<div style="background:white;color:black;width:360px;padding:12px;font:24px/1.8 Malgun Gothic, sans-serif"><p>화정동 원룸</p><p>월세 500/45</p><p>관리비 5만원</p></div>',
  );
  const capture = await probe.locator("div").screenshot();
  await probe.close();
  const d = await open(page);
  const activity: string[] = [];
  page.on("request", (r) => activity.push(r.method() + " " + r.url()));
  await click(d, "매물 가져오기");
  await field(d, "매물 캡처 파일").setInputFiles({
    name: "synthetic.png",
    mimeType: "image/png",
    buffer: capture,
  });
  await expect(d).toContainText("캡처에서 읽었어요", { timeout: 55000 });
  const result = await field(d, "매물 내용").inputValue();
  expect(result.replace(/\s/g, "")).toContain("500/45");
  await click(d, "조건 읽기");
  await expect(field(d, "월세")).toHaveValue("45");
  expect(
    activity.filter(
      (u) => u.startsWith("POST") || !/^GET (?:http:\/\/127.0.0.1:|blob:|data:)/.test(u),
    ),
  ).toEqual([]);
  expect(activity.some((u) => u.includes("/ocr/kor.traineddata.gz"))).toBe(true);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("매물 가져오기 · 링크만 보관, 새로고침 후 복원, 민감 정보 제외와 삭제", async ({ page }) => {
  const d = await open(page);
  await click(d, "매물 가져오기");
  await fill(d, "원문 링크 (선택)", "https://naver.me/K3bZ2027");
  await click(d, "조건 읽기");
  await expect(field(d, "보증금")).toHaveValue("");
  await expect(field(d, "월세")).toHaveValue("");
  await click(d, "확인하고 비교하기");
  await expect(d).toContainText("비교할 보증금과 월세를 입력해 주세요");
  await click(d, "입력으로 돌아가기");
  await fill(d, "매물 내용", "삼송동 원룸 월세 500/40 관리비 4만원 010-2222-3333");
  await click(d, "조건 읽기");
  await click(d, "이 기기에 보관");
  await expect(d).toContainText("보관한 방 1개");
  const raw = await page.evaluate(() => JSON.stringify(localStorage));
  expect(raw).not.toMatch(/010-2222|월세 500|원룸 월세/);
  await page.reload();
  await click(page, "최근 자취방 보기");
  await click(d, "매물 가져오기");
  await click(d, "조건 확인·비교");
  await expect(field(d, "월세")).toHaveValue("40");
  await fill(d, "월세", "38");
  await expect(d).toContainText("2만 원 내렸어요");
  await click(d, "보관한 조건 변경");
  await click(d, "보관 삭제");
  await click(dialog(page), "보관 삭제");
  await expect(d).not.toContainText("보관한 방 1개");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("고시원 주소에서 가까운 양방향 정류장을 열고 직접 확인한 가격만 입력한다", async ({
  page,
}) => {
  const d = await open(page);
  await click(d, "033·85번 주변 고시원 주소 39곳 보기");
  await expect(d).toContainText("화정동 고시원 · 주소 14곳");
  await expect(d).toContainText("영업·공실·가격은 직접 확인하세요");
  await click(d, "삼송동 2곳");
  const region = d.getByRole("region", { name: "정류장 주변 고시원" });
  await expect(region.getByRole("article")).toHaveCount(2);
  await region.getByRole("button", { name: "033번 경로" }).first().click();
  await expect(d.locator(".bus-path")).toContainText("삼송역4번출구");
  await click(d, "하교");
  await expect(d.locator(".bus-path")).toContainText("삼송역5번출구");
  await click(d, "고시원");
  await region.getByRole("button", { name: "확인한 가격 입력" }).first().click();
  await expect(d).toContainText("경기도 고시원 현황");
  await expect(field(d, "월세")).toHaveValue("");
  await click(d, "033·85번 정류장과 요금 보기");
  await expect(d.locator(".bus-path")).toContainText("삼송역4번출구");
});

test("승차장 선택이 원문 지도와 개인 비교로 이어지고 학교 글 이동 시에는 해당 동네로 돌아간다", async ({
  page,
}) => {
  const d = await open(page);
  await click(d, "동네별로 찾기");
  await select(d, "방을 찾을 동네", "삼송동");
  await click(d, "학교 모집 글");
  await click(d, "화정동 · 85번 통학 보기");
  await expect(field(d, "방을 찾을 동네")).toHaveValue("화정동");
  await select(d, "방을 찾을 동네", "삼송동");
  await fold(d, "다른 정류장 선택");
  await select(d, "등교 승차장", "58");
  await click(d, "매물 찾기");
  await expect(d.getByRole("link", { name: /네이버 부동산 · 삼송역4번출구 주변/ })).toHaveAttribute(
    "href",
    /^https:\/\/new\.land\.naver\.com\/rooms\?ms=/,
  );
  await click(d, "이 동네에서 본 방 가져오기");
  await fill(d, "매물 내용", "월세 500/45");
  await click(d, "조건 읽기");
  await expect(field(d, "동네")).toHaveValue("삼송동");
  await click(d, "확인하고 비교하기");
  await click(d, "033·85번 정류장과 요금 보기");
  await expect(d.locator(".bus-path")).toContainText("삼송역4번출구");
  await expect(field(d, "자취방 왕복비")).toHaveValue("");
  await click(d, "033번 왕복 기본요금 3,300원 적용");
  await expect(field(d, "자취방 왕복비")).toHaveValue("3300");
});

test("동네별 찾기 · 화정, 삼송 승하차와 월세 계약 표본, LH 공급·예비 구분", async ({ page }) => {
  const d = await open(page);
  await click(d, "화정동 · 85번 통학 보기");
  await expect(d).toContainText("화정역4번출구");
  await expect(d).toContainText("57078");
  await expect(d).toContainText("33개 정류장");
  await click(d, "하교");
  await expect(d).toContainText("57079");
  await expect(d).toContainText("화정역3호선");
  await select(d, "방을 찾을 동네", "삼송동");
  await expect(d).toContainText("삼송역6번출구");
  await expect(d).toContainText("57429");
  await fold(d, "다른 정류장 선택");
  await select(d, "등교 승차장", "58");
  await expect(d.locator(".bus-path")).toContainText("19254");
  await click(d, "하교");
  await expect(d.locator(".bus-path")).toContainText("57439");
  await select(d, "방을 찾을 동네", "화정동");
  await click(d, "실거래");
  await expect(d).toContainText("신규 계약 6건");
  await fill(d, "월세 한도", "42");
  await expect(d).toContainText("신규 계약 3건");
  await d
    .getByRole("button", { name: /가격으로 계산/ })
    .first()
    .click();
  await expect(d).toContainText("국토부 과거 계약 참고");
  await expect(field(d, "월세")).toHaveValue("40");
  await page.keyboard.press("Escape");
  await click(d, "공공임대");
  await expect(d).toContainText("공급 1호 · 예비 3명");
  await expect(d).toContainText("공급 6호 · 예비 18명");
  await click(d, "임대 조건 직접 비교");
  await expect(d).toContainText("LH 공고 원문");
  await expect(field(d, "월세")).toHaveValue("");
});

test("맞춤 알림 · 저장 이후 변경만 전달하고 부분 수집에서 마감 오판 방지, 기록 삭제", async ({
  page,
}) => {
  let seq = 0;
  const now = Date.now() - 3600000;
  await page.route("**/api/room-posts", (r) =>
    r.fulfill({
      json: {
        checkedAt: new Date(now + seq * 60000).toISOString(),
        stale: false,
        partial: seq === 1,
        posts:
          seq === 0
            ? [sample]
            : seq === 1
              ? []
              : [
                  { ...sample, options: [{ ...sample.options[0], rentKrw: 400000 }] },
                  { ...sample, id: "30302" },
                  { ...sample, id: "30303", location: "고양동" },
                ],
      },
    }),
  );
  const d = await open(page, false);
  await click(d, "화정역 원룸 찜");
  await click(d, "맞춤 알림");
  await select(d, "찾는 동네", "화정동");
  await select(d, "통학 노선", "85");
  await fill(d, "최대 월세", "45");
  await fill(d, "희망 계약기간", "12");
  await click(d, "맞춤 알림 켜기");
  await expect(d).toContainText("새 소식 0건");
  seq = 1;
  await page.reload();
  await click(page, "최근 자취방 보기");
  await click(d, "학교 모집 글");
  await expect(d).toContainText("일부 글만 확인");
  await expect(button(d, "맞춤 알림")).toBeVisible();
  seq = 2;
  await page.reload();
  await click(page, "맞춤 알림 2건 보기");
  await expect(d).toContainText("새 모집 글");
  await expect(d).toContainText("월세 인하 45만 원 → 40만 원");
  await expect(d.locator(".watch-item")).toHaveCount(2);
  await click(d, "모두 읽음");
  await expect(d).toContainText("새 소식 0건");
  await click(d, "알림 끄고 기록 삭제");
  await click(dialog(page), "알림 끄기");
  await expect(button(d, "맞춤 알림 켜기")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([
    "jbu.room-posts.favorites.v1",
  ]);
});
test("여러 방은 조건을 각각 확인한 뒤 명시적으로 보관한 경우만 남긴다", async ({ page }) => {
  const d = await open(page);
  await click(d, "매물 가져오기");
  await fill(
    d,
    "매물 내용",
    "화정동 500/45 관리비 5만원\n---\n삼송동 원룸 1000/55\nhttps://naver.me/DemoCase",
  );
  await click(d, "조건 읽기");
  await expect(d).toContainText("1 / 2");
  await expect(field(d, "월 관리비")).toHaveValue("5");
  await click(d, "이 기기에 보관 후 다음 방");
  await expect(d).toContainText("2 / 2");
  await expect(field(d, "월 관리비")).toHaveValue("");
  await expect(field(d, "월세")).toHaveValue("55");
  await expect(field(d, "동네")).toHaveValue("삼송동");
  await page.reload();
  await click(page, "최근 자취방 보기");
  await click(d, "매물 가져오기");
  await expect(d).toContainText("보관한 방 1개");
  await click(d, "조건 확인·비교");
  await expect(field(d, "동네")).toHaveValue("화정동");
});

test("개인 메모 파일을 기기에서만 읽고 다른 시도의 화정동에는 85번을 연결하지 않는다", async ({
  page,
}) => {
  const d = await open(page);
  await click(d, "화정동 · 85번 통학 보기");
  await click(d, "매물 찾기");
  await click(d, "이 동네에서 본 방 가져오기");
  await fold(d, "여러 방 한 번에");
  const file = d.getByLabel("매물 메모 파일");
  const contents = (buffer: Buffer) => ({ name: "rooms.txt", mimeType: "text/plain", buffer });
  const traffic: string[] = [];
  page.on("request", (r) => traffic.push(r.url() + "/" + r.postData()));
  await file.setInputFiles(contents(Buffer.from([0xff, 0xfe, 0x00])));
  await expect(d).toContainText("텍스트를 읽지 못했어요");
  await file.setInputFiles(contents(Buffer.from("메모".repeat(6250))));
  await expect(d).toContainText("1~12,000자");
  await file.setInputFiles(
    contents(
      Buffer.from(
        "광주광역시 서구 화정동 월세 200/40\r\n---\r\n삼송동 월세 500/45 전용 6평 (20.10m²) 전입신고 불가 최소 거주 6개월\nhttps://naver.me/TestMemoExample",
      ),
    ),
  );
  await expect(d).toContainText("1 / 2");
  await expect(field(d, "동네")).toHaveValue("");
  await expect(d).toContainText("주소를 확인하기 전까지");
  await expect(d).not.toContainText("에서 등교");
  await expect(d).not.toContainText("화정동 과거 계약");
  await click(d, "이 방 건너뛰기");
  await expect(d).toContainText("2 / 2");
  await expect(field(d, "전용면적")).toHaveValue("20.1");
  await click(d, "033번 · 삼송역6번출구에서 등교");
  await expect(d.locator(".bus-path")).toContainText("57429");
  await click(d, "하교");
  await expect(d.locator(".bus-path")).toContainText("삼송역8번출구");
  await click(d, "통학 경로 접기");
  await expect(d).toContainText("전입신고가 어렵다는 문구");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await click(d, "이 기기에 보관");
  await click(d, "조건 확인·비교");
  await expect(d).toContainText("최소 6개월");
  await expect(d).toContainText("전입신고가 어렵다는 문구");
  expect(
    traffic.filter((v) => /naver\.me|TestMemoExample|listings\/import|광주광역시/.test(v)),
  ).toEqual([]);
});
test("매물 위치별 양방향 걷기와 노선 선택 · 좌표는 직접 외부 링크를 누르기 전까지 기기에만 둔다", async ({
  page,
}) => {
  const d = await open(page);
  const outgoing: string[] = [];
  page.on("request", (r) => outgoing.push(r.url() + "/" + r.postData()));
  await click(d, "매물 가져오기");
  await fill(d, "매물 내용", "화정동 월세 400/45\n좌표 34.320, 126.825");
  await click(d, "조건 읽기");
  await expect(d).toContainText("위도, 경도 한 쌍");
  await fill(
    d,
    "매물 내용",
    "화정동 월세 400/45\n좌표 37.632075, 126.833210\n---\n고양동 원룸 월세 500/45\n좌표 37.717012, 126.901954",
  );
  await click(d, "조건 읽기");
  await expect(button(d, "85번 · 옥빛마을13단지에서 등교")).toBeVisible();
  await expect(d.getByRole("link", { name: /등교 · 옥빛마을13단지/ })).toHaveAttribute(
    "href",
    /\/walk\/[^/]+,37\.632075,126\.83321\//,
  );
  await expect(d.getByRole("link", { name: /하교 · 이마트/ })).toHaveAttribute(
    "href",
    /\/walk\/[^/]+\/[^/]+,37\.632075,126\.83321$/,
  );
  await click(d, "이 방 건너뛰기");
  await click(d, "85번 · 고양동삼거리에서 등교");
  await expect(d.locator(".bus-path")).toContainText("57079");
  await click(d, "033번");
  await expect(d).toContainText("600m를 넘어요");
  await expect(d.locator(".bus-path")).toContainText("고양동사거리");
  await click(d, "85번");
  await expect(d).not.toContainText("600m를 넘어요");
  await click(d, "이 기기에 보관");
  await click(d, "조건 확인·비교");
  await expect(button(d, "85번 · 고양동삼거리에서 등교")).toBeVisible();
  await expect(d).not.toContainText("입력한 위치에서 정류장까지");
  const raw = await page.evaluate(() => JSON.stringify(localStorage));
  expect([raw, ...outgoing].join(" ")).not.toMatch(
    /37\.632075|37\.717012|126\.901954|126\.83321|map\.kakao|listings\/import/,
  );
});
test("학교 예산을 유지해 통학권과 동네를 바꿔도 같은 조건의 실거래만 본다", async ({ page }) => {
  const d = await open(page);
  await click(d, "예산");
  await fill(d, "보증금 상한", "500");
  await fill(d, "월세 상한", "42");
  await click(d, "이 예산으로 033·85번 주변 실거래 비교");
  await expect(field(d, "보증금 한도")).toHaveValue("500");
  await expect(field(d, "월세 한도")).toHaveValue("42");
  await expect(d).toContainText("신규 계약 3건");
  await fold(d, "같은 조건으로 통학권 비교");
  await click(d, "033번");
  await expect(button(d, "행신동 보기")).toHaveCount(0);
  await click(d, "삼송동 보기");
  await expect(d).toContainText("신규 계약 1건");
  await click(d, "통학");
  await expect(d).toContainText("삼송역6번출구");
  await click(d, "실거래");
  await expect(field(d, "월세 한도")).toHaveValue("42");
});

test("새 탭 모두 320px와 큰 화면에서 접근성과 폭 확인", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 320, height: 760 });
  const d = await open(page);
  async function audit() {
    await checkWidth(page);
    const issues = (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze()
    ).violations;
    expect(issues.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  }
  for (const name of [
    "맞춤 알림",
    "공공임대",
    "동네별로 찾기",
    "고시원",
    "실거래",
    "매물 가져오기",
  ]) {
    await click(d, name);
    if (name === "실거래") await fold(d, "같은 조건으로 통학권 비교");
    await audit();
  }
  await fill(d, "매물 내용", "화정동 원룸 월세 500/45 관리비 5만원");
  await click(d, "조건 읽기");
  await audit();
  await page.setViewportSize({ width: 1366, height: 850 });
  await audit();
});

test("운영 점검 · 공공임대 초안은 바깥 클릭과 Esc에서 확인 후에만 폐기", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 840 });
  const d = await open(page);
  await click(d, "공공임대");
  await click(d, "임대 조건 직접 비교");
  await expect(field(d, "월세")).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(button(d, "임대 조건 직접 비교")).toBeVisible();
  await click(d, "임대 조건 직접 비교");
  const values = [
    ["보증금", "600"],
    ["월세", "25"],
    ["월 관리비·공과금", "10"],
    ["자취방 왕복비", "3300"],
    ["자취방 왕복 시간", "45"],
  ];
  for (const [name, value] of values) await fill(d, name, value);
  await page.mouse.click(5, 5);
  await expect(d).toContainText("입력한 조건을 버릴까요?");
  await click(d, "취소");
  for (const [name, value] of values) await expect(field(d, name)).toHaveValue(value);
  await page.keyboard.press("Escape");
  await expect(d).toContainText("입력한 조건을 버릴까요?");
  await page.keyboard.press("Escape");
  await expect(field(d, "월세")).toHaveValue("25");
  await click(d, "닫기");
  await click(d, "변경 버리기");
  await expect(button(d, "임대 조건 직접 비교")).toBeVisible();
});

test("운영 점검 · 가져온 광고와 비교에 반영한 계약의 기간과 월 부담을 분리", async ({ page }) => {
  const d = await open(page);
  await click(d, "매물 가져오기");
  await fill(
    d,
    "매물 내용",
    "삼송동 오피스텔 보증금 1000만원 월세 45만원 계약기간 24개월, 관리비 5만원",
  );
  await click(d, "조건 읽기");
  await expect(field(d, "계약기간")).toHaveValue("24");
  await click(d, "확인하고 비교하기");
  await click(d, "12개월");
  await select(d, "월 관리비·공과금", "value");
  await fill(d, "월 관리비·공과금 직접 입력", "80000");
  await fill(d, "자취방 왕복비", "0");
  await click(d, "비교에 추가");
  await click(page, "월~목 · 주 4일");
  await click(page, "바로 비교");
  const row = page.locator(".cost-row").filter({ hasText: "삼송동 오피스텔" });
  await row.locator("summary").first().click();
  await expect(row.locator(".post-source")).toContainText("가져온 원문 기준");
  await expect(row.locator(".post-source")).toContainText("24개월 · 관리비 5만 원");
  await expect(row).toContainText("비교에 반영한 조건 · 12개월");
  await expect(row).toContainText("이번 학년도 부담 합계 · 월세 540만 원 · 관리비·공과금 96만 원");
  await expect(row.locator(".total")).toHaveText("636만 원");
  await checkWidth(page);
});
