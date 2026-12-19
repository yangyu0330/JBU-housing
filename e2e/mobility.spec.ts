import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  button,
  click,
  dialog,
  expect,
  field,
  fill,
  fold,
  front,
  gy,
  plan,
  select,
  start,
  test,
  checkWidth,
} from "./helpers";

async function open(page: Page) {
  await click(page, "경로·셔틀 비교");
  const d = dialog(page);
  await expect(button(d, "예시 불러오기")).toBeVisible();
  return d;
}
async function sample(page: Page) {
  await start(page);
  const d = await open(page);
  await click(d, "예시 불러오기");
  return d;
}

test("P03·P05 · 야간 실습에서 하교편만 바꾸고 기존 왕복값을 복원", async ({ page }) => {
  const d = await sample(page);
  const preview = d.locator(".journey-preview");
  await expect(preview).toContainText("17:20 → 17:50 · 예상");
  await expect(preview).toContainText("이동 7분 + 대기 13분 + 승차 30분 + 하차 후 5분");
  await expect(preview).toContainText("0원 · 55분");
  await expect(preview).toContainText("0원 · 1시간 37분");
  await click(d, "19시 야간 실습");
  await expect(preview).toContainText("08:30 → 08:50 · 예상");
  await expect(preview).toContainText("놓친 편 대비 1,600원 추가");
  await expect(preview).toContainText("1,600원 · 1시간 17분");
  await click(d, "이 경로 적용");
  await expect(plan(page, "home").locator(".total")).toHaveText("17.92만 원");
  await expect(plan(page, "home").locator(".time")).toContainText("143시간 44분");
  await fold(page, "통학 이동 내역");
  const details = page.locator(".mobility-detail");
  await expect(details).toContainText("셔틀 112회 · 예상 112회 · 공지 기준 0회");
  await expect(details).toContainText("대체 경로 112회 · 운임 합계 179,200원");
  await expect(details).toContainText("놓친 편 대비 179,200원 추가");
  await open(page);
  await click(d, "기존 왕복값 사용 · 22,000원 · 3시간");
  await expect(plan(page, "home").locator(".total")).toHaveText("246.4만 원");
  await expect(plan(page, "home").locator(".time")).toContainText("336시간");
  await expect(page.locator(".mobility-detail")).toHaveCount(0);
});

test("P02·P04 · 이전 운행표, 경유 조건, 미확인 도착과 예상 구분", async ({ page }) => {
  const d = await sample(page);
  const inbound = d.locator(".leg-editor").first();
  const outbound = d.locator(".leg-editor").last();
  const preview = d.locator(".journey-preview");
  await expect(field(d, "등교 셔틀 정류장").locator("option")).toHaveCount(3);
  await expect(field(d, "하교 셔틀 정류장").locator("option")).toHaveCount(4);
  await select(d, "등교 셔틀 정류장", "원흥");
  await fold(inbound, "2026년 2학기 운행표");
  await expect(inbound).toContainText("08:25 → 08:55");
  await expect(preview).toContainText("해당 편 없음 · 대체 경로");
  await expect(field(d, "등교 연결 시간")).toHaveValue("");
  await fill(d, "등교 연결 시간", "7");
  await fill(d, "등교 연결 요금", "0");
  await click(inbound, "등교 예상편 추가");
  await fill(d, "등교 예상 1편 출발", "08:25");
  await click(d, "이 경로 적용");
  await expect(d.getByRole("alert")).toContainText("원흥역을 경유");
  await inbound.getByText("원흥역 경유편으로 가정", { exact: true }).click();
  await expect(preview).toContainText("도착 미확인");
  await fill(d, "등교 예상 1편 승차시간", "20");
  await expect(preview).toContainText("원흥역 · 08:25 → 08:45 · 예상");
  await expect(preview).toContainText("미정 · 37분");
  await fill(d, "등교 예상 1편 요금", "0");
  await expect(preview).toContainText("0원 · 37분");
  await select(d, "하교 셔틀 정류장", "대곡");
  await fold(outbound, "2026년 2학기 운행표");
  await expect(outbound).toContainText("도착 미확인");
  await expect(preview).toContainText("해당 편 없음 · 대체 경로");
  await click(d, "취소");
  await expect(plan(page, "home").locator(".total")).toHaveText("246.4만 원");
});

