import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { button, checkWidth, click, dialog, expect, field, fill, plan, test } from "./helpers";

const load = (name: string) =>
  JSON.parse(readFileSync("docs/openai/examples/" + name + ".json", "utf8"));
const flags = load("00-capabilities");
async function capabilities(page: Page, enabled: boolean) {
  await page.route("**/api/ai/capabilities", (route) =>
    route.fulfill({
      json: enabled ? flags.permitted : flags.disabled,
      headers: enabled ? { "X-JBU-CSRF": "local-confirmation" } : {},
    }),
  );
}
async function open(page: Page, enabled = false) {
  await capabilities(page, enabled);
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, "AI로 자취방 고르기");
  await expect(dialog(page)).toContainText("어느 동네부터");
}
async function demo(page: Page, enabled = false) {
  await open(page, enabled);
  await click(dialog(page), "방 두 곳으로 한 주 체험");
  await expect(dialog(page)).toContainText("이 방에서 보내는 일주일");
}
async function charge(page: Page, n: number) {
  const d = dialog(page);
  await click(d, "앞 " + n + "회");
  await click(d, n + "일 반영하고 질문 보기");
}
async function approve(page: Page, subject: RegExp) {
  const d = dialog(page);
  await expect(button(d, "이 방에 반영")).toBeDisabled();
  await d.getByRole("checkbox", { name: subject }).check();
  await click(d, "이 방에 반영");
}
async function mockExamples(page: Page) {
  await page.route("**/api/ai/drafts", async (route) => {
    const req = route.request().postDataJSON();
    expect(route.request().headers()["x-jbu-csrf"]).toBe("local-confirmation");
    expect(req).not.toHaveProperty("roomId");
    expect(req).not.toHaveProperty("model");
    const name =
      req.task === "answer"
        ? req.focus === "desk"
          ? "06-desk"
          : "04-correction"
        : req.task === "week"
          ? "02-week"
          : req.task === "ask"
            ? "03-ask"
            : "01-search";
    const entry = load(name).expectedPreview;
    if (req.source?.kind === "image")
      expect(req.source.dataUrl).toMatch(/^data:image\/jpeg;base64,/);
    if (req.source?.check === "independent") {
      expect(Object.keys(req.source).sort()).toEqual(["check", "dataUrl", "kind"]);
      entry.draft.blocks[2].endMin = 1320;
    }
    await route.fulfill({ json: { ...entry, requestId: req.requestId } });
  });
}

test("도우미 · 공강의 이동과 평소 등교 시간을 분리", async ({ page }) => {
  await demo(page);
  const d = dialog(page);
  await fill(d, "학교 → 집", "5");
  await fill(d, "집 → 학교", "5");
  await click(d, "공강 조건 반영");
  await expect(d).toContainText("공강 이동시간과 희망 휴식을 저장했어요.");
  await expect(d.getByRole("group", { name: "3월 11일 일정" })).toContainText(
    "예상 출발 10:30 · 귀가 22:00",
  );
  await click(d, "동네 추천");
  await fill(d, "등교 편도 상한", "6");
  await d.getByRole("checkbox", { name: "편도 시간 필수" }).check();
  await expect(d.locator(".ai-area-list")).not.toContainText("B · 고양동");
  await d.locator("summary").filter({ hasText: "전체 권역 보기" }).click();
  const commute = d.getByRole("button").filter({ hasText: "B · 고양동" });
  await expect(commute).toContainText("등교 30분");
  await expect(commute).toContainText("필수 조건 벗어남");
});

test("도우미 · 오류가 있는 비용에 이전 가정의 순위와 질문을 표시하지 않음", async ({ page }) => {
  await demo(page);
  await charge(page, 5);
  const d = dialog(page);
  const amount = field(d, "가정할 인터넷 월 추가액");
  await amount.fill("0");
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(d).not.toContainText("594.6만 원 ~ 624.6만 원");
  await expect(button(d, "이 질문 들고 방 보러 가기")).toHaveCount(0);
  await click(d, "예시 2만 원 · 6만 원");
  await expect(amount).toHaveValue("20000");
  await expect(amount).not.toHaveAttribute("aria-invalid", "true");
  await expect(d).toContainText("594.6만 원 ~ 624.6만 원");
});

