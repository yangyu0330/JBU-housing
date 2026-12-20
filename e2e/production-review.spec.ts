import type { Page } from "@playwright/test";
import {
  test,
  expect,
  button,
  click,
  dialog,
  select,
  fill,
  field,
  personal,
  plan,
  fold,
  checkWidth,
  start,
  headline,
} from "./helpers";

test("운영 점검 · 로그인 상태에서 제공 중지 응답을 받은 경우에만 중지 안내", async ({ page }) => {
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({ json: { enabled: true, expires: Date.now() + 3600000 } }),
  );
  await page.route("**/api/capabilities", (r) =>
    r.fulfill({ json: { places: false, transit: false } }),
  );
  await start(page);
  await click(page, "경로·셔틀 비교");
  await expect(dialog(page)).toContainText("지금은 외부 조회가 꺼져 있어요");
  await expect(dialog(page)).not.toContainText("로그인 전에는");
});

async function mondays(page: Page) {
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, "AI로 자취방 고르기");
  const d = dialog(page);
  await click(d, "내 한 주");
  const times = [
    ["09:00", "12:00"],
    ["13:00", "14:00"],
  ];
  for (const [i, [begin, end]] of times.entries()) {
    await click(d, "일정 직접 추가");
    const prefix = "일정 " + (i + 1) + " ";
    await select(d, prefix + "종류", "class");
    await select(d, prefix + "요일", "1");
    await fill(d, prefix + "시작", begin);
    await fill(d, prefix + "종료", end);
  }
  await d.getByRole("checkbox", { name: /두 학기에 같은/ }).check();
  await d.getByRole("checkbox", { name: /요일과 시각/ }).check();
  await click(d, "두 학기 일정 반영");
  await expect(page.locator(".builder")).toBeVisible();
  if (await d.isVisible()) await click(d, "닫기");
}
async function add(page: Page, price: string, expected: string, custom?: string) {
  await click(page, "자취방 직접 입력");
  const d = dialog(page);
  await expect(field(d, "방 이름")).toHaveValue(expected);
  if (custom) await fill(d, "방 이름", custom);
  await fill(d, "보증금", "300");
  await fill(d, "월세", price);
  await select(d, "월 관리비·공과금", "zero");
  await fill(d, "자취방 왕복비", "3300");
  await fill(d, "자취방 왕복 시간", "72");
  await click(d, "비교에 추가");
  await expect(d).toHaveCount(0);
}

test("운영 점검 · 시간표와 경로의 실제 종료 시각, 로그인 전 안내, 양 학기 하교 비용", async ({
  page,
}) => {
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({ json: { enabled: true, expires: 0 } }),
  );
  await mondays(page);
  await click(page, "본가 통학");
  await click(page, "본가 경로·셔틀 비교");
  const d = dialog(page),
    preview = d.locator(".journey-preview");
  await expect(d).toContainText("로그인 전에는 편도 요금");
  await expect(d).not.toContainText("외부 조회가 꺼져");
  await click(d, "예시 불러오기");
  await click(d, "19시 야간 실습");
  await expect(preview).toContainText("수업 종료 14:00 · 시간표 기준");
  await expect(preview).toContainText("17:05 →");
  await select(d, "하교 시각 기준", "route");
  await expect(preview).toContainText("수업 종료 19:00 · 공통 경로 기준");
  await expect(preview).not.toContainText("17:05 →");
  await expect(preview).toContainText("1,600원 추가");
  await select(d, "등교일 미리보기", "2027-09-06");
  await expect(d.locator(".planner-actions")).toContainText("9월 6일 수업 종료 19:00");
  await checkWidth(page);
  await click(d, "이 경로 적용");
  await click(page, "비교 결과 보기");
  await expect(plan(page, "home").locator(".total")).toHaveText("4.32만 원");
  await click(page, "경로·셔틀 비교");
  await expect(field(d, "하교 시각 기준")).toHaveValue("route");
  await select(d, "하교 시각 기준", "schedule");
  await click(d, "이 경로 적용");
  await expect(plan(page, "home").locator(".total")).toHaveText("0원");
});

test("운영 점검 · 삭제 후 빈 방 번호를 재사용하고 같은 이름의 원본은 유지", async ({ page }) => {
  await personal(page, "자취");
  await click(page, "다음");
  await add(page, "30", "자취방 1");
  await add(page, "35", "자취방 2");
  await button(page, "삭제").first().click();
  await click(dialog(page), "삭제");
  await add(page, "40", "자취방 1", "자취방 2");
  await click(page, "비교 결과 보기");
  await expect(headline(page)).toContainText("자취방 2 · 1번이 자취방 2 · 2번보다 연 60만 원 저렴");
  await click(page, "선택을 바꾸는 질문");
  const d = dialog(page);
  for (const title of ["비교 기준 방", "확인할 방"]) {
    const options = field(d, title).locator("option");
    await expect(options).toHaveText([
      "자취방 2 · 1번 · 월세 35만 원",
      "자취방 2 · 2번 · 월세 40만 원",
    ]);
  }
  await click(d, "닫기");
  const row = page.locator(".cost-row").filter({ hasText: "자취방 2 · 2번" });
  await row.locator("summary").first().click();
  await click(row, "계약 수정");
  await expect(field(d, "방 이름")).toHaveValue("자취방 2");
  await expect(field(d, "월세")).toHaveValue("40");
});

