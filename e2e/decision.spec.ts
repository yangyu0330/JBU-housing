import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  test,
  expect,
  click,
  checkWidth,
  field,
  fill,
  fold,
  select,
  dialog,
  start,
  area,
  toolName,
} from "./helpers";

async function example(page: Page, wait = true) {
  await page.goto("/");
  if (wait) await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, "수강신청 전 주거 선택 예시");
  const panel = page.locator("#decision-panel");
  await expect(panel).toContainText("수경재가 44,000원 저렴해요");
  return panel;
}

test("X01 · 월요일 수업을 1학기에만 반영하고 최대 추가 지출을 확인", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 920 });
  const panel = await example(page);
  await expect(panel).toContainText("264,000원");
  await expect(panel).toContainText("선택 역전");
  await expect(panel).toContainText("1,300,000원");
  await click(panel, "월요일 실습 미수강 · 43일");
  await expect(panel).toContainText("통학이 264,000원 저렴해요");
  await expect(page.locator(".headline")).toContainText("112일");
  await panel.getByText("1학기 장학금 수령 가정 · 미리보기만").click();
  await expect(panel).toContainText("통학이 464,000원 저렴해요");
  await expect(panel).toContainText("모든 시간표에서 최저");
  await panel.getByText("1학기 장학금 수령 가정 · 미리보기만").click();
  await click(panel, "연간 전체 계획");
  await expect(panel).toContainText("2,156,000원");
  await click(panel, "이 시간표 적용");
  await click(panel, "변경 적용");
  await expect(page.locator(".headline")).toContainText("98일");
  await click(page, "월요일");
  await click(dialog(page), "취소");
  await expect(page.locator(".headline")).toContainText("98일");
  await checkWidth(page);
});

test("X02 · 실거래 구간, 월세 상한과 가상 백석의 실제 등교일별 예비편", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 820 });
  const p = await example(page);
  await checkWidth(page);
  await click(p, "월요일 실습 미수강 · 43일");
  await click(p, "미선발 대안 보기");
  await expect(p).toContainText("5,780,000원");
  await expect(p).toContainText("8,590,000원");
  await expect(p).toContainText("전체 49건 중 개강 전 9건");
  await click(p, "최초 발표 2/6");
  await expect(p).toContainText("개강 전 26건");
  await click(p, "추가 선발 2/19");
  await click(p, "45만 원");
  await expect(p).toContainText("개강 전 6건");
  await click(p, "40만 원");
  await expect(p).toContainText("전체 14건 중 개강 전 0건");
  await expect(p).toContainText("8,590,000원");
  await click(p, "50만 원");
  await checkWidth(page);
  await click(p, "첫 수업과 예비편 확인");
  await expect(p).toContainText("43/43일");
  await click(p, "월요일 실습 수강 · 57일");
  await expect(p).toContainText("43/57일");
  await expect(p).toContainText("한 편만 14일");
  await expect(p).toContainText("5분 일찍");
  await click(p, "08:15");
  await expect(p).toContainText("57/57일");
  await checkWidth(page);
  await click(p, "가정 초기화");
  await expect(p).toContainText("43/57일");
  await p.getByText("예상편 포함", { exact: true }).click();
  await expect(p).toContainText("미확인 57일");
});

test("X03 · 삼송 예시의 도착 경계, 예시 격리와 초기화", async ({ page }) => {
  const p = await example(page);
  await click(p, "첫 수업");
  await click(p, "지난 학기 삼송 예시");
  await expect(p).toContainText("09:06 강의실 · 4분 여유");
  await select(p, "놓쳤다고 가정할 편", "515");
  await expect(p).toContainText("09:11 강의실 · 1분 늦음");
  await fill(p, "하차 후 이동", "10");
  await expect(p).toContainText("09:10 강의실 · 0분 여유");
  await fill(p, "하차 후 이동", "11");
  await fill(p, "희망 여유", "5");
  await expect(p).toContainText("희망 여유 1분 부족");
  await click(p, "내 계획");
  await expect(page.locator(".headline")).toContainText("112일");
  await click(page, "처음부터");
  await click(dialog(page), "지우기");
  await click(page, "주 4일 학생 예시 보기");
  await expect(page.locator(".decision-body")).toHaveCount(0);
  await click(page, "월요일");
  await expect(page.locator(".headline")).toContainText("85일");
});

test("X04 · 월세 다운로드 실패 시 본가 대안, 미리보기와 취소", async ({ page }) => {
  await page.route("**/data/rent-*.json", (r) => r.abort());
  const p = await example(page, false);
  await click(p, "미선발 대안");
  await expect(p).toContainText("계약 자료를 읽지 못했어요");
  await select(p, "계획 1 · 1학기 미선발 시 대안", "home");
  await expect(p.locator(".decision-quotes")).toContainText("2,464,000원");
  await click(p, "계약·공통 부담 상세 수정");
  await click(page, "수정 취소");
  await expect(p).toContainText("2,464,000원");
  await checkWidth(page);
});

