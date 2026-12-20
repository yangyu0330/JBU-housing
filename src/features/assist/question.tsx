import { useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Lightbulb, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Fold, Numeric, validate } from "@/components/ui/fields";
import { ambiguity, focusLabels, questions, type Focus } from "@/lib/ai";
import { shortWon, won } from "@/lib/format";
import { roomLabel } from "../compare/model";
import { RoomSwitch, type Tools } from "./shared";
import { askFirst, editableVisit, visitDefaults, type VisitCosts } from "./visit-math";
import { useDraft } from "./use-ai";
import { Visit } from "./visit";

export type Estimate = ReturnType<typeof askFirst>;
type Evaluation = { plan?: Estimate; issue?: string };

function compareText(min: number, max: number) {
  if (min === 0 && max === 0) return "연간 비용이 같아요.";
  if (min > 0) return "기준 방이 " + (min === max ? "" : "최소 ") + won(min) + " 저렴해요.";
  if (max < 0) return "확인할 방이 " + (min === max ? "" : "최소 ") + won(-max) + " 저렴해요.";
  if (min === 0) return "기준 방이 더 저렴하거나 같아요.";
  if (max === 0) return "확인할 방이 더 저렴하거나 같아요.";
  return "답에 따라 더 저렴한 방이 달라져요.";
}
export function Range({ p }: { p: Estimate }) {
  const fixed = p.low === p.high;
  const value = (x: number) => shortWon(x);
  return (
    <div className="ai-compare">
      <small>
        {fixed ? "두 방의 연간 비용" : "선택한 가정에서의 연간 비용 범위"} · 반환 보증금 제외
      </small>
      <div>
        <span>기준 방</span>
        <strong>{value(p.reference)}</strong>
      </div>
      <div>
        <span>확인할 방</span>
        <strong>
          {value(p.low)}
          {!fixed && " ~ " + value(p.high)}
        </strong>
      </div>
      <p>{compareText(p.min, p.max)}</p>
    </div>
  );
}

function Ask({ focus, tools: t }: { focus: Focus; tools: Tools }) {
  const ai = useDraft(t.access);
  const [generated, set] = useState<string>();
  const sentence = generated ?? questions[focus];
  return (
    <div className="ai-lead substack">
      <small className="icon-text">
        <Lightbulb />
        먼저 확인할 것 · {focusLabels[focus]}
      </small>
      {generated && <small>AI가 다듬은 질문</small>}
      <h3>{sentence}</h3>
      {t.access.flags.text && (
        <small>다듬기 버튼을 누르면 질문 주제와 확인할 항목만 OpenAI에 보내요.</small>
      )}
      {t.access.flags.text && (
        <Button
          variant="outline"
          size="sm"
          disabled={ai.busy}
          onClick={async () => {
            const res = await ai.request({ task: "ask", focus, ambiguity: ambiguity[focus] });
            if (res?.task === "ask") set(res.draft.question);
          }}
        >
          <Sparkles />
          {ai.busy ? "다듬는 중…" : "AI로 공손하게 바꾸기"}
        </Button>
      )}
      {ai.error && (
        <small role="alert" className="error">
          {ai.error}
        </small>
      )}
      <Button onClick={() => t.go("visit", focus, sentence)}>
        이 질문 들고 방 보러 가기
        <ArrowRight />
      </Button>
    </div>
  );
}
export function evaluate(t: Tools, c: VisitCosts): Evaluation {
  const { target, reference } = t;
  if (!target || !reference)
    return { issue: "서로 다른 두 자취 계획을 고르면 답에 따른 비용 차이를 볼 수 있어요." };
  try {
    return { plan: askFirst(t.w, t.filtered, t.scenario, target.room.id, reference.planId, c) };
  } catch (e) {
    return { issue: e instanceof Error ? e.message : "조건을 확인해 주세요." };
  }
}

function Breakdown({ plan }: { plan: Estimate }) {
  const fixed = plan.rows.length === 1;
  return (
    <div className="substack">
      <strong>{fixed ? "확인한 금액으로 계산한 결과" : "가정을 바꿔 본 결과"}</strong>
      <div className="ai-corners">
        {plan.rows.map((r) => {
          const diff = r.target - r.reference;
          return (
            <div key={r.internet + "-" + r.desk}>
              <span>
                인터넷 {r.internet ? "월 " + shortWon(r.internet) : "추가 없음"} · 책상{" "}
                {r.desk ? shortWon(r.desk) : "구매 안 함"}
              </span>
              <strong className={diff > 0 ? "ai-amber" : "accent"}>
                {diff === 0
                  ? "동일"
                  : (diff > 0 ? "기준 방" : "확인할 방") + "이 " + won(Math.abs(diff)) + " 저렴"}
              </strong>
            </div>
          );
        })}
      </div>
      {plan.choices.some((x) => x.key === "internet") &&
        plan.rows
          .filter((x) => x.internet === 0)
          .map((row) => {
            const margin = row.reference - row.target;
            if (margin < 0) return null;
            return (
              <small key={row.desk}>
                책상 {row.desk ? shortWon(row.desk) + " 지출 시" : "구매를 안 하면"} · 인터넷이 월{" "}
                {won(Math.floor(margin / 12))} 이하면 이 방이 더 비싸지 않아요.
              </small>
            );
          })}
      {!!plan.question && (
        <Fold title="이걸 먼저 묻는 이유">
          <div className="substack">
            <p>답을 모른 채 손해가 더 작은 쪽을 골라도 최대 {won(plan.risk)}을 더 낼 수 있어요.</p>
            {plan.choices.map((x) => (
              <p key={x.key}>
                {focusLabels[x.key]}부터 확인하면 최대 {won(x.after)}이 남아요.
              </p>
            ))}
            <small>
              두 금액 중 하나로 답을 얻는다는 가정이에요. 각 답을 들은 뒤 더 유리한 선택을 해도 남을
              수 있는 가장 큰 비용 차이를 비교해요. 실제 답이 다르면 새 금액으로 다시 계산해요.
            </small>
          </div>
        </Fold>
      )}
    </div>
  );
}