test("도우미 · 실제 계산기로 공강, 근로일 5회, 두 번째 질문, 마지막 총액까지", async ({ page }) => {
  let sent = 0;
  await page.route("**/api/ai/drafts", (r) => {
    sent++;
    return r.abort();
  });
  await demo(page);
  const d = dialog(page);
  await expect(d).toContainText("등교 4일 · 12,000원");
  await expect(d).toContainText("공강 중 집에서 최대 40분");
  await expect(d).toContainText("공강 70분 · 집에서 0분");
  await expect(d).toContainText("예상 출발 10:30 · 귀가 22:00");
  await charge(page, 5);
  await expect(d).toContainText("594.6만 원 ~ 624.6만 원");
  await expect(d).toContainText("먼저 확인할 것 · 인터넷 요금");
  await click(d, "이 질문 들고 방 보러 가기");
  await click(d, "관리비에 포함");
  await click(d, "검토 취소");
  await expect(button(d, "이 방에 반영")).toHaveCount(0);
  await click(d, "관리비에 포함");
  await approve(page, /이 방 전체의 월 요금/);
  await expect(d).toContainText("먼저 확인할 것 · 책상 제공");
  await click(d, "이 질문 들고 방 보러 가기");
  await click(d, "직접 구매");
  await fill(d, "내가 살 책상 가격 · 한 번", "60000");
  await click(d, "반영 전 확인");
  await approve(page, /내가 한 번/);
  await expect(d).toContainText("기준 방이 6,000원 저렴해요");
  await click(d, "비교 화면으로 돌아가기");
  await expect(plan(page, "rent/near")).toContainText("600만 원");
  await expect(plan(page, "rent/far")).toContainText("600.6만 원");
  await click(page, "선택을 바꾸는 질문");
  await expect(field(d, "확인할 방")).toHaveValue("rent/far");
  await expect(d).toContainText("기준 방이 6,000원");
  expect(sent).toBe(0);
});

test("도우미 · 내 방 두 곳과 직접 입력한 시간표로 현장 확인 후 비용 순위가 뒤집힌다", async ({
  page,
}) => {
  await open(page);
  const d = dialog(page);
  await click(d, "500 / 50 예시");
  const addArea = async (name: string) => {
    const rows = d.locator(".ai-area-row:visible").filter({ hasText: name });
    await expect(d).toContainText("계약 132건");
    if (!(await rows.count()))
      await d.locator("summary").filter({ hasText: "전체 권역 보기" }).click();
    await rows.first().click();
    await click(d, "대표 조합 참고");
  };
  await addArea("고양동");
  await click(d, "비교에 추가");
  await expect(page.locator(".builder")).toBeVisible();
  await click(page, "시간표 사진·근로 일정으로 한 주 보기");
  const slots = [
    ["class", "2", "10:10", "11:10"],
    ["class", "2", "12:35", "15:45"],
    ["shift", "2", "17:10", "20:30"],
    ["class", "3", "10:00", "15:00"],
  ];
  for (const [i, [kind, day, begin, end]] of slots.entries()) {
    await click(d, "일정 직접 추가");
    const prefix = "일정 " + (i + 1) + " ";
    await field(d, prefix + "종류").selectOption(kind);
    await field(d, prefix + "요일").selectOption(day);
    await fill(d, prefix + "시작", begin);
    await fill(d, prefix + "종료", end);
  }
  await d.getByRole("checkbox", { name: /두 학기에 같은/ }).check();
  await d.getByRole("checkbox", { name: /요일과 시각/ }).check();
  await click(d, "두 학기 일정 반영");
  await fill(d, "학교 → 집", "12");
  await fill(d, "집 → 학교", "17");
  await click(d, "공강 조건 반영");
  await expect(d).toContainText("공강 85분 · 집에서 46분");
  await click(d.getByRole("navigation", { name: "도우미 메뉴" }), "방 보러 가기");
  await click(d, "하루 왕복비");
  await fill(d, "내가 내는 하루 왕복비", "3000");
  await d.getByRole("checkbox", { name: /한 사람의 하루 등하교 총액/ }).check();
  await click(d, "왕복비 반영하고 한 주 보기");
  await expect(d).toContainText("등교 2일 · 6,000원");
  await click(d.getByRole("navigation", { name: "도우미 메뉴" }), "방 보러 가기");
  await click(d, "월 관리비");
  await click(d, "기본 관리비 입력");
  await fill(d, "방 전체 월 관리비 · 인터넷 별도분 제외", "50000");
  await click(d, "반영 전 확인");
  await approve(page, /이 방 전체의 월 요금/);
  await click(d, "비교 화면으로 돌아가기");
  await click(page, "바로 비교");
  await expect(page.locator(".headline")).toContainText("57일 등교");

  await click(page, "자취 지역 찾기");
  await click(page, "AI 동네 추천 지도");
  await addArea("학교 앞");
  await field(d, "월 관리비·공과금").selectOption("value");
  await fill(d, "월 관리비·공과금 직접 입력", "10000");
  await fill(d, "자취방 왕복비", "0");
  await fill(d, "자취방 왕복 시간", "18");
  await click(d, "비교에 추가");
  const title = page.locator("main h1");
  await expect(title).toContainText("학교 앞이 고양동보다 연 5만 1천 원 저렴");
  await click(page, "선택을 바꾸는 질문");
  const selected = field(d, "확인할 방");
  await selected.selectOption({ label: "학교 앞 · 월세 45만 원" });
  await click(d, "예시 2만 원 · 6만 원");
  await expect(d).toContainText("먼저 확인할 것 · 인터넷 요금");
  await click(d, "이 질문 들고 방 보러 가기");
  await click(d, "관리비에 포함");
  await approve(page, /이 방 전체의 월 요금/);
  await expect(d).toContainText("먼저 확인할 것 · 책상 제공");
  await click(d, "이 질문 들고 방 보러 가기");
  await click(d, "직접 구매");
  await fill(d, "내가 살 책상 가격 · 한 번", "60000");
  await click(d, "반영 전 확인");
  await approve(page, /내가 한 번/);
  await click(d, "비교 화면으로 돌아가기");
  await expect(title).toContainText("고양동이 학교 앞보다 연 9천 원 저렴");
  await expect(page.locator(".headline-costs")).toContainText("557.1만 원");
  await expect(page.locator(".headline-costs")).toContainText("558만 원");
});

