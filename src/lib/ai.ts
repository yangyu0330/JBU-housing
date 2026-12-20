import { z } from "zod";

const id = z.string().regex(/^[a-zA-Z0-9_-]{12,64}$/);
export const maxAiText = 800;
// JSON Schema counts Unicode code points. Check before trimming so a long
// padded value cannot cross the published limit and surrogate pairs stay intact.
export const tooLong = (s: string) => s.length > maxAiText * 2 || Array.from(s).length > maxAiText;
const text = z.strictObject({
  kind: z.literal("text"),
  text: z
    .string()
    .regex(/\S/u)
    .refine((s) => !tooLong(s))
    .transform((s) => s.trim()),
});
const image = z.strictObject({
  kind: z.literal("image"),
  check: z.literal("independent").optional(),
  dataUrl: z
    .string()
    .max(1_398_130)
    .regex(/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/),
});
export const focusLabels = {
  internet: "인터넷 요금",
  desk: "책상 제공",
  bills: "월 관리비",
  window: "창문",
  travel: "하루 왕복비",
} as const;
export type Focus = keyof typeof focusLabels;
const focus = z.enum(["internet", "desk", "bills", "window", "travel"]);
export const ambiguity = {
  internet: "includedOrExtra",
  desk: "providedOrOwned",
  bills: "fullCost",
  window: "availability",
  travel: "fareBasis",
} as const;
export const questions: Record<Focus, string> = {
  internet: "인터넷 요금은 관리비에 포함되나요, 별도로 매달 내야 하나요?",
  desk: "방에 보이는 책상은 입주 후에도 사용할 수 있나요?",
  bills: "이 방 전체에 매달 내는 관리비 총액과 포함 항목은 어떻게 되나요?",
  window: "제가 계약할 방에 직접 열 수 있는 외부 창문이 있나요?",
  travel: "하루 등하교 왕복 교통비는 얼마인가요?",
};
export const draftRequest = z.discriminatedUnion("task", [
  z.strictObject({ requestId: id, task: z.literal("search"), source: text }),
  z.strictObject({
    requestId: id,
    task: z.literal("week"),
    source: z.discriminatedUnion("kind", [text, image]),
  }),
  z.strictObject({
    requestId: id,
    task: z.literal("ask"),
    focus,
    ambiguity: z.enum([
      "includedOrExtra",
      "providedOrOwned",
      "fullCost",
      "availability",
      "fareBasis",
    ]),
  }),
  z.strictObject({ requestId: id, task: z.literal("answer"), focus, source: text }),
]);
export type DraftRequest = z.infer<typeof draftRequest>;
export type DraftPayload = {
  [K in DraftRequest["task"]]: Omit<Extract<DraftRequest, { task: K }>, "requestId">;
}[DraftRequest["task"]];

const amount = z.int().nullable();
const preference = z.enum(["required", "preferred", "irrelevant", "unknown"]);
const issue = z.enum([
  "none",
  "unit",
  "scope",
  "conflict",
  "unclear",
  "wrongTarget",
  "outside",
  "notVisible",
  "time",
]);
const evidence = z.strictObject({
  field: z.enum(["deposit", "rent", "doorMinutes", "window", "restMinutes"]),
  excerpt: z.string(),
});
export const aiShapes = {
  search: z.strictObject({
    depositKrw: amount,
    rentKrw: amount,
    basis: z.enum(["rentOnly", "rentAndFees", "unknown"]),
    doorMinutes: amount,
    doorPriority: preference,
    window: preference,
    restMinutes: amount,
    restPriority: preference,
    issue,
    evidence: z.array(evidence),
  }),
  week: z.strictObject({
    blocks: z.array(
      z.strictObject({
        kind: z.enum(["class", "shift", "other", "unknown"]),
        weekday: amount,
        startMin: amount,
        endMin: amount,
        nextDay: z.boolean().nullable(),
        evidence: z.string(),
      }),
    ),
    issue,
  }),
  ask: z.strictObject({ field: focus, question: z.string() }),
  answer: z.strictObject({
    field: focus,
    claim: z.enum(["included", "separate", "provided", "absent", "priced", "present", "unknown"]),
    amountKrw: amount,
    frequency: z.enum(["month", "once", "roundTrip", "unknown"]),
    scope: z.enum(["room", "person", "unknown"]),
    issue,
    excerpt: z.string().nullable(),
    correction: z.boolean(),
  }),
};
export type SearchFields = z.infer<typeof aiShapes.search>;
export type WeekBlock = z.infer<typeof aiShapes.week>["blocks"][number];
export type AnswerFields = z.infer<typeof aiShapes.answer>;
function previewFor<K extends DraftRequest["task"]>(k: K) {
  return z.strictObject({
    requestId: id,
    task: z.literal(k),
    status: z.literal("review"),
    draft: aiShapes[k],
  });
}
export const aiPreview = z.discriminatedUnion("task", [
  previewFor("search"),
  previewFor("week"),
  previewFor("ask"),
  previewFor("answer"),
]);
export type AiPreview = z.infer<typeof aiPreview>;
export const aiFlags = z.strictObject({
  text: z.boolean(),
  image: z.boolean(),
  liveVoice: z.boolean(),
  liveCamera: z.boolean(),
  maxVisitSeconds: z.int().min(0).max(180),
});
export const disabledAi = {
  text: false,
  image: false,
  liveVoice: false,
  liveCamera: false,
  maxVisitSeconds: 0,
};
export const visitRequest = z.strictObject({
  requestId: id,
  mode: z.enum(["voice", "cameraReady"]),
  focus,
  offerSdp: z.string().min(1).max(60_000),
});
export type VisitRequest = z.infer<typeof visitRequest>;
export const visitStop = z.strictObject({ requestId: id });
export const visitAnswer = z.strictObject({
  requestId: id,
  answerSdp: z.string().min(1).max(60_000),
  maxSeconds: z.int().min(1).max(180),
});