export function CompareVisit({
  tools: t,
  page,
  focus,
}: {
  tools: Tools;
  page: "question" | "visit";
  focus?: Focus;
}) {
  const { target, reference, w } = t;
  const init = target
    ? visitDefaults(w, target.room)
    : { base: null, internet: null, desk: null, internetOption: null, deskOption: null };
  const [costs, set] = useState<VisitCosts>(init);
  const [reset, resetEditor] = useState(0);
  const form = useRef<HTMLDivElement>(null);
  const canEdit = target && editableVisit(w, target.room);
  const { plan, issue } = useMemo<Evaluation>(
    () => (canEdit ? evaluate(t, costs) : {}),
    [t, costs, canEdit],
  );
  const first: Focus | undefined = costs.base === null ? "bills" : (plan?.question ?? undefined);
  if (page === "visit")
    return (
      <Visit
        tools={t}
        costs={costs}
        initial={
          focus ??
          (target &&
          w.study?.preferences?.window === "required" &&
          w.study.windows?.[target.room.id] === undefined
            ? "window"
            : undefined) ??
          first ??
          (costs.internet === null ? "internet" : costs.desk === null ? "desk" : "window")
        }
      />
    );
  if (!target || !reference)
    return (
      <div className="ai-stack">
        <p className="note">
          서로 다른 자취방 두 개를 저장하고 등교일을 입력하면 먼저 물을 항목을 찾아요. 한 방만
          있어도 현장 안내를 쓸 수 있어요.
        </p>
        <Button onClick={() => t.go("visit")}>현장 확인으로 이동</Button>
        <Button variant="outline" onClick={() => t.go("areas")}>
          동네에서 방 찾기
        </Button>
      </div>
    );
  return (
    <div className="ai-stack">
      <div>
        <h3>어떤 답이 선택을 바꿀까요?</h3>
        <p className="muted">
          연간 비용을 기준으로 두 방만 비교해요. 통학 시간은 ‘내 한 주’에서 함께 보세요.
        </p>
      </div>
      <RoomSwitch tools={t} other />
      {canEdit && first ? (
        <Ask focus={first} key={first} tools={t} />
      ) : (
        plan && (
          <div className="ai-lead substack">
            <strong className="icon-text">
              <Check />
              {plan.rows.length === 1
                ? "확인한 항목을 반영했어요."
                : "비용 순서를 바꿀 질문은 더 없어요."}
            </strong>
            {plan.rows.length > 1 && (
              <p>
                지금 입력한 가정에서의 결과예요. 금액을 확인하기 전에는 연간 합계를 확정하지 않아요.
              </p>
            )}
          </div>
        )
      )}
      {plan && (
        <>
          <Range p={plan} />
          <Breakdown plan={plan} />
        </>
      )}
      {issue && (
        <p role="status" className="note">
          {issue}
        </p>
      )}
      {canEdit ? (
        <div className="ai-surface substack" ref={form}>
          <strong>
            {roomLabel(target.room, t.data?.areas ?? [], t.w.input.rent.choices)} · 비교할 두 가지
            답
          </strong>
          <p>
            인터넷은 추가 요금이 없을 때와 매달 별도일 때, 책상은 사지 않을 때와 한 번 살 때를
            비교해요.
          </p>
          <div className="ai-two" key={reset}>
            {costs.internet === null ? (
              <Numeric
                label="가정할 인터넷 월 추가액"
                value={costs.internetOption}
                min={1}
                clearOnError
                max={1000000000}
                onValue={(internetOption) => set({ ...costs, internetOption })}
              />
            ) : (
              <p>인터넷 월 추가 {won(costs.internet)}</p>
            )}
            {costs.desk === null ? (
              <Numeric
                label="가정할 책상 구매액"
                value={costs.deskOption}
                min={1}
                clearOnError
                max={1000000000}
                onValue={(deskOption) => set({ ...costs, deskOption })}
              />
            ) : (
              <p>책상 구매 {won(costs.desk)}</p>
            )}
          </div>
          <small>
            기본 관리비 {won(costs.base)} · 가정 금액은 비교에만 쓰며 실제 청구액으로 넣지 않아요.
          </small>
          {(costs.internet === null || costs.desk === null) && (
            <div className="actions">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  set({ ...costs, internetOption: 20000, deskOption: 60000 });
                  resetEditor((v) => v + 1);
                }}
              >
                예시 2만 원 · 6만 원
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (validate(form.current))
                    t.go("visit", first ?? (costs.internet === null ? "internet" : "desk"));
                }}
              >
                직접 답 확인
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="warn substack">
          <p>
            이 방은 계약기간, 분담, 대출 또는 별도 비용 때문에 간편 비교가 어려워요. 계약 수정에서
            상세 금액을 확인해 주세요.
          </p>
          <Button variant="outline" onClick={() => t.editRoom(target.room)}>
            {roomLabel(target.room, t.data?.areas ?? [], w.input.rent.choices)} 계약 수정
          </Button>
        </div>
      )}
      <div className="actions">
        <Button variant="outline" onClick={() => t.go("week")}>
          한 주 다시 보기
        </Button>
        <Button variant="outline" onClick={() => t.go("visit")}>
          다른 항목 확인
        </Button>
      </div>
    </div>
  );
}