test("도우미 · 8회에서 동률이면 추가 질문을 멈추며 비용을 확정하지 않는다", async ({ page }) => {
  await demo(page);
  const d = dialog(page);
  await charge(page, 8);
  await expect(d).toContainText("기준 방이 더 저렴하거나 같아요");
  await expect(button(d, "이 질문 들고 방 보러 가기")).toHaveCount(0);
  await click(d, "비교 화면으로 돌아가기");
  await expect(plan(page, "rent/far")).not.toContainText("630만 원");
});

test("도우미 · 잘못된 예산·통학시간과 긴 문장으로 이전 추천을 적용하지 않는다", async ({
  page,
}) => {
  await open(page, true);
  const d = dialog(page);
  await click(d, "500 / 50 예시");
  await expect(d).toContainText("계약 132건");
  await fill(d, "희망 월세 상한", "33만");
  await expect(d).toContainText("금액과 시간을 고치면");
  await expect(d).not.toContainText("계약 132건");
  await expect(d.locator(".ai-area-row")).toHaveCount(0);
  await fill(d, "등교 편도 상한", "25분");
  await fill(d, "희망 월세 상한", "50");
  await expect(d.locator(".ai-area-row")).toHaveCount(0);
  await fill(d, "등교 편도 상한", "25");
  await expect(d).toContainText("계약 132건");
  await fill(d, "방을 고를 때 중요한 조건", "🙂".repeat(801));
  await expect(button(d, "조건 읽기")).toBeDisabled();
  await expect(d).toContainText("800자까지");
  await fill(d, "방을 고를 때 중요한 조건", "가".repeat(799) + "🙂");
  await expect(button(d, "조건 읽기")).toBeEnabled();
});

test("도우미 · 예산 확인 전후, 지도 없는 71건과 관리비가 모호한 조건", async ({ page }) => {
  await mockExamples(page);
  await open(page, true);
  const d = dialog(page);
  await click(d, "예문 넣기 · 보증금 500만 원, 월세 50만 원");
  await click(d, "조건 읽기");
  await expect(d).toContainText("아직 적용 전");
  await expect(d).toContainText("678건");
  await click(d, "이 조건 미리 보기");
  await expect(d).toContainText("계약 132건");
  await expect(d).toContainText("목록 전용 71건");
  await click(d, "백석 57건");
  await expect(d).toContainText("백석역 7번 출구");
  await expect(d).toContainText("중부대 정류장까지 직선 약");
  await page.route("**/api/ai/drafts", (r) => {
    const ex = load("01-search").expectedPreview;
    return r.fulfill({
      json: {
        ...ex,
        requestId: r.request().postDataJSON().requestId,
        draft: { ...ex.draft, rentKrw: 350000, basis: "rentAndFees" },
      },
    });
  });
  await fill(d, "방을 고를 때 중요한 조건", "관리비 포함 35만 원");
  await click(d, "조건 읽기");
  await expect(d).toContainText("월세만인가요");
  await click(d, "월세 빼고 보기");
  await expect(d).toContainText("계약 132건");
  await d.locator(".ai-area-row").filter({ hasText: "고양동" }).first().click();
  await click(dialog(page), "대표 조합 참고");
  await expect(field(dialog(page), "월세")).toHaveValue("40");
  await click(dialog(page), "비교에 추가");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".builder")).toBeVisible();
});

