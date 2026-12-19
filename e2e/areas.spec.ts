import {
  test,
  expect,
  start,
  personal,
  button,
  click,
  fold,
  field,
  fill,
  area,
  select,
  plan,
  front,
  gy,
  dialog,
  room,
} from "./helpers";

test("U06 · 학생 예시 목록과 셔틀 기준점, 권역 상세", async ({ page }) => {
  await start(page);
  await click(page, "자취 지역 찾기");
  const count = page.getByRole("heading", { name: /132건/ });
  await expect(count).toBeVisible();
  await expect(area(page, "goyang")).toContainText("27건");
  await expect(area(page, "campus_front")).toContainText("19건");
  await click(page, "지도");
  await expect(count).toBeVisible();
  await expect(page.locator(".marker-list")).toContainText("61건");
  await expect(page.locator(".marker-list")).toContainText("71건");
  for (const label of ["삼송 · 2건", "원흥 · 2건", "백석 · 57건"])
    await expect(button(page.locator(".marker-list .segmented"), label)).toBeVisible();
  await click(page.locator(".marker-list .segmented"), "백석 · 57건");
  await page.getByRole("dialog").locator('[data-area="baekseok_officetel"]').click();
  await expect(dialog(page)).toContainText("월세 중앙값 48.5만 원");
  await expect(dialog(page)).toContainText("44건 중 21건");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await click(page, "목록");
  await area(page, "goyang").click();
  await expect(dialog(page)).toContainText("연립·다세대 19건 · 전용면적");
  await expect(dialog(page)).toContainText("단독·다가구 8건 · 계약면적");
  await page.keyboard.press("Escape");
  await expect(area(page, "goyang")).toBeFocused();
});
test("U07 · 예산 밖이 된 기존 조합을 복원", async ({ page }) => {
  await start(page);
  await click(page, "자취 지역 찾기");
  await fold(page, "필터 수정");
  await fill(page, "월세 상한", "39");
  await click(page, "이전");
  await expect(plan(page, gy)).toContainText("검색 조건 이탈");
  await click(page, "자취 지역 찾기");
  await fold(page, "필터 수정");
  await fill(page, "월세 상한", "50");
  await click(page, "이전");
  await expect(plan(page, gy).locator(".total")).toHaveText("651.6만 원");
});
test("U08 · 기간 전체, 단기, 0건, 기본값", async ({ page }) => {
  await start(page);
  await click(page, "자취 지역 찾기");
  await fold(page, "필터 수정");
  await click(page, "기간 해제");
  await expect(page.getByRole("heading", { name: /353건/ })).toBeVisible();
  await select(page, "과거 계약기간", "short");
  await expect(page.getByRole("heading", { name: /계약 3건/ })).toBeVisible();
  await fill(page, "월세 상한", "0");
  await click(page, "기간 해제");
  await expect(page.locator(".empty")).toContainText("신고된 계약을 찾지 못했어요");
  await click(page, "필터 초기화");
  await expect(page.getByRole("heading", { name: /678건/ })).toBeVisible();
  await expect(area(page, "gwansan")).toContainText("47만 원");
  await click(page, "기간 해제");
  await expect(area(page, "gwansan")).toContainText("35만 원");
});
test("U09 · 같은 권역에서 개별 거래로 교체 후 삭제", async ({ page }) => {
  await start(page);
  await click(page, "자취 지역 찾기");
  await area(page, "goyang").click();
  await fold(dialog(page), "개별 거래 선택");
  await dialog(page).locator(".deal-row").first().click();
  await click(dialog(page), "교체");
  await click(dialog(page), "변경 적용");
  await expect(plan(page, gy)).toHaveCount(1);
  await expect(plan(page, gy).locator("summary").first()).toBeFocused();
  await plan(page, gy).locator("summary").first().click();
  await expect(plan(page, gy)).toContainText("개별 거래");
  await click(plan(page, gy), "삭제");
  await click(dialog(page), "삭제");
  await click(page, "자취 지역 찾기");
  await fold(page, "필터 수정");
  await click(page, "필터 초기화");
  await click(page, "이전");
  await expect(plan(page, gy)).toHaveCount(0);
});
test("U16, U17, U23 · 학기 계약 복사와 부분월 재확인, 취소", async ({ page }) => {
  await start(page);
  await plan(page, front).locator("summary").first().click();
  await click(plan(page, front), "조건 복사");
  const d = dialog(page);
  await click(d, "학기만");
  await expect(d).toContainText("2027-03, 2027-06, 2027-08, 2027-12");
  await expect(d.locator(".bill.outside")).toHaveCount(3);
  await expect(d.getByText(/출발지가 정해지지/)).toHaveCount(0);
  await click(d, "확인할 달 모두 전액");
  await click(d, "2027-08 요금 수정");
  await select(d, "2027-08 월세", "zero");
  await select(d, "2027-08 관리비·공과금", "zero");
  await expect(d).toContainText("합계 4,240,000원");
  await click(d, "비교에 추가");
  const clone = page.locator(".cost-row").filter({ hasText: "학교 앞 복사본" });
  await expect(clone.locator(".total")).toHaveText("466만 원");
  await expect(plan(page, front).locator(".total")).toHaveText("678만 원");
  await clone.locator("summary").first().click();
  await expect(clone).toContainText("직접 설정");
  await expect(clone).toContainText("같은 월세로 기간만 바꾼 가정");
  await expect(clone).toContainText("12개월 대표 조합");
  for (const cancel of [true, false]) {
    await click(clone, "계약 수정");
    await click(d, "12개월");
    await fill(d, "계약 1 시작일", "2027-03-01");
    await expect(button(d, "2027-08 요금 수정")).toContainText("재확인");
    if (cancel) {
      await click(d, "취소");
      await expect(clone.locator(".total")).toHaveText("466만 원");
    } else {
      await click(d, "확인할 달 모두 전액");
      await expect(d).toContainText("6,360,000원");
      await click(d, "변경 적용");
    }
  }
  await expect(clone.locator(".total")).toHaveText("678만 원");
  await expect(clone).not.toContainText("같은 월세로 기간만 바꾼 가정");
  await click(page, "자취 지역 찾기");
  await expect(page.getByRole("heading", { name: /132건/ })).toBeVisible();
});
test("U18 · 검색 0건에서 직접 찾은 방 추가", async ({ page }) => {
  await start(page);
  await click(page, "자취 지역 찾기");
  await fold(page, "필터 수정");
  await fill(page, "월세 상한", "0");
  await click(page, "자취방 직접 입력");
  await room(page, "직접 견적");
  const custom = page.locator(".cost-row").filter({ hasText: "직접 견적" });
  await expect(custom.locator(".total")).toHaveText("582만 원");
  await expect(custom).toContainText("직접 설정");
  await expect(plan(page, front)).toContainText("검색 조건 이탈");
});
test("U19 · 학기 사이 방학과 실제 등교 공백", async ({ page }) => {
  await start(page);
  await plan(page, front).locator("summary").first().click();
  await click(plan(page, front), "계약 수정");
  const d = dialog(page);
  await click(d, "학기만");
  await expect(d.getByText(/출발지가 정해지지/)).toHaveCount(0);
  await click(d, "계약 구간 2 삭제");
  await expect(d).toContainText("55일의 출발지가");
  await click(d, "확인할 달 모두 전액");
  await select(d, "계약 밖 등교 경로", "home");
  await click(d, "변경 적용");
  await expect(plan(page, front).locator(".total")).toHaveText("375만 원");
});
test("U20 · 자취만 선택 후 한 날짜만 본가 출발", async ({ page }) => {
  await personal(page, "자취");
  await expect(field(page, "본가 왕복비")).toHaveCount(0);
  await click(page, "다음");
  for (const name of ["A방", "B방"]) {
    await click(page, "자취방 직접 입력");
    await room(page, name, name === "A방" ? "45" : "40");
  }
  await click(page, "비교 결과 보기");
  await expect(page.locator(".cost-row")).toHaveCount(2);
  const row = page.locator(".cost-row").filter({ hasText: "A방" });
  await row.locator("summary").first().click();
  await click(row, "계약 수정");
  const d = dialog(page);
  await fold(d, "요일·학기별");
  await click(d, "경로 예외 추가");
  await select(d, "적용 기준", "day");
  await fill(d, "예외 적용일", "2027-03-08");
  await select(d, "출발지", "home");
  await fill(d, "본가 왕복비", "22000");
  await click(d, "변경 적용");
  await expect(row.locator(".total")).toHaveText("542.2만 원");
  await expect(plan(page, "home")).toHaveCount(0);
  await expect(row).toContainText("본가 출발 1일");
});
