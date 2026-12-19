import {
  checkWidth,
  click,
  dialog,
  expect,
  field,
  fill,
  goRooms,
  select,
  start,
  test,
  toolName,
} from "./helpers";
test("H05 공고의 대학생 금액만 불러오고 직접 수정해도 근거와 실거래 표본을 유지", async ({
  page,
}) => {
  await start(page);
  await click(page, toolName.public);
  const d = dialog(page);
  await expect(d).toContainText("수록한 공고 3건");
  await click(d, "고양시");
  await expect(d).toContainText("수록한 공고 2건");
  await select(d, "고양시 대학생 임대조건", "고양삼송11 21형");
  await expect(d).toContainText("111,190원");
  await checkWidth(page);
  await click(d, "고양삼송11 21형 조건으로 계산");
  await expect(field(d, "보증금")).toHaveValue("2616.3");
  await expect(field(d, "월세")).toHaveValue("11.119");
  await expect(field(d, "월 관리비·공과금")).toHaveValue("unknown");
  await fill(d, "월세", "12");
  await select(d, "월 관리비·공과금", "zero");
  await click(d, "걸어서 등교 · 0원");
  await click(d, "비교에 추가");
  const r = page.locator("[data-plan]").filter({ hasText: "고양삼송11 21형" });
  await expect(r.locator("summary").first()).toContainText("186만 원");
  await r.locator("summary").first().click();
  await expect(r).toContainText("공고 당시 고양삼송11 21형");
  await expect(r).toContainText("월 111,190원");
  await expect(r.getByRole("link", { name: "LH 원문" })).toHaveAttribute(
    "href",
    /2015122300019669/,
  );
  await click(page, "자취 지역 찾기");
  await expect(page.locator("main")).toContainText("132건");
});
test("H05 공고 종료 필터와 가격 미기재, 방 편집 취소", async ({ page }) => {
  await start(page);
  await goRooms(page);
  await click(page, "공공임대 공고");
  const d = dialog(page);
  await click(d, "양주시");
  await expect(d).toContainText("정정 공고");
  await d.getByText("접수 종료 공고 숨기기").click();
  await expect(d).toContainText("수록 공고가 없어요");
  await click(d, "고양시");
  await d.getByText("접수 종료 공고 숨기기").click();
  await click(d, "공고 확인 후 금액 직접 입력");
  await expect(field(d, "보증금")).toHaveValue("");
  await expect(field(d, "월세")).toHaveValue("");
  await click(d, "취소");
  await expect(page.locator("main")).toContainText("저장한 방 2개");
});