test("도우미 · 공강 한도와 기존 방 보호, 같은 지역 거래를 취소해도 원래 방 유지", async ({
  page,
}) => {
  await demo(page);
  const d = dialog(page);
  await click(d, "동네 추천");
  await expect(d).toContainText("편도 15분까지");
  await fill(d, "희망 월세 상한", "43");
  await expect(d).toContainText("저장한 방 1개가 제외");
  await d.locator(".ai-area-row").filter({ hasText: "고양동" }).first().click();
  await expect(dialog(page)).toContainText("저장한 방이 빠져요");
  await expect(button(dialog(page), "대표 조합 참고")).toBeDisabled();
  await page.keyboard.press("Escape");
  await fill(d, "희망 월세 상한", "50");
  await d.locator(".ai-area-row").filter({ hasText: "고양동" }).first().click();
  await click(dialog(page), "대표 조합 참고");
  await expect(dialog(page)).toContainText("거래를 교체할까요");
  await page.keyboard.press("Escape");
  await click(d, "내 한 주");
  await expect(d).toContainText("알바·근로 18:00~21:30");
  await expect(d).toContainText("이동 2시간 40분 · 교통비 12,000원");
  await d.getByRole("button", { name: /3월 10일 수요일.*공강 70분/ }).click();
  await expect(d.getByRole("group", { name: "3월 10일 일정" })).toBeFocused();
  await expect(field(d, "살펴볼 방")).toHaveValue("rent/far");
});
test("도우미 · 시간표 사진은 클릭한 다음에만 전송하고 겹치는 줄은 차단", async ({ page }) => {
  await mockExamples(page);
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/ai/drafts")) requests++;
  });
  await demo(page, true);
  const d = dialog(page);
  await click(d, "사진·문장으로 일정 추가");
  await click(d, "시간표 사진");
  await d.locator("input[type=file]").setInputFiles("docs/openai/examples/week-crop.png");
  await expect(d.locator("canvas")).toBeVisible();
  expect(requests).toBe(0);
  await click(d, "이 부분만 읽기");
  await expect(d).toContainText("검토 전 3개");
  await expect(d).toContainText("겹쳐요");
  await expect(button(d, "1학기 일정 반영")).toBeDisabled();
  await d.getByRole("checkbox", { name: "기존 일정 교체" }).check();
  await expect(d).toContainText("연간 등교 112일 →");
  await d.getByRole("checkbox", { name: /요일과 시각/ }).check();
  await click(d, "1학기 일정 반영");
  await expect(d).toContainText("공강 70분");
  await expect(d).toContainText("등교 1일");
  await expect(d).toContainText("알바·근로 18:00~21:30");
  expect(requests).toBe(1);
});

test("도우미 · Astra를 직접 요청한 경우만 같은 사진을 다시 읽고 시간 차이를 검토", async ({
  page,
}) => {
  await mockExamples(page);
  const photos: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/ai/drafts")) photos.push(r.postDataJSON().source.dataUrl);
  });
  await demo(page, true);
  const d = dialog(page);
  await click(d, "사진·문장으로 일정 추가");
  await click(d, "시간표 사진");
  await d.locator("input[type=file]").setInputFiles("docs/openai/examples/week-crop.png");
  await click(d, "이 부분만 읽기");
  await d.getByRole("checkbox", { name: "기존 일정 교체" }).check();
  const verified = d.getByRole("checkbox", { name: /요일과 시각/ });
  await verified.check();
  expect(photos).toHaveLength(1);
  await click(d, "Astra로 한 번 더 읽기");
  const diff = d.getByRole("region", { name: "시간표 대조" });
  await expect(diff).toContainText("목 근로 18:00~21:30");
  await expect(diff).toContainText("목 근로 18:00~22:00");
  await expect(diff).not.toContainText("수 수업");
  expect(photos).toEqual([photos[0], photos[0]]);
  await expect(verified).not.toBeChecked();
  await verified.check();
  await expect(button(d, "1학기 일정 반영")).toBeDisabled();
  await click(d, "Astra 결과로 교체");
  await expect(verified).not.toBeChecked();
  await verified.check();
  await click(d, "1학기 일정 반영");
  await expect(d).toContainText("알바·근로 18:00~22:00");
});

