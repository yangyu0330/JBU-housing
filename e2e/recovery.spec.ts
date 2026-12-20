import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  start,
  click,
  plan,
  fold,
  button,
  dialog,
  area,
  front,
  gy,
  room,
  checkWidth,
  headline,
} from "./helpers";

const file = "**/data/rent-20261219-v1.json";
const sdk = "https://dapi.kakao.com/v2/maps/sdk.js*";

test("R01 · 지도 키 없이 목록으로 조회", async ({ page }) => {
  test.skip(!!process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY, "키가 없는 빌드 전용");
  let loads = 0;
  await page.route(sdk, (route) => {
    loads++;
    return route.abort();
  });
  await start(page);
  await click(page, "자취 지역 찾기");
  await click(page, "지도");
  await expect(page.locator(".marker-list")).toContainText("지도 키가 설정되지 않아");
  await expect(area(page, "goyang")).toBeVisible();
  expect(loads).toBe(0);
});
test("R01 · 모의 SDK 장애, 재시도, 기준점 선택, 해제", async ({ page }) => {
  test.skip(
    process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY !== "local-map-test",
    "외부 요청 없이 모의 키 빌드에서만 실행",
  );
  let loads = 0;
  await page.route(sdk, async (route) => {
    if (++loads === 1) return route.abort();
    await route.fulfill({
      contentType: "application/javascript",
      body: `
      window.kakao={maps:{
        load(done){done()},
        Map:class {constructor(element){this.element=element}relayout(){}setBounds(){}},
        LatLng:class {},LatLngBounds:class {extend(){}},
        CustomOverlay:class {
          constructor({map,content}){this.el=content;map.element.appendChild(content)}
          setMap(map){if(!map)this.el.remove()}
        }
      }};
    `,
    });
  });
  await start(page);
  await click(page, "자취 지역 찾기");
  expect(loads).toBe(0);
  await click(page, "지도");
  await expect(button(page, "지도 다시 시도")).toBeVisible();
  await expect(area(page, "campus_front")).toContainText("19건");
  await click(page, "지도 다시 시도");
  await expect(page.locator(".map-marker")).toHaveCount(3);
  await click(page.locator(".map"), "백석 · 57건");
  await expect(dialog(page)).toContainText("백석 오피스텔");
  await page.keyboard.press("Escape");
  await click(page, "목록");
  await expect(page.locator(".map-marker")).toHaveCount(0);
  await click(page, "지도");
  await expect(page.locator(".map-marker")).toHaveCount(3);
  expect(loads).toBe(2);
});

for (const mode of ["404", "malformed", "version"]) {
  test("R02, U18 · 월세 자료 오류 " + mode + " 후 복구", async ({ page }) => {
    let attempts = 0;
    await page.route(file, (route) => {
      if (++attempts !== 1) return route.continue();
      if (mode === "404") return route.fulfill({ status: 404, body: "missing" });
      if (mode === "version")
        return route.fulfill({ json: { version: 7, snapshotId: "different" } });
      return route.fulfill({ contentType: "application/json", body: "{" });
    });
    await start(page, true, false);
    await expect(page.locator(".data-warn")).toBeVisible();
    if (mode === "version") await expect(page.locator(".data-warn")).toContainText("버전이 달라요");
    await expect(plan(page, front)).toContainText("자료 확인 필요");
    await expect(plan(page, "home")).toContainText("246.4만 원");
    await click(page, "월요일");
    await expect(headline(page)).toContainText("55만 원");
    await click(page, "자취 지역 찾기");
    await expect(page.getByText(/계약 0건|신고된 계약을 찾지/)).toHaveCount(0);
    await click(page, "직접 입력");
    await room(page, "직접 찾은 방");
    await expect(page.locator(".cost-row").filter({ hasText: "직접 찾은 방" })).toHaveCount(1);
    await click(page, "월세 자료 다시 읽기");
    await expect(plan(page, gy).locator(".total")).toHaveText("643.5만 원");
    await expect(plan(page, front).locator(".total")).toHaveText("678만 원");
    await expect(page.locator(".data-warn")).toHaveCount(0);
    expect(attempts).toBe(2);
  });
}