// Normalize full-width digits, invisible separators and common copied dashes
// before checking. This is a preflight guard, not a claim of anonymization.
const personalPatterns = [
  /https?:\/\/|www\.|[\w.+-]+@[\w.-]+|sk-(?:proj-)?[A-Za-z0-9_-]{20,}/i,
  /(?:^|\D)(?:\+?82[-. ]?(?:\(0\)[-. ]?)?|0)(?:1[016789]|2|[3-6][1-5])(?:[-. ]*\d){7,8}(?!\d)/u,
  /\d{6}[- ]?[1-8]\d{6}|(?:학\s*번|학생\s*(?:번호|ID)|주민\s*번호)(?:은|이|은요|는)?\s*[:：#-]?\s*\d(?:[- ]?\d){5,12}/iu,
  /[가-힣\d]+(?:대로|로|길)\s*\d+(?:-\d+)?\s*(?:번길|번지|동|호|에서|까지|으로|입니다|이에요|에요|근처|[,.](?!\d)|$)/u,
  /[가-힣]{1,10}(?:동|읍|면|리)\s+(?:산\s*)?\d{1,5}(?:-\d{1,5}|번지)|\d{1,4}\s*동\s*\d{1,5}\s*호/u,
];
export function hasPrivateText(value: string) {
  const normalized = value
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u2060\ufeff]/gu, "")
    .replace(/[‐‑‒–—―−]/gu, "-");
  return personalPatterns.some((rule) => rule.test(normalized));
}
export const errorMessages = {
  INVALID_INPUT: "입력을 확인해 주세요. 학번·연락처·상세 주소·링크는 빼 주세요.",
  REQUEST_TIMEOUT: "전송이 지연돼 요청을 중단했어요. 연결 상태와 자료 크기를 확인해 주세요.",
  SESSION_REQUIRED: "세션을 새로 확인하고 있어요. 쿠키를 허용한 뒤 다시 눌러 주세요.",
  FORBIDDEN: "이 주소에서는 AI 연결이 허용되지 않아요. 직접 입력할 수 있어요.",
  DUPLICATE_REQUEST: "이미 처리한 요청이에요. 다시 확인해 주세요.",
  TOO_LARGE: "자료가 너무 커요. 시간표에서 필요한 부분만 잘라 주세요.",
  UNSUPPORTED_MEDIA: "PNG나 JPEG 시간표 사진을 사용해 주세요.",
  MEDIA_UNSUPPORTED: "이 기기에서는 이 연결을 사용할 수 없어요. 음성만 쓰거나 직접 입력해 주세요.",
  REFUSED: "이 자료에서 초안을 만들 수 없어요. 직접 확인해 주세요.",
  NO_EVIDENCE: "입력한 내용에서 근거를 확인하기 어려워요. 대상과 금액을 분명하게 적어 주세요.",
  NEEDS_REVIEW: "조건이 모호해요. 금액 단위와 청구 대상을 확인한 뒤 다시 적어 주세요.",
  RATE_LIMITED: "요청이 많아요. 잠시 뒤에 다시 시도하거나 직접 입력해 주세요.",
  BUDGET_REACHED: "이번 시간의 사용 한도에 도달했어요. 직접 입력할 수 있어요.",
  UPSTREAM_INVALID: "응답을 확인할 수 없어 반영하지 않았어요. 직접 입력할 수 있어요.",
  INCOMPLETE: "답변이 도중에 끊겼어요. 짧게 나눠서 다시 시도해 주세요.",
  NOT_CONFIGURED: "현재 AI가 연결되지 않았어요. 직접 입력할 수 있어요.",
  UNAVAILABLE: "지금은 AI 연결이 어려워요. 직접 입력할 수 있어요.",
  UPSTREAM_TIMEOUT: "응답을 기다리다 중단했어요. 잠시 뒤에 다시 시도해 주세요.",
} as const;
export type AiErrorCode = keyof typeof errorMessages;