test("P1 · 요일별 수업과 필터의 방향, 등교일 재계산, 시간 환산", async ({ page }) => {
  const d = await sample(page);
  await fold(d, "요일별 수업 시각 변경");
  await click(d, "화요일 시각 예외");
  await fill(d, "화요일 마지막 수업 종료", "19:00");
  await expect(d.locator(".journey-preview")).toContainText("1,600원 추가");
  await select(d, "등교일 미리보기", "2027-03-03");
  await expect(d.locator(".journey-preview")).toContainText("0원 · 55분");
  await click(d, "이 경로 적용");
  await expect(plan(page, "home").locator(".total")).toHaveText("4.64만 원");
  await expect(page.locator(".graph-card")).toHaveCount(0);
  await fold(page, "편도시간·셔틀로 후보 찾기");
  await fill(page, "최대 편도시간", "55");
  const filter = page.locator(".route-filter");
  await expect(filter).toContainText("충족 1개 · 미확인 3개 · 제외 0개");
  await click(filter, "셔틀 화요일");
  await expect(filter).toContainText("충족 0개 · 미확인 3개 · 제외 1개");
  await select(filter, "셔틀 이용 방향", "toSchool");
  await expect(filter.locator(".route-match")).toContainText("통학");
  await fill(filter, "최대 편도시간", "54");
  await expect(filter.locator(".route-match")).toHaveCount(0);
  await click(filter, "경로 조건 초기화");
  await click(page, "화요일");
  await expect(plan(page, "home").locator(".total")).toHaveText("0원");
  await expect(plan(page, "home").locator(".time")).toContainText("134시간 11분");
  await plan(page, "dorm").locator("summary").first().click();
  await fill(page, "수경재 왕복 시간", "10");
  await fold(page, "시간 가치 반영하기");
  await fill(page, "내 시간 1시간의 가치", "30000");
  const scores = page.locator(".time-score");
  await expect(scores).toHaveCount(2);
  await expect(scores.first()).toContainText("1위 · 수경재");
  await expect(scores.last()).toContainText("4,025,500원");
  await expect(page.locator(".cost-row").first()).toHaveAttribute("data-plan", "home");
  await fill(page, "내 시간 1시간의 가치", "0");
  await expect(scores.first()).toContainText("1위 · 통학");
});

test("P1 · 자취방 편도 직접 입력, 경로 필터와 과거 계약 분리", async ({ page }) => {
  await start(page);
  const d = await open(page);
  await select(d, "경로를 적용할 곳", "gy");
  await fill(d, "등교 요금", "1600");
  await fill(d, "등교 시간", "30");
  await click(d, "이 경로 적용");
  await expect(d.getByRole("alert")).toContainText("한 방향만으로는");
  await fill(d, "하교 요금", "2400");
  await fill(d, "하교 시간", "44");
  await select(d, "경로를 적용할 곳", "front");
  await expect(page.getByRole("dialog", { name: "출발지를 바꿀까요?" })).toBeVisible();
  await click(page.getByRole("dialog", { name: "출발지를 바꿀까요?" }), "취소");
  await expect(field(d, "하교 요금")).toHaveValue("2400");
  await click(d, "이 경로 적용");
  await expect(plan(page, gy).locator(".total")).toHaveText("662.8만 원");
  await expect(plan(page, gy).locator(".time")).toContainText("138시간 8분");
  await expect(plan(page, front).locator(".total")).toHaveText("678만 원");
  await click(page, "자취 지역 찾기");
  const count = page.getByRole("heading", { name: /조건에 맞는 과거 계약/ });
  await expect(count).toContainText("132건");
  await fold(page, "저장한 자취 후보의 편도시간·셔틀");
  await fill(page, "최대 편도시간", "44");
  await expect(page.locator(".route-match")).toContainText("고양동");
  await expect(page.locator(".route-filter")).toContainText("미확인 · 학교 앞");
  await expect(count).toContainText("132건");
  await click(page, "이전");
  await fold(page, "편도시간·셔틀로 후보 찾기");
  await expect(field(page, "최대 편도시간")).toHaveValue("44");
  await click(page, "처음부터");
  await click(dialog(page), "지우기");
  await click(page, "주 4일 학생 예시 보기");
  await fold(page, "편도시간·셔틀로 후보 찾기");
  await expect(field(page, "최대 편도시간")).toHaveValue("");
  await expect(plan(page, gy).locator(".total")).toHaveText("651.6만 원");
});

for (const width of [320, 360, 768, 1280]) {
  test("P1 · " + width + "px 편도·셔틀 입력과 초점 복귀", async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await start(page);
    const trigger = button(page, "경로·셔틀 비교");
    await trigger.press("Enter");
    const d = dialog(page);
    await expect(d.getByRole("heading", { level: 2 })).toBeFocused();
    await checkWidth(page);
    await click(d, "예시 불러오기");
    await fold(d, "요일별 수업 시각 변경");
    const wednesday = button(d, "수요일 시각 예외");
    await wednesday.press("Space");
    await expect(wednesday).toHaveAttribute("aria-pressed", "true");
    const checkTargets = async () => {
      const sizes = await page
        .locator(".weekday-picks .btn:visible, .week .btn:visible, .plan-tool:visible")
        .evaluateAll((xs) =>
          xs
            .filter(
              (x) => x.getBoundingClientRect().width < 44 || x.getBoundingClientRect().height < 44,
            )
            .map((x) => x.getAttribute("aria-label") ?? x.textContent),
        );
      expect(sizes).toEqual([]);
    };
    await checkTargets();
    await fold(d, "2026년 2학기 운행표");
    await checkWidth(page);
    await click(d, "미리보기");
    await expect(field(d, "등교일 미리보기")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await fold(page, "편도시간·셔틀로 후보 찾기");
    await checkTargets();
    await checkWidth(page);
  });
}

test("P1 · 경로와 결과 화면 WCAG 자동 검사", async ({ page }) => {
  test.setTimeout(90000);
  async function check() {
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  }
  const d = await sample(page);
  await check();
  await click(d, "이 경로 적용");
  await fold(page, "통학 이동 내역");
  await fold(page, "시간 가치 반영하기");
  await fold(page, "편도시간·셔틀로 후보 찾기");
  await fill(page, "내 시간 1시간의 가치", "12000");
  await check();
});
