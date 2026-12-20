import {
  test,
  expect,
  start,
  click,
  fill,
  field,
  fold,
  select,
  plan,
  headline,
  button,
  front,
  gy,
  dialog,
  personal,
  goRooms,
} from "./helpers";

test("U01 · 5일, 4일, 3일의 추천과 금액", async ({ page }) => {
  await start(page);
  await expect(headline(page)).toHaveText("수경재가 통학보다 연 4만 4천 원 저렴해요");
  await expect(plan(page, "home")).toContainText("246.4만 원");
  await expect(plan(page, "dorm")).toContainText("242만 원");
  await click(page, "금요일");
  await expect(page.locator(".headline")).toContainText("142일");
  await expect(plan(page, "home")).toContainText("312.4만 원");
  await click(page, "금요일");
  await expect(page.locator(".headline")).toContainText("112일");
  await click(page, "월요일");
  await expect(headline(page)).toHaveText("통학이 수경재보다 연 55만 원 저렴해요");
  await expect(page.locator(".headline")).toContainText("85일");
  await expect(plan(page, "home")).toContainText("255시간");
  await expect(plan(page, "home")).toContainText("187만 원");
});
test("U02 · 장학금과 미선발 전환", async ({ page }) => {
  await start(page);
  await click(page, "2학기 장학금");
  await expect(headline(page)).toContainText("15만 6천 원");
  await expect(plan(page, "dorm")).toContainText("262만 원");
  await select(page, "1학기 입사", "excluded");
  await select(page, "2학기 입사", "excluded");
  await expect(plan(page, "dorm")).toContainText("미선발");
  await expect(page.locator(".graph-card")).toHaveCount(0);
});
test("U03, U10 · 왕복비와 시간의 독립적인 순위", async ({ page }) => {
  await start(page);
  await expect(page.getByText("최단 시간", { exact: true })).toHaveCount(0);
  await plan(page, front).locator("summary").first().click();
  await fill(page, "학교 앞 왕복비", "");
  await fill(page, "학교 앞 왕복 시간", "20");
  await expect(page.locator(".table-heading")).toContainText("비용 확인 3/4 · 시간 확인 2/4");
  await expect(plan(page, front).locator(".total")).toHaveText("왕복비 입력");
  await expect(plan(page, front).locator(".time")).toContainText("37시간 20분");
  await expect(plan(page, front).locator(".place")).toContainText("최단 시간");
  await fill(page, "학교 앞 왕복비", "0");
  await expect(plan(page, front).locator(".total")).toHaveText("678만 원");
});
test("U04 · 첫 오류로 초점 이동과 한 학기만 등교", async ({ page }) => {
  await start(page, false);
  await click(page, "자취");
  await click(page, "다음");
  await expect(button(page, "월요일")).toBeFocused();
  await click(page, "화요일");
  await page.getByText("2학기 요일이 달라요").click();
  await click(page, "2학기 화요일");
  await click(page, "본가 통학");
  await fill(page, "본가 왕복비", "-1");
  await click(page, "다음");
  await expect(field(page, "본가 왕복비")).toBeFocused();
  await fill(page, "본가 왕복비", "0");
  await click(page, "다음");
  await fold(page, "과거 거래 검색 조건");
  await fill(page, "최소 면적", "35");
  await click(page, "먼저 결과 보기");
  await expect(field(page, "최소 면적")).toBeFocused();
  await fill(page, "최소 면적", "10");
  await click(page, "먼저 결과 보기");
  await expect(page.locator("#days")).toContainText("2학기 0일");
});
test("U05 · 초안 취소, 이전, 초기화", async ({ page }) => {
  await start(page);
  await click(page, "상세 수정");
  await click(page, "월요일");
  await click(page, "수정 취소");
  await expect(page.locator(".headline")).toContainText("112일");
  await click(page, "상세 수정");
  await click(page, "월요일");
  await click(page, "이전");
  await expect(page.locator(".headline")).toContainText("112일");
  await expect(page.locator("main")).toHaveCount(1);
  await click(page, "처음부터");
  await click(page, "지우기");
  await click(page, "내 조건으로 비교하기");
  await expect(button(page, "본가 통학")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#days")).toContainText("연 0일");
  await click(page, "이전");
  await expect(page.locator("main")).toHaveCount(1);
});
test("U11 · 방학은 제외하고 학기 중 휴일 보강", async ({ page }) => {
  await personal(page, "본가 통학");
  await fill(page, "본가 왕복비", "22000");
  await fold(page, "보강·휴강일");
  await fill(page, "예외 날짜", "2027-07-05");
  await click(page, "등교일 추가");
  await expect(page.getByText("해당 정규학기 안의 날짜를 골라 주세요.")).toBeVisible();
  await fill(page, "예외 날짜", "2027-05-05");
  await click(page, "등교일 추가");
  await click(page, "비교 결과 보기");
  await expect(page.locator(".headline")).toContainText("113일");
});
test("U12, U15 · 직접 입력에는 시연 금액이 남지 않음", async ({ page }) => {
  await start(page);
  await click(page, "처음부터");
  await click(page, "지우기");
  await click(page, "내 조건으로 비교하기");
  await click(page, "월요일");
  await click(page, "자취");
  await page.getByText("2학기 요일이 달라요").click();
  await click(page, "다음");
  await expect(field(page, "월 관리비·공과금 공통값")).toHaveValue("");
  await fold(page, "비용 더하기");
  const visits = page.getByText("자취 본가 방문 교통비", { exact: true });
  await expect(page.getByText("미반영", { exact: true })).toHaveCount(2);
  await visits.click();
  const value = field(page, "자취 본가 방문 교통비 합계");
  await expect(value).toHaveValue("");
  await click(page, "지출 없음");
  await expect(value).toHaveValue("0");
  await expect(page.getByText("미반영", { exact: true })).toHaveCount(1);
});
test("U13 · 개별 관리비와 공통값 상속", async ({ page }) => {
  await start(page);
  const open = async () => {
    const row = plan(page, gy);
    if (!(await row.evaluate((e) => e.hasAttribute("open"))))
      await row.locator("summary").first().click();
    await click(row, "계약 수정");
  };
  await open();
  await select(dialog(page), "월 관리비·공과금", "value");
  await fill(dialog(page), "월 관리비·공과금 직접 입력", "110000");
  await click(dialog(page), "변경 적용");
  await expect(plan(page, gy).locator(".total")).toHaveText("687.6만 원");
  await expect(plan(page, gy).locator(".entry")).toContainText("571만 원");
  await goRooms(page);
  await fill(page, "월 관리비·공과금 공통값", "90000");
  await click(page, "변경 적용");
  await expect(plan(page, gy).locator(".total")).toHaveText("687.6만 원");
  await open();
  await select(dialog(page), "월 관리비·공과금", "common");
  await click(dialog(page), "변경 적용");
  await expect(plan(page, gy).locator(".total")).toHaveText("663.6만 원");
  await click(page, "자취 지역 찾기");
  await expect(page.getByRole("heading", { name: /132건/ })).toBeVisible();
});
test("U14 · 그래프 현재 점과 비교 방향, 필터 이탈", async ({ page }) => {
  await start(page);
  await fold(page, "등교일별 수치표");
  const current = page.locator("tr[aria-current=true]");
  await expect(current).toContainText("2,464,000원");
  await click(page, "월요일");
  await expect(current).toContainText("1,870,000원");
  await click(page, "월요일");
  for (const [id, name, minutes] of [
    [front, "학교 앞", "20"],
    [gy, "고양동", "50"],
  ]) {
    await plan(page, id).locator("summary").first().click();
    await fill(page, name + " 왕복 시간", minutes);
  }
  const pair = page.locator(".pair-result");
  await expect(pair).toContainText("56시간");
  await expect(pair).toContainText("4,714원");
  await expect(pair).toContainText("2만 8천 원");
  await click(page, "비교 방향 바꾸기");
  await expect(pair).toContainText("저렴해요.");
  await click(page, "지역 더 보기");
  await fold(page, "필터 수정");
  await fill(page, "월세 상한", "43");
  await click(page, "이전");
  await expect(pair).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("4,714원");
});
test("U21 · 두 학기 선발 대기와 대안", async ({ page }) => {
  await personal(page, "수경재");
  await click(page, "다음");
  await click(page, "1학기 장학금 수령");
  await click(page, "2학기 장학금 수령");
  await click(page, "비교 결과 보기");
  await expect(page.locator(".scenario-list button")).toHaveCount(4);
  await select(page, "1학기 입사", "selected");
  await expect(page.locator(".scenario-list button")).toHaveCount(2);
  await click(page, "대안 수정");
  await expect(page.getByRole("combobox", { name: "2학기 미선발 시 대안" })).toBeFocused();
  await select(page, "2학기 미선발 시 대안", "r:");
  await expect(button(page, "다음")).toBeVisible();
  await select(page, "2학기 미선발 시 대안", "home");
  await fill(page, "본가 왕복비", "22000");
  await click(page, "변경 적용");
  await expect(page.locator(".scenario-list")).toContainText("231만 원");
  await expect(page.locator(".scenario-list")).toContainText("220만 원");
  await page.locator(".scenario-list button").last().click();
  await expect(plan(page, "dorm").locator(".total")).toHaveText("220만 원");
});
test("U22 · 추가 비용 다섯 기준과 미반영 항목", async ({ page }) => {
  await personal(page, "본가 통학", "수경재");
  await fill(page, "본가 왕복비", "22000");
  await click(page, "다음");
  for (const term of [1, 2]) {
    await click(page, term + "학기 입사 확정");
    await click(page, term + "학기 장학금 수령");
  }
  await fold(page, "비용 더하기");
  await page.getByText("수경재 본가 방문 교통비", { exact: true }).click();
  await fill(page, "수경재 본가 방문 교통비 합계", "220000");
  await click(page, "수경재 비용·절감 추가");
  await fill(page, "항목 이름", "식비 차이");
  await fill(page, "단가", "500");
  for (const [freq, count] of [
    ["once", 1],
    ["manual", 3],
    ["month", 2],
    ["term", 2],
    ["schoolDay", 112],
  ] as const) {
    await select(page, "계산 기준", freq);
    if (freq === "manual") await fill(page, "적용 횟수", "3");
    if (freq === "month") {
      await click(page, "3월");
      await click(page, "4월");
    }
    await expect(page.locator(".inset .note")).toContainText(count + "회");
  }
  await click(page, "비교 결과 보기");
  await expect(headline(page)).toContainText("1만 2천 원");
  await expect(page.locator(".table-tip")).toContainText("식비 차이");
  await expect(page.locator(".table-tip")).toContainText("수경재 본가 방문비");
  await click(page, "월요일");
  await plan(page, "dorm").locator("summary").first().click();
  await expect(plan(page, "dorm")).toContainText("42,500원");
});
test("U24 · 공통 부담 한 번만 차감", async ({ page }) => {
  await start(page);
  await goRooms(page);
  await fold(page, "모든 계획의 공통 부담");
  await click(page, "공통 부담 추가");
  await select(page, "연결할 청구", "front@2027-03");
  await click(page, "변경 적용");
  await expect(page.getByRole("heading", { name: "공통 부담 · 530,000원" })).toHaveCount(1);
  await expect(plan(page, front).locator(".total")).toHaveText("625만 원");
  await expect(plan(page, gy).locator(".total")).toHaveText("651.6만 원");
  await plan(page, front).locator("summary").first().click();
  await expect(plan(page, front)).toContainText("6,780,000원");
});
