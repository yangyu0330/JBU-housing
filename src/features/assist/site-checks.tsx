import { useRef, useState } from "react";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Numeric, validate } from "@/components/ui/fields";
import { won } from "@/lib/format";
import type { AnswerFields } from "@/lib/ai";
import { roomLabel } from "../compare/model";
import { checkWindow, comparisonFor, fareQuote } from "./state";
import type { Tools } from "./shared";

export function WindowCheck({ tools: t }: { tools: Tools }) {
  const [choice, choose] = useState<boolean | null>();
  const [verified, check] = useState(false);
  if (!t.target) return null;
  const { room } = t.target;
  const source = room.post?.price?.window;
  const previous = t.w.study?.windows?.[room.id];
  const label = (answer?: boolean | null) =>
    answer == null ? "미확인" : answer ? "열 수 있음" : "없거나 열 수 없음";
  return (
    <div className="ai-surface substack">
      <strong>
        {roomLabel(room, t.data?.areas ?? [], t.w.input.rent.choices)} · 열 수 있는 외부 창문
      </strong>
      {source && <small>선택한 모집 조건에는 ‘{source}’으로 적혀 있어요.</small>}
      <small>
        사진이나 같은 게시글의 다른 방에서 판단하기 어려워요. 입주할 호실에서 직접 확인하세요.
      </small>
      <div className="segmented" role="group" aria-label="외부 창문 확인">
        {[true, false, null].map((v) => (
          <Toggle
            size="sm"
            key={label(v)}
            pressed={choice === v}
            onClick={() => {
              choose(v);
              check(false);
            }}
          >
            {label(v)}
          </Toggle>
        ))}
      </div>
      <p>
        기존 기록 {label(previous)}
        {choice !== undefined && " → " + label(choice)}
      </p>
      {choice !== undefined && choice !== (previous ?? null) && (
        <>
          <CheckField checked={verified} onCheck={check}>
            {choice === null
              ? "이 호실의 창문 기록을 지울게요."
              : "입주할 호실의 창문을 직접 확인했어요."}
          </CheckField>
          <Button
            disabled={!verified}
            onClick={() => {
              if (verified)
                t.commit(
                  checkWindow(t.w, room.id, choice),
                  "이 방의 창문 기록을 " + label(choice) + "으로 바꿨어요. 비용은 그대로예요.",
                );
            }}
          >
            이 방에 창문 기록
          </Button>
        </>
      )}
    </div>
  );
}

export function FareCheck({ tools: t, evidence }: { tools: Tools; evidence?: AnswerFields }) {
  const offered =
    evidence?.field === "travel" &&
    evidence.issue === "none" &&
    evidence.claim === "priced" &&
    evidence.frequency === "roundTrip" &&
    evidence.scope !== "room"
      ? evidence.amountKrw
      : null;
  const [fare, set] = useState<number | null>(offered);
  const [verified, check] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  if (!t.target) return null;
  const { room, planId } = t.target;
  if (room.pass || room.journey || room.gapTrip)
    return (
      <p className="note">
        상세 경로·정기권·계약 공백은 방 수정에서 그날의 왕복비를 확인해 주세요.
      </p>
    );
  const before = t.comparison?.rows.find((r) => r.id === planId);
  let error = "",
    next: ReturnType<typeof fareQuote> | undefined,
    after: typeof before;
  if (fare !== null && fare !== room.dailyKrw) {
    try {
      next = fareQuote(t.w, room.id, fare);
      after = comparisonFor(next, t.filtered, t.scenario).rows.find((r) => r.id === planId);
      if (!after) throw Error("비교 대상에 포함된 방만 반영할 수 있어요.");
    } catch (e) {
      error = e instanceof Error ? e.message : "방 수정에서 경로를 확인해 주세요.";
    }
  }
  return (
    <div className="ai-surface substack" ref={form}>
      <strong>{roomLabel(room, t.data?.areas ?? [], t.w.input.rent.choices)} · 기본 왕복비</strong>
      <small>
        기존 {won(room.dailyKrw)} · 이미 정한 날짜와 요일별 예외는 유지해요. 편도나 택시 할증만
        입력하지 마세요.
      </small>
      <Numeric
        label="내가 내는 하루 왕복비"
        required
        max={1_000_000_000}
        value={fare}
        clearOnError
        onValue={(price) => {
          set(price);
          check(false);
        }}
      />
      {fare !== null && fare === room.dailyKrw && <small>이미 같은 금액을 쓰고 있어요.</small>}
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      {before && after && next && !error && (
        <>
          <p>
            연간 왕복비 {won(before.lines.find((l) => l.item === "travel")?.krw ?? null)} →{" "}
            {won(after.lines.find((l) => l.item === "travel")?.krw ?? null)}
          </p>
          <small>
            이동시간은 그대로예요.
            {room.walking && !!fare ? " 비용이 생겨 도보 표시를 해제해요." : ""}
          </small>
          <CheckField checked={verified} onCheck={check}>
            한 사람의 하루 등하교 총액을 확인했어요.
          </CheckField>
          <Button
            disabled={!verified}
            onClick={() => {
              if (next && verified && validate(form.current))
                t.commit(next, "등교일의 기본 왕복비를 " + won(fare) + "으로 바꿨어요.", "week");
            }}
          >
            왕복비 반영하고 한 주 보기
          </Button>
        </>
      )}
    </div>
  );
}
