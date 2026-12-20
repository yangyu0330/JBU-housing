import { useRef, useState } from "react";
import { Check, PenLine } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Numeric, validate } from "@/components/ui/fields";
import {
  focusLabels,
  questions,
  errorMessages,
  hasPrivateText,
  type Focus,
  type AnswerFields,
} from "@/lib/ai";
import { shortWon, won } from "@/lib/format";
import { roomLabel } from "../compare/model";
import { WindowCheck, FareCheck } from "./site-checks";
import { LivePanel } from "./live-panel";
import { useDraft } from "./use-ai";
import { Prompt, RoomSwitch, type Tools } from "./shared";
import { comparisonFor } from "./state";
import { costPatch, editableVisit, updateCosts, type VisitCosts } from "./visit-math";

const hints: Record<Focus, string> = {
  internet: "공유기가 보여도 관리비 포함 여부와 별도 월 요금을 물어보세요.",
  desk: "입주 후에도 무료로 쓸 수 있는지 확인하세요. 월 대여료가 있으면 방 수정에서 월별 비용으로 입력하세요.",
  bills: "공용 관리비와 인터넷·수도·난방 등 개별 비용을 구분해 주세요.",
  window: "창을 직접 열 수 있는지 확인하고 실제 계약할 호실과 같은지 물어보세요.",
  travel: "수업이 끝나는 날과 아르바이트가 끝나는 날의 귀가 방법을 따로 확인하세요.",
};
const examples: Record<Focus, string> = {
  internet: "인터넷이 월 2만 원… 아니 그건 주차비예요. 인터넷은 관리비에 포함돼요.",
  desk: "책상은 제가 한 번에 6만 원 주고 사야 해요.",
  bills: "이 방 전체의 기본 관리비는 월 4만 원입니다.",
  window: "제가 계약할 방은 창문이 있어요.",
  travel: "하루 왕복 교통비는 3천 원이에요.",
};