for (const width of [320, 360, 768, 1280]) {
  test("R03 · " + width + "px 키보드, 수치표, 목록과 삭제", async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator(".stats")).toContainText("1,721건");
    await checkWidth(page);
    await button(page, "주 4일 학생 예시 보기").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".cost-row")).toHaveCount(4);
    await checkWidth(page);
    await page.locator(".graph-data summary").press("Enter");
    await expect(page.locator(".graph-data tbody tr")).toHaveCount(142);
    await expect(page.locator(".graph-data [aria-current=true]")).toContainText("112일");
    await checkWidth(page);
    await button(page, "자취 지역 찾기").press("Enter");
    await area(page, "baekseok_officetel").waitFor();
    await checkWidth(page);
    await area(page, "baekseok_officetel").press("Enter");
    await expect(dialog(page)).toBeVisible();
    await checkWidth(page);
    await button(dialog(page), "대표 조합 참고").press("Enter");
    await expect(dialog(page)).toContainText("자취방 추가");
    await checkWidth(page);
    await button(dialog(page), "비교에 추가").press("Enter");
    const added = page.locator(".cost-row").filter({ hasText: "백석 오피스텔" });
    await expect(added.locator("summary").first()).toBeFocused();
    await page.keyboard.press("Enter");
    await checkWidth(page);
    await button(added, "삭제").press("Enter");
    await button(dialog(page), "삭제").press("Enter");
    await expect(added).toHaveCount(0);
    await checkWidth(page);
    await click(page, "상세 수정");
    await checkWidth(page);
    await click(page, "다음");
    await checkWidth(page);
    await click(page, "다음");
    await fold(page, "과거 거래 검색 조건");
    await checkWidth(page);
  });
}
test("R03 · 주요 화면 WCAG 자동 검사", async ({ page }) => {
  test.setTimeout(95000);
  async function check() {
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  }
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await check();
  await click(page, "주 4일 학생 예시 보기");
  await check();
  await plan(page, front).locator("summary").first().click();
  await click(plan(page, front), "계약 수정");
  await check();
  await click(dialog(page), "취소");
  await click(page, "자취 지역 찾기");
  await check();
  await area(page, "campus_front").click();
  await check();
  await page.keyboard.press("Escape");
  await click(page, "이전");
  await click(page, "상세 수정");
  await check();
  await click(page, "다음");
  await check();
  await click(page, "다음");
  await check();
});
test("R04 · 버전, 결과, URL, 로그, 새로고침", async ({ page }) => {
  const events: string[] = [],
    sample = "테스트방647918";
  page.on("request", (req) => events.push(req.url() + " " + (req.postData() ?? "")));
  page.on("console", (msg) => events.push(msg.text()));
  const response = page.waitForResponse(file);
  await start(page);
  expect((await (await response).json()).snapshotId).toBe("rent-20261219-v1");
  await expect(page.locator(".cost-row .total")).toHaveText([
    "242만 원",
    "246.4만 원",
    "651.6만 원",
    "678만 원",
  ]);
  await click(page, "자취방 직접 입력");
  await room(page, sample);
  await expect(page.locator(".cost-row").filter({ hasText: sample })).toHaveCount(1);
  for (const event of events) expect(event).not.toContain("647918");
  expect(new URL(page.url()).search).toBe("");
  expect(
    await page.evaluate(() =>
      [...Object.values(window.localStorage), ...Object.values(window.sessionStorage)].join(" "),
    ),
  ).not.toContain("647918");
  await page.reload();
  await expect(button(page, "내 조건으로 비교하기")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(sample);
});
test("R02 · 느린 다운로드 전에도 요일을 바꿀 수 있고 복구 후 유지", async ({ page }) => {
  let release: () => void = () => {};
  const ready = new Promise<void>((resolve) => (release = resolve));
  await page.route(file, async (route) => {
    await ready;
    await route.continue();
  });
  await start(page, true, false);
  await expect(plan(page, front)).toContainText("자료 확인 중");
  await click(page, "월요일");
  release();
  await expect(plan(page, gy).locator(".total")).toHaveText("643.5만 원");
  await expect(headline(page)).toContainText("55만 원");
});

test("겹쳐 열린 확인창에서 곧바로 Escape를 눌러도 기존 방과 도우미가 남는다", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, "AI로 자취방 고르기");
  const d = dialog(page);
  await click(d, "방 두 곳으로 한 주 체험");
  await click(d, "동네 추천");
  await d.getByLabel("희망 월세 상한", { exact: true }).fill("50");
  await d.locator(".ai-area-row").filter({ hasText: "고양동" }).first().click();
  await page.evaluate(() => {
    // Exercise the very first committed DOM, before deferred listeners settle.
    const observer = new MutationObserver(() => {
      const modal = Array.from(document.querySelectorAll('[role="dialog"]')).find((node) =>
        node.textContent?.includes("거래를 교체할까요"),
      );
      if (!modal) return;
      observer.disconnect();
      modal.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      document.body.dataset.earlyEscape = "sent";
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await click(d, "대표 조합 참고");
  await expect(page.locator("body")).toHaveAttribute("data-early-escape", "sent");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await click(d, "내 한 주");
  await expect(d.getByLabel("살펴볼 방", { exact: true })).toHaveValue("rent/far");
  await d.evaluate((node) => {
    for (const options of [{ isComposing: true }, { repeat: true }]) {
      node.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
          ...options,
        }),
      );
    }
  });
  await expect(d).toContainText("이 방에서 보내는 일주일");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("운영 점검 · 모의 SDK에서 같은 위치의 기준점도 필터 변경과 회전 후 각각 누를 수 있다", async ({
  page,
}) => {
  test.skip(process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY !== "local-map-test", "지도 모의 빌드 전용");
  await page.route(sdk, (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
    window.kakao={maps:{
      load(ready){ready()},
      Map:class {constructor(node){this.node=node;node.style.position="relative"} relayout(){} setBounds(){}},
      LatLng:class {}, LatLngBounds:class {extend(){}},
      CustomOverlay:class {
        constructor({map,content}){
          this.el=content;
          Object.assign(content.style,{position:"absolute",left:"50%",top:"50%"});
          map.node.appendChild(content);
        }
        setMap(map){if(!map)this.el.remove()}
      }
    }}`,
    }),
  );
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, "AI로 자취방 고르기");
  const d = dialog(page),
    map = d.locator(".ai-map");
  await click(d, "카카오 지도");
  const labels = map.locator(".map-marker");
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 680],
  ]) {
    await page.setViewportSize({ width, height });
    if (width === 320) await click(d, "500 / 50 예시");
    await expect(labels).toHaveCount(3);
    await expect
      .poll(() =>
        labels.evaluateAll((nodes) => {
          const rects = nodes.map((n) => n.getBoundingClientRect());
          return rects.every(
            (a, i) =>
              a.height >= 44 &&
              rects.every(
                (b, j) =>
                  i === j ||
                  a.right <= b.left ||
                  a.left >= b.right ||
                  a.bottom <= b.top ||
                  a.top >= b.bottom,
              ),
          );
        }),
      )
      .toBe(true);
    for (const name of ["삼송", "원흥", "백석"]) {
      const marker = labels.filter({ hasText: name });
      await marker.click();
      await expect(map.locator("strong").filter({ hasText: name + "역" })).toBeVisible();
    }
    await checkWidth(page);
  }
});
