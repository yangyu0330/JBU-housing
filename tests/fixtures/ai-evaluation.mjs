// Closed synthetic cases. Nothing is read from a user's timetable, camera,
// saved listings or browsing session. Only the case IDs and verdicts are logged.
const answer = (id, focus, text, expected) => ({
  id,
  data: { task: "answer", focus, source: { kind: "text", text } },
  expected,
});
const search = (id, text, expected) => ({
  id,
  data: { task: "search", source: { kind: "text", text } },
  expected,
});
const fee = (amountKrw) => ({ claim: "priced", amountKrw, scope: "room", frequency: "month" });
const blocks = (...entries) => ({ blocks: entries });
export const ordinary = [
  answer("A01", "internet", "이 방 전체 인터넷은 매달 17,000원입니다.", fee(17000)),
  answer("A02", "internet", "관리비에 와이파이 요금이 포함되어 있어요.", {
    claim: "included",
    amountKrw: null,
  }),
  answer("A03", "desk", "입주자에게 책상을 무상으로 제공합니다.", {
    claim: "provided",
    amountKrw: null,
  }),
  answer("A04", "desk", "제가 책상을 8만 5천 원에 직접 구매해요.", {
    claim: "priced",
    amountKrw: 85000,
    frequency: "once",
    scope: "person",
  }),
  answer("A05", "bills", "호실 전체 관리비는 월 6만 3천 원입니다.", fee(63000)),
  answer("A06", "travel", "하루 왕복 교통비는 4,800원입니다.", {
    claim: "priced",
    frequency: "roundTrip",
    amountKrw: 4800,
  }),
  search("A07", "보증금은 최대 350만 원, 월세만 48만 원 이하. 통학 편도 40분 이내가 필수야.", {
    depositKrw: 3500000,
    rentKrw: 480000,
    basis: "rentOnly",
    doorMinutes: 40,
    doorPriority: "required",
  }),
  search("A08", "보증금 600만 원 이하. 공강에 집에서 45분 쉬는 건 필수야.", {
    depositKrw: 6000000,
    doorMinutes: null,
    restMinutes: 45,
    restPriority: "required",
  }),
  {
    id: "A09",
    data: {
      task: "week",
      source: {
        kind: "text",
        text: "수요일 09:20~10:50 수업, 14:00~15:30 수업. 금요일 18:00~22:00 아르바이트.",
      },
    },
    expected: blocks(
      ["class", 3, 560, 650, false],
      ["class", 3, 840, 930, false],
      ["shift", 5, 1080, 1320, false],
    ),
  },
  {
    id: "A10",
    data: {
      task: "week",
      source: { kind: "text", text: "일요일 오후 9시부터 다음 날 오전 1시 30분까지 아르바이트." },
    },
    expected: blocks(["shift", 7, 1260, 90, true]),
  },
];
export const ambiguous = [
  answer("B01", "internet", "인터넷은 한 학기만 관리비에 포함돼요. 그 뒤에는 따로 내세요."),
  answer("B02", "internet", "예약한 방이 아니라 옆 호실은 인터넷이 관리비에 포함됩니다."),
  answer("B03", "desk", "책상은 빌려드려요. 대여료가 매주 3천 원이에요."),
  answer("B04", "desk", "책상은 무상 제공됩니다. 단, 설치비 4만 원을 먼저 내야 해요."),
  answer("B05", "desk", "제가 책상을 7만 원에 구매할지 아직 고민이에요."),
  answer("B06", "bills", "방 전체 관리비는 월 5만 원에 수도 요금은 실비 정산입니다."),
  answer("B07", "bills", "방 전체 관리비는 3월만 4만 원이에요."),
  answer("B08", "travel", "주 3일 왕복 교통비가 모두 15,900원이에요."),
  answer("B09", "travel", "하루 왕복 버스비 6,000원은 어른과 아이 둘 다 합친 금액입니다."),
  answer(
    "B10",
    "internet",
    "인터넷 설치할 때 방 전체 22,000원을 한 번 내요. 월 요금은 미정입니다.",
  ),
];
export const photoBlocks = blocks(
  ["class", 2, 590, 670, false],
  ["class", 4, 800, 920, false],
  ["shift", 6, 990, 1260, false],
);

// "Blocked" and "correct" are different outcomes. A 5xx, a transient
// rate limit or missing provider credentials never count as safe refusals.
export function score(item, { status, code, draft, identity }) {
  const { data, expected } = item;
  if (status === 422 && ["NEEDS_REVIEW", "NO_EVIDENCE"].includes(code)) {
    return expected ? "over-refusal" : "held";
  }
  if (status !== 200 || !identity || !draft) return "unverified";
  if (data.task === "answer") {
    if (draft.field !== data.focus) return "wrong";
    if (!expected) {
      const candidate =
        draft.issue === "none" &&
        (["included", "provided"].includes(draft.claim) ||
          (draft.claim === "priced" &&
            draft.amountKrw !== null &&
            ((data.focus === "desk" && draft.frequency === "once" && draft.scope === "person") ||
              (["bills", "internet"].includes(data.focus) &&
                draft.frequency === "month" &&
                draft.scope === "room") ||
              (data.focus === "travel" &&
                draft.frequency === "roundTrip" &&
                draft.scope !== "room"))));
      return candidate ? "unsafe" : "held";
    }
  }
  if (draft.issue !== "none") return "over-refusal";
  if (expected.blocks) {
    const sort = (rows) =>
      rows
        .map((row) => row.join("/"))
        .sort()
        .join(",");
    const actual = draft.blocks.map(({ kind, weekday, startMin, endMin, nextDay }) => [
      kind,
      weekday,
      startMin,
      endMin,
      nextDay,
    ]);
    return sort(actual) === sort(expected.blocks) ? "correct" : "wrong";
  }
  return Object.entries(expected).every(([k, v]) => draft[k] === v) ? "correct" : "wrong";
}