for (const [width, selected] of [
  [390, 1],
  [320, 2],
]) {
  test(
    "운영 점검 · 두 학기 대기 중 " + selected + "학기만 선발 시 다른 학기 대안으로 이동",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 680 });
      await personal(page, "수경재");
      await click(page, "다음");
      await select(page, selected + "학기 미선발 시 대안", "home");
      await fill(page, "본가 왕복비", "22000");
      await click(page, "비교 결과 보기");
      await page
        .locator(".scenario-list button")
        .filter({ hasText: selected + "학기만 선발" })
        .click();
      await click(page, "대안 수정");
      const choice = field(page, 3 - selected + "학기 미선발 시 대안");
      await expect(choice).toBeFocused();
      await expect(choice).toBeInViewport();
      await checkWidth(page);
    },
  );
}

test("운영 점검 · 복잡한 계약의 우선 질문에서 입력할 수 없는 금액을 요구하지 않고 해당 방 수정", async ({
  page,
}) => {
  await personal(page, "자취");
  await click(page, "다음");
  await add(page, "30", "자취방 1");
  await click(page, "조건 복사");
  const d = dialog(page);
  await fill(d, "월세", "45");
  await d.getByText("공동 자취 비용 나누기").click();
  await d.getByText("보증금 대출이자 반영하기").click();
  await fill(d, "내 대출 원금", "60");
  await fill(d, "연 대출금리", "4");
  await click(d, "비교에 추가");
  await click(page, "비교 결과 보기");
  await click(page, "선택을 바꾸는 질문");
  await field(d, "확인할 방").selectOption({ label: "자취방 1 복사본 · 월세 45만 원" });
  await expect(d).not.toContainText("비교 가정을 입력");
  await expect(field(d, "가정할 인터넷 월 추가액")).toHaveCount(0);
  await click(d, "자취방 1 복사본 계약 수정");
  await expect(field(d, "방 이름")).toHaveValue("자취방 1 복사본");
  await expect(field(d, "내 대출 원금")).toHaveValue("60");
  await page.keyboard.press("Escape");
  await expect(d).toContainText("어떤 답이 선택을 바꿀까요?");
});

test("운영 점검 · 공강 왕복의 기존 합계 유지, 재계산, 이동 불가와 삭제", async ({ page }) => {
  await mondays(page);
  await click(page, "자취");
  await click(page, "다음");
  await add(page, "30", "자취방 1");
  await click(page, "비교 결과 보기");
  await click(page, "일주일 살아보기");
  const d = dialog(page);
  await click(d, "2학기");
  await fill(d, "학교 → 집", "10");
  await fill(d, "집 → 학교", "10");
  await fill(d, "희망 휴식", "30");
  const day = d.getByRole("group", { name: "9월 6일 일정" });
  await fold(day, "이날 공강 왕복 한 번 추가");
  await fill(day, "공강 왕복 추가 비용", "3300");
  await click(day, "9월 6일 왕복 추가");
  await expect(day).toContainText("공강 왕복 포함 · 6,600원 · 1시간 32분");
  await click(d, "닫기");
  const row = page.locator(".cost-row").filter({ hasText: "자취방 1" });
  await row.locator("summary").first().click();
  await fill(row, "자취방 1 왕복비", "5300");
  await expect(row).toContainText("공강 왕복을 추가한 9월 6일");
  await expect(row.locator(".total")).toHaveText("374.44만 원");
  await click(page, "일주일 살아보기");
  await click(d, "2학기");
  await expect(day).toContainText("기본 요금이나 공강 조건이 달라졌어요");
  await click(day, "기존 하루 총액 유지");
  await expect(day).toContainText("(고정)");
  await fold(day, "공강 왕복 수정");
  await expect(day).toContainText("이날만 8,600원");
  await click(day, "9월 6일 왕복 다시 계산");
  await expect(day).toContainText("공강 왕복 포함 · 8,600원");
  await expect(row.locator(".total")).toHaveText("374.64만 원");
  await fill(d, "집 → 학교", "55");
  await expect(day).toContainText("45분 부족");
  await expect(day).toContainText("집에서 쉴 시간이 부족");
  await fold(day, "공강 왕복 수정");
  await expect(button(day, "9월 6일 왕복 다시 계산")).toBeDisabled();
  await click(day, "공강 왕복 삭제");
  await expect(row).not.toContainText("공강 왕복을 추가한 9월 6일");
  await expect(day).not.toContainText("공강 왕복 포함");
  await expect(row.locator(".total")).toHaveText("374.31만 원");
  await checkWidth(page);
});