test("도우미 · 다른 방으로 이동한 후 늦은 답과 거절, 재검토", async ({ page }) => {
  let release: () => void = () => {};
  const latch = new Promise<void>((r) => {
    release = r;
  });
  let received = false;
  await page.route("**/api/ai/drafts", async (r) => {
    received = true;
    const id = r.request().postDataJSON().requestId;
    await latch;
    await r
      .fulfill({ json: { ...load("04-correction").expectedPreview, requestId: id } })
      .catch(() => {});
  });
  await demo(page, true);
  const d = dialog(page);
  await click(d, "방 보러 가기");
  await click(d, "예문 넣기 · 말 정정");
  await click(d, "답변 정리");
  await expect.poll(() => received).toBeTruthy();
  await field(d, "살펴볼 방").selectOption("rent/near");
  release();
  await expect(field(d, "현장에서 확인한 답변")).toHaveValue("");
  await expect(button(d, "이 방에 반영")).toHaveCount(0);
  await page.route("**/api/ai/drafts", (r) =>
    r.fulfill({ status: 422, json: { error: { code: "REFUSED", retryable: false } } }),
  );
  await click(d, "예문 넣기 · 말 정정");
  await click(d, "답변 정리");
  await expect(d).toContainText("초안을 만들 수 없어요");
  await mockExamples(page);
  await click(d, "답변 정리");
  await expect(d).toContainText("정정된 답변");
  await expect(d).toContainText("아직 반영 전");
  await click(d, "검토 취소");
  await click(d, "비교 화면으로 돌아가기");
  await expect(plan(page, "rent/near")).toContainText("600만 원");
});

test("도우미 · 권한 거부 후에도 직접 입력 가능하고 방을 바꾸면 통화가 닫힘", async ({ page }) => {
  await page.addInitScript(() => {
    let block = true;
    const stream = {
      getAudioTracks: () => [
        {
          addEventListener() {},
          stop() {
            document.body.dataset.mic = "off";
          },
        },
      ],
    };
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          if (block) {
            block = false;
            throw new DOMException("blocked", "NotAllowedError");
          }
          document.body.dataset.mic = "on";
          return stream;
        },
      },
    });
    class Simulated {
      dc = {
        readyState: "open",
        onmessage: undefined as ((e: { data: string }) => void) | undefined,
        send: (s: string) => {
          if (JSON.parse(s).type === "session.close") document.body.dataset.closed = "yes";
        },
        close() {},
      };
      close() {}
      addTrack() {}
      addTransceiver() {
        return { sender: { replaceTrack: async () => {} } };
      }
      createDataChannel() {
        return this.dc;
      }
      async createOffer() {
        return { sdp: "synthetic offer" };
      }
      async setLocalDescription() {}
      async setRemoteDescription() {
        this.dc.onmessage?.({ data: JSON.stringify({ type: "session.started" }) });
        this.dc.onmessage?.({
          data: JSON.stringify({
            type: "session.input_transcript.delta",
            delta: "인터넷 요금 포함",
          }),
        });
      }
    }
    Object.defineProperty(window, "RTCPeerConnection", { value: Simulated });
    Object.defineProperty(window, "RTCRtpSender", {
      value: { getCapabilities: () => ({ codecs: [] }) },
    });
  });
  let calls = 0;
  await page.route("**/api/ai/visits", (r) => {
    calls++;
    const body = r.request().postDataJSON();
    expect(body.mode).toBe("voice");
    return r.fulfill({
      status: 201,
      json: { requestId: body.requestId, answerSdp: "synthetic answer", maxSeconds: 180 },
    });
  });
  await demo(page, true);
  const d = dialog(page);
  await click(d, "방 보러 가기");
  const agree = d.getByRole("checkbox", { name: /음성 전송/ });
  await expect(button(d, "음성 안내 시작")).toBeDisabled();
  await agree.check();
  await click(d, "음성 안내 시작");
  await expect(d).toContainText("마이크를 열지 못했어요.");
  await expect(button(d, "관리비에 포함")).toBeEnabled();
  expect(calls).toBe(0);
  await agree.check();
  await click(d, "음성 안내 시작");
  await expect(d).toContainText("인터넷 요금 포함");
  await expect(button(d, "카메라 켜기")).toHaveCount(0);
  await field(d, "살펴볼 방").selectOption("rent/near");
  await expect(page.locator("body")).toHaveAttribute("data-closed", "yes");
  await expect(page.locator("body")).toHaveAttribute("data-mic", "off");
  expect(calls).toBe(1);
});