export function previewCost(t: Tools, costs: VisitCosts) {
  if (!t.target) return;
  const { room, planId } = t.target;
  const next = updateCosts(t.w, room.id, costs);
  const result = comparisonFor(next, t.filtered, t.scenario);
  const row = result.rows.find((r) => r.id === planId);
  if (!row)
    throw Error("이 방은 현재 비교 조건에서 제외돼요. 거래와 검색 조건을 다시 확인해 주세요.");
  return { next, row };
}
function changeText(c: VisitCosts, d: VisitCosts, focus: Focus) {
  const key = focus === "bills" ? "base" : focus === "desk" ? "desk" : "internet";
  return (
    (focus === "desk" ? "책상 일회 지출" : focus === "bills" ? "기본 관리비" : "월 인터넷 추가액") +
    " " +
    won(c[key]) +
    " → " +
    won(d[key])
  );
}
function Verification({
  tools: t,
  focus,
  costs,
}: {
  tools: Tools;
  focus: Focus;
  costs: VisitCosts;
}) {
  const [raw, set] = useState("");
  const [revision, renew] = useState(0);
  const ai = useDraft(t.access);
  const [evidence, answer] = useState<AnswerFields>();
  const [patch, review] = useState<Partial<VisitCosts>>();
  const [value, setValue] = useState<number | null>(null);
  const [manual, editing] = useState(false);
  const [problem, warn] = useState("");
  const [checked, accept] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const target = t.target,
    room = target?.room;
  const costItem = focus !== "travel" && focus !== "window";
  const usable = room && editableVisit(t.w, room) && costItem;
  const current = t.comparison?.rows.find((x) => x.id === target?.planId);
  function reset() {
    renew((n) => n + 1);
    ai.cancel();
    answer(undefined);
    review(undefined);
    editing(false);
    accept(false);
    warn("");
    setValue(null);
  }
  function copy(value: string) {
    reset();
    set(value);
  }
  async function parse() {
    reset();
    if (hasPrivateText(raw)) return warn(errorMessages.INVALID_INPUT);
    const res = await ai.request({ task: "answer", focus, source: { kind: "text", text: raw } });
    if (res?.task !== "answer") return;
    answer(res.draft);
    const patch = costPatch(focus, res.draft);
    if (patch && usable) review(patch);
    else if (costItem && usable)
      warn(
        "금액이나 청구 범위가 분명하지 않아 자동으로 채우지 않았어요. 확인한 조건을 아래에서 직접 고르세요.",
      );
  }
  function prepare(price: number) {
    reset();
    review(
      focus === "internet"
        ? { internet: price }
        : focus === "desk"
          ? { desk: price }
          : { base: price },
    );
  }
  const pending = { ...costs, ...patch };
  let tested: ReturnType<typeof previewCost>,
    error = "";
  if (patch && usable)
    try {
      tested = previewCost(t, pending);
    } catch (e) {
      error = e instanceof Error ? e.message : "방 조건을 먼저 확인해 주세요.";
    }
  const reflected = tested?.next.input.rent.choices.find((r) => r.id === room?.id);
  const bills = reflected?.monthlyBillsKrw === undefined ? pending.base : reflected.monthlyBillsKrw;
  const scope = room ? tested?.next.study?.visits?.[room.id] : undefined;
  return (
    <div className="ai-stack">
      <div className="ai-lead substack">
        <small className="ai-kicker">이번 확인 항목 · {focusLabels[focus]}</small>
        <h3>{t.phrasing?.focus === focus ? t.phrasing.sentence : questions[focus]}</h3>
        <p>{hints[focus]}</p>
      </div>
      <LivePanel access={t.access} focus={focus} copy={copy} />
      {t.access.flags.text && (
        <>
          <Prompt
            label="현장에서 확인한 답변"
            value={raw}
            change={copy}
            submit={parse}
            action="답변 정리"
            placeholder={examples[focus]}
            busy={ai.busy}
            error={ai.error}
          />
          <div className="segmented">
            <Button size="sm" variant="outline" onClick={() => copy(examples[focus])}>
              예문 넣기{focus === "internet" ? " · 말 정정" : ""}
            </Button>
            {focus === "internet" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => copy("이 방 전체에 인터넷 이용료가 월 2만 원 별도예요.")}
              >
                예문 · 별도 요금
              </Button>
            )}
          </div>
        </>
      )}
      {evidence && (
        <div className="ai-review">
          <strong>AI가 읽은 근거{evidence.correction ? " · 정정된 답변" : ""}</strong>
          <p>{evidence.excerpt}</p>
          <small>
            답변의 실제 대상과 단위를 확인해 주세요. 영상 속 물건만으로 비용을 정하지 않아요.
          </small>
        </div>
      )}
      {problem && (
        <p role="alert" className="warn">
          {problem}
        </p>
      )}
      {!ai.busy && focus === "window" && <WindowCheck key={revision} tools={t} />}
      {!ai.busy && focus === "travel" && <FareCheck key={revision} tools={t} evidence={evidence} />}
      {room && costItem && !usable && (
        <p className="note">
          계약이 바뀌었거나 기존 비용과 겹칠 수 있어요. 방 수정에서 인터넷을 뺀 기본 관리비와 비용
          내역을 확인하세요.
        </p>
      )}
      {!room && (
        <small>
          현장 안내를 먼저 써도 돼요. 계산에 반영하려면 자취방을 저장하고 비교 결과에서 열어 주세요.
        </small>
      )}
      {usable && !patch && (
        <div className="ai-surface substack" ref={form}>
          <strong className="icon-text">
            <PenLine />
            확인한 조건 직접 입력
          </strong>
          <div className="segmented">
            {focus !== "bills" && (
              <Button variant="outline" onClick={() => prepare(0)}>
                {focus === "internet" ? "관리비에 포함" : "제공 또는 구매 안 함"}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                reset();
                editing(true);
              }}
            >
              {focus === "internet"
                ? "월 별도 요금"
                : focus === "desk"
                  ? "직접 구매"
                  : "기본 관리비 입력"}
            </Button>
          </div>
          {manual && (
            <>
              <Numeric
                value={value}
                label={
                  focus === "desk"
                    ? "내가 살 책상 가격 · 한 번"
                    : focus === "bills"
                      ? "방 전체 월 관리비 · 인터넷 별도분 제외"
                      : "방 전체 인터넷 월 추가액"
                }
                required
                max={1000000000}
                clearOnError
                onValue={setValue}
              />
              <Button
                disabled={value === null}
                onClick={() => {
                  if (value !== null && validate(form.current)) prepare(value);
                }}
              >
                반영 전 확인
              </Button>
            </>
          )}
          <small>모르면 입력하지 마세요. 기존 금액은 그대로 남아요.</small>
        </div>
      )}
      {room && usable && patch && (
        <div className="ai-review">
          <strong>
            {roomLabel(room, t.data?.areas ?? [], t.w.input.rent.choices)} · 아직 반영 전
          </strong>
          <p>{changeText(costs, pending, focus)}</p>
          <p>
            관리비 합계 {won(bills)}
            {scope?.trackDesk ? " · 일회성 책상 비용 " + won(pending.desk) : ""}
          </p>
          {tested && (
            <>
              <p>
                연간 합계 {shortWon(current?.annualKrw ?? null)} → {shortWon(tested.row.annualKrw)}
              </p>
              {tested.row.annualKrw === null && (
                <small>
                  남은 금액은 0원으로 잡지 않아요. {pending.base === null ? "기본 관리비 " : ""}
                  {scope?.trackInternet && pending.internet === null ? "인터넷 " : ""}
                  {scope?.trackDesk && pending.desk === null ? "책상 " : ""}등 미확인 항목을
                  입력하면 연간 합계가 나와요.
                </small>
              )}
              <CheckField checked={checked} onCheck={accept}>
                {focus === "desk"
                  ? pending.desk === 0
                    ? "구매 비용과 대여료 등 책상에 추가로 드는 비용이 없음을 확인했어요."
                    : "내가 한 번 지출할 책상 가격을 확인했어요."
                  : "이 방 전체의 월 요금이고 기존 비용과 겹치지 않음을 확인했어요."}
              </CheckField>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="actions">
            <Button variant="outline" onClick={reset}>
              검토 취소
            </Button>
            {tested && (
              <Button
                disabled={!checked}
                onClick={() => {
                  if (!checked || !tested) return;
                  accept(false);
                  t.commit(
                    tested.next,
                    changeText(costs, pending, focus) + " 반영됨",
                    t.reference ? "question" : "visit",
                  );
                }}
              >
                <Check />이 방에 반영
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
export function Visit({
  tools: t,
  costs,
  initial,
}: {
  tools: Tools;
  costs: VisitCosts;
  initial: Focus;
}) {
  const [focus, select] = useState(initial);
  return (
    <div className="ai-stack">
      <RoomSwitch tools={t} />
      <div role="group" aria-label="현장 확인 항목" className="segmented">
        {(Object.keys(focusLabels) as Focus[]).map((k) => (
          <Toggle key={k} pressed={focus === k} size="sm" onClick={() => select(k)}>
            {focusLabels[k]}
          </Toggle>
        ))}
      </div>
      <Verification key={focus} tools={t} focus={focus} costs={costs} />
      <small>
        다른 방·항목으로 이동하면 통화가 종료되고 검토 중인 답은 지워져요. 새로고침하면 비교 조건도
        사라져요.
      </small>
      {t.reference && (
        <Button variant="outline" onClick={() => t.go("question")}>
          질문과 비용 다시 보기
        </Button>
      )}
    </div>
  );
}