test("미선발 거래를 새 대안으로 저장하고 기존 방을 유지", async ({ page }) => {
  const p = await example(page);
  await click(p, "미선발 대안");
  await click(p, "학교 앞 동헌로307번길 4건");
  const row = p.locator(".decision-deal").filter({ hasText: "2026-02-22" });
  await click(row, "이 조건으로 대안 만들기");
  const d = dialog(page);
  await expect(field(d, "월세")).toHaveValue("45");
  await click(d, "취소");
  await expect(p).toContainText("8,590,000원");
  await click(row, "이 조건으로 대안 만들기");
  await fill(d, "방 이름", "앞집");
  await click(d, "걸어서 등교 · 0원");
  await click(d, "비교에 추가");
  await expect(d).toHaveCount(0);
  await expect(p.locator(".decision-quotes")).toContainText("7,990,000원");
  await expect(p).toContainText("앞집");
  await expect(p.locator("select option").filter({ hasText: "백석 오피스텔 예시" })).toHaveCount(1);
  await click(p, "첫 수업과 예비편 확인");
  await expect(p).toContainText("걸어서 등교하는 날이에요.");
  await expect(p).toContainText("해당 없음 57일");
});

test("기존 계약 시기 화면에서 이동, 임의 분반의 추가와 충돌", async ({ page }) => {
  await start(page);
  await click(page, toolName.timing);
  await click(dialog(page), "수경재 발표 전후 계약 보기");
  const p = page.locator("#decision-panel");
  await expect(p).toContainText("개강 전 9건");
  await click(p, "시간표별 비용");
  await click(p, "월요일을 미정으로");
  await fill(p, "학기 수경재 귀가비", "110000");
  await expect(p).toContainText("264,000원");
  await fill(p, "수업 시작", "09:10");
  await fill(p, "수업 종료", "10:00");
  await click(p, "같이 듣는 시간 추가");
  await field(p, "수업 시작").last().fill("09:30");
  await field(p, "수업 종료").last().fill("10:30");
  await expect(p).toContainText("시간이 겹쳐요");
  await click(p, "다른 분반 추가");
  await expect(p).toContainText("2가지");
  await fold(p, "확정 수업·분반 편집");
  await checkWidth(page);
});

test("320px 키보드 조작과 대안 추가 취소, 세 패널 접근성", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 840 });
  const p = await example(page);
  for (const tab of ["시간표별 비용", "미선발 대안", "첫 수업"]) {
    const trigger = p.getByRole("button", { name: tab, exact: true });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-pressed", "true");
    if (tab === "미선발 대안") {
      await select(p, "계획 1 · 1학기 미선발 시 대안", "r:");
      await expect(dialog(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toHaveCount(0);
      await expect(p).toContainText("8,590,000원");
    }
    if (tab === "첫 수업") await click(p, "1학기 미선발 가정");
    await checkWidth(page);
    const scan = await new AxeBuilder({ page }).include("#decision-panel").analyze();
    const issues = scan.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(issues.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  }
});

test("개인 입력에서 시간표를 만들고 1학기만 적용", async ({ page }) => {
  await start(page, false);
  await click(page, "본가 통학");
  await fill(page, "본가 왕복비", "22000");
  for (const day of ["월", "화", "수", "목"]) await click(page, day + "요일");
  await fold(page, "시간표가 아직 바뀔 수 있어요");
  await click(page, "월요일을 미정으로");
  await fill(page, "수업 시작", "09:10");
  await fill(page, "수업 종료", "10:10");
  await click(page, "월요일 수업 미수강 · 43일 기준으로 선택");
  await expect(page.locator("#days")).toContainText("1학기 43일 · 2학기 55일");
  await click(page, "비교 결과 보기");
  await expect(page.locator(".headline")).toContainText("98일");
  await expect(page.locator("#decision-panel")).toContainText("월요일 수업 수강 · 57일");
});

test("지역 상세에는 저장한 방의 실제 예비편만 표시하고 해당 지역 과거 계약으로 연결", async ({
  page,
}) => {
  const p = await example(page);
  await click(p, "1학기 미선발 가정");
  await click(page, "자취 지역 찾기");
  await area(page, "campus_front").click();
  await expect(dialog(page)).not.toContainText("이 지역에 저장한 방의 첫 수업");
  await page.keyboard.press("Escape");
  await area(page, "baekseok_officetel").click();
  await expect(dialog(page)).toContainText("예비편 가능 43/57일");
  await click(dialog(page), "수경재 발표 전후 · 이 지역 대안 보기");
  await expect(field(p, "권역별 개강 전 기록 / 전체")).toHaveValue("baekseok_officetel");
  await expect(p.locator(".decision-trigger")).toBeFocused();
});

test("보강 시각을 변경한 뒤 요일 변경 확인과 잘못된 시각 복구", async ({ page }) => {
  await start(page, false);
  await click(page, "본가 통학");
  await fill(page, "본가 왕복비", "22000");
  await click(page, "월요일");
  await fold(page, "시간표가 아직 바뀔 수 있어요");
  await click(page, "월요일을 미정으로");
  await fold(page, "보강·휴강일");
  await fill(page, "예외 날짜", "2027-05-05");
  await click(page, "등교일 추가");
  await fold(page, "보강 시각 (선택)");
  await fill(page, "보강일 첫 수업", "09:10");
  await fill(page, "2027-05-05 보강일 마지막 종료", "08:10");
  await click(page, "화요일");
  await click(dialog(page), "요일만 변경");
  await expect(field(page, "보강일 첫 수업")).toHaveValue("09:10");
  await click(page, "비교 결과 보기");
  await expect(page.getByText(/보강 종료는 시작보다/)).toBeVisible();
  await fill(page, "2027-05-05 보강일 마지막 종료", "10:10");
  await click(page, "비교 결과 보기");
  await expect(page.locator(".headline")).toBeVisible();
});