test("도우미 · 현장 창문은 호실별로, 왕복비는 확인 뒤 주간 합계에 반영", async ({ page }) => {
  await demo(page);
  const d = dialog(page);
  await click(d, "동네 추천");
  await d.getByRole("checkbox", { name: "열 수 있는 외부 창문 필수" }).check();
  await click(d, "내 비교에 조건 반영");
  await click(d, "방 보러 가기");
  await expect(d).toContainText("현장 확인 전");
  await click(d, "없거나 열 수 없음");
  await expect(button(d, "이 방에 창문 기록")).toBeDisabled();
  await d.getByRole("checkbox", { name: /입주할 호실의 창문을 직접 확인/ }).check();
  await click(d, "이 방에 창문 기록");
  await expect(d).toContainText("외부 창문 필수 · 미충족");
  await field(d, "살펴볼 방").selectOption("rent/near");
  await expect(d).toContainText("현장 확인 전");
  await field(d, "살펴볼 방").selectOption("rent/far");
  await click(d, "하루 왕복비");
  await fill(d, "내가 내는 하루 왕복비", "4000");
  await expect(d).toContainText("연간 왕복비 336,000원 → 448,000원");
  await expect(button(d, "왕복비 반영하고 한 주 보기")).toBeDisabled();
  const approved = d.getByRole("checkbox", { name: /한 사람의 하루 등하교/ });
  await approved.check();
  await fill(d, "내가 내는 하루 왕복비", "4500");
  await expect(approved).not.toBeChecked();
  await approved.check();
  await click(d, "왕복비 반영하고 한 주 보기");
  await expect(d).toContainText("등교 4일 · 18,000원");
  await click(d, "동네 추천");
  await expect(d.locator(".ai-area-list")).not.toContainText("고양동");
});
test("도우미 · 세션이 끝나면 연결만 갱신하고 초안 재요청은 직접 눌러야 한다", async ({ page }) => {
  let reads = 0;
  const used: string[] = [];
  await page.route("**/api/ai/capabilities", (r) =>
    r.fulfill({ json: flags.permitted, headers: { "X-JBU-CSRF": "grant-" + ++reads } }),
  );
  await page.route("**/api/ai/drafts", (r) => {
    used.push(r.request().headers()["x-jbu-csrf"]);
    if (used.length === 1)
      return r.fulfill({
        status: 401,
        json: { error: { code: "SESSION_REQUIRED", retryable: false } },
      });
    return r.fulfill({
      json: {
        ...load("01-search").expectedPreview,
        requestId: r.request().postDataJSON().requestId,
      },
    });
  });
  await page.goto("/");
  await expect(page.locator(".stats")).toContainText("1,721건");
  await click(page, "AI로 자취방 고르기");
  const d = dialog(page);
  await click(d, "예문 넣기 · 보증금 500만 원, 월세 50만 원");
  await click(d, "조건 읽기");
  await expect(d).toContainText("세션을 새로 확인");
  await expect.poll(() => reads).toBe(2);
  expect(used).toEqual(["grant-1"]);
  await click(d, "조건 읽기");
  await expect(d).toContainText("아직 적용 전");
  expect(used).toEqual(["grant-1", "grant-2"]);
});
test("도우미 · 작은 화면과 키보드 접근성", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await demo(page, true);
  const d = dialog(page);
  for (const name of ["내 한 주", "동네 추천", "우선 질문", "방 보러 가기"]) {
    await click(d, name);
    await checkWidth(page);
    const diff = await d.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(diff).toBeLessThanOrEqual(1);
    const violations = (await new AxeBuilder({ page }).include(".ai-tools").analyze()).violations;
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  }
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
});
