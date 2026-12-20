import { Sparkles } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/fields";
import type { Comparison, Filtered, RentalChoice, RentalData, TermNo } from "@/domain/types";
import type { Snapshot } from "../compare/model";
import { roomLabel } from "../compare/model";
import type { Page } from "./launch";
import type { Access } from "./use-ai";
import { maxAiText, tooLong, type Focus } from "@/lib/ai";
import { shortWon } from "@/lib/format";

export type Candidate = { room: RentalChoice; planId: string };
export type Tools = {
  access: Access;
  w: Snapshot;
  data: RentalData | null;
  filtered: Filtered | null;
  existing: boolean;
  comparison: Comparison | null;
  scenario: string;
  selected: TermNo[];
  rooms: Candidate[];
  target?: Candidate;
  reference?: Candidate;
  choose: (plan: string, reference?: boolean) => void;
  commit: (next: Snapshot, message: string, go?: Page) => boolean;
  pick: (room: RentalChoice, source: Snapshot, blank?: boolean) => void;
  editRoom: (room: RentalChoice) => void;
  go: (page: Page, focus?: Focus, phrasing?: string) => void;
  phrasing?: { focus: Focus; sentence: string };
  term: TermNo;
  week?: string;
  setWeek: (day: string) => void;
  setTerm: (term: TermNo) => void;
  demo: boolean;
};
export function RoomSwitch({ tools, other = false }: { tools: Tools; other?: boolean }) {
  const { rooms, target, reference, choose, data } = tools;
  const options = rooms.map(
    ({ room, planId }) =>
      [
        planId,
        roomLabel(room, data?.areas ?? [], tools.w.input.rent.choices) +
          " · 월세 " +
          shortWon(room.rentKrw),
      ] as const,
  );
  if (!rooms.length)
    return (
      <p className="note">자취방을 단독 계획으로 저장하면 이 화면에서 계산에 연결할 수 있어요.</p>
    );
  const required = tools.w.study?.preferences?.window === "required";
  return (
    <div className="substack">
      <div className={other && reference ? "ai-two ai-room-pair" : "substack"}>
        {other && reference && (
          <Select
            label="비교 기준 방"
            value={reference.planId}
            options={options}
            onValue={(v) => choose(v, true)}
          />
        )}
        {target && (
          <Select
            label={other ? "확인할 방" : "살펴볼 방"}
            value={target.planId}
            options={options}
            onValue={(v) => choose(v)}
          />
        )}
      </div>
      {required &&
        [other && reference, target].map((item) => {
          if (!item) return null;
          const status = tools.w.study?.windows?.[item.room.id];
          return (
            <small key={item.planId} className={status === false ? "warn" : ""}>
              {roomLabel(item.room, data?.areas ?? [], tools.w.input.rent.choices)} · 외부 창문 필수
              {status === undefined ? " · 현장 확인 전" : status ? " · 충족" : " · 미충족"}. 비용
              순위에는 포함하지 않아요.
            </small>
          );
        })}
    </div>
  );
}
export function Prompt({
  label,
  value,
  placeholder,
  change,
  submit,
  busy,
  error,
  action,
}: {
  label: string;
  value: string;
  placeholder: string;
  change: (text: string) => void;
  submit: () => void;
  busy: boolean;
  error: string;
  action: string;
}) {
  const overLimit = tooLong(value);
  const errorId = useId();
  return (
    <div className="ai-prompt">
      <label className="field">
        <span>{label}</span>
        <textarea
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={overLimit || undefined}
          aria-describedby={overLimit || error ? errorId : undefined}
          rows={2}
          value={value}
          autoComplete="off"
          onChange={(e) => change(e.currentTarget.value)}
        />
      </label>
      <div className="ai-button-line">
        <small>이 문장만 OpenAI에 보내요. 주소와 연락처는 빼 주세요.</small>
        <Button size="sm" onClick={submit} disabled={!value.trim() || busy || overLimit}>
          <Sparkles />
          {busy ? "정리 중…" : action}
        </Button>
      </div>
      {(overLimit || error) && (
        <p id={errorId} role="alert" className="error">
          {overLimit
            ? "공백을 포함해 " + maxAiText + "자까지 입력할 수 있어요. 문장을 줄여 주세요."
            : error}
        </p>
      )}
    </div>
  );
}
