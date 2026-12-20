import { useEffect, useRef, useState } from "react";
import { Crop, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Select, validate } from "@/components/ui/fields";
import { rules } from "@/config";
import { attendance } from "@/domain/calendar";
import type { Block } from "@/domain/student-week";
import { errorMessages, hasPrivateText, type WeekBlock } from "@/lib/ai";
import { dayLabels } from "@/lib/format";
import { TimeInput } from "../mobility/class-times";
import { importWeek } from "./state";
import { Prompt, type Tools } from "./shared";
import { SecondRead, normalTimes, diffRows } from "./second-read";
import { useDraft } from "./use-ai";

const example = "수요일 수업 10:10~13:00, 14:10~16:00. 목요일은 교내 근로 18:00~21:30.";
const edges = ["왼쪽", "위", "오른쪽", "아래"];
function CropPreview({
  image,
  submit,
  busy,
  onEdit,
}: {
  image: HTMLImageElement;
  submit: (dataUrl: string) => void;
  busy: boolean;
  onEdit: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [clip, set] = useState([0, 0, 0, 0]);
  const [error, setError] = useState("");
  useEffect(() => {
    const canvas = ref.current!;
    const [l, t, r, b] = clip.map((n) => n / 100);
    const width = image.naturalWidth,
      height = image.naturalHeight;
    const w = width * (1 - l - r),
      h = height * (1 - t - b);
    const scale = Math.min(1, 1680 / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, l * width, t * height, w, h, 0, 0, canvas.width, canvas.height);
  }, [clip, image]);
  function send() {
    const c = ref.current;
    if (!c || c.width < 24 || c.height < 24) return setError("시간표가 보이게 범위를 넓혀 주세요.");
    for (const q of [0.91, 0.82, 0.72]) {
      const uri = c.toDataURL("image/jpeg", q);
      if (uri.startsWith("data:image/jpeg") && uri.length <= 1_398_124) {
        submit(uri);
        return;
      }
    }
    setError("일부 요일만 남기고 더 잘라 주세요.");
  }
  return (
    <div className="ai-crop substack">
      <strong className="icon-text">
        <Crop />
        보낼 부분 미리 보기
      </strong>
      <canvas ref={ref} aria-label="아래 조절 막대로 자른 내 시간표" />
      <div className="ai-two">
        {clip.map((value, i) => (
          <label key={i} className="field">
            <span>
              {edges[i]} 자르기 {value}%
            </span>
            <input
              type="range"
              min={0}
              max={Math.min(90, 95 - clip[(i + 2) % 4])}
              value={value}
              onChange={(e) => {
                onEdit();
                setError("");
                set(clip.map((x, k) => (i === k ? Number(e.currentTarget.value) : x)));
              }}
            />
          </label>
        ))}
      </div>
      <small>
        이름·학번·장소를 잘라 주세요. 버튼을 누르면 위 부분만 OpenAI에 보내요. 작은 글씨는 인식이
        부정확할 수 있어요.
      </small>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button disabled={busy} onClick={send}>
        <Sparkles />
        {busy ? "시간표 읽는 중…" : "이 부분만 읽기"}
      </Button>
    </div>
  );
}

function confirmed(blocks: WeekBlock[]): Block[] {
  return blocks.map((b) => {
    if (
      b.kind === "unknown" ||
      b.weekday === null ||
      b.startMin === null ||
      b.endMin === null ||
      b.nextDay === null
    )
      throw Error("모든 줄의 종류·요일·시각과 다음 날 여부를 확인해 주세요.");
    return {
      kind: b.kind,
      weekday: b.weekday,
      startMin: b.startMin,
      endMin: b.endMin,
      nextDay: b.nextDay,
    };
  });
}
export function WeekEditor({ tools: t, onClose }: { tools: Tools; onClose: () => void }) {
  const { w, term, access } = t;
  const ai = useDraft(access);
  const [imageMode, picture] = useState(false);
  const [text, setText] = useState("");
  const [problem, warn] = useState("");
  const [image, setImage] = useState<HTMLImageElement>();
  const [blocks, set] = useState<WeekBlock[]>([]);
  const [crop, keepCrop] = useState("");
  const [check, record] = useState<{ blocks: WeekBlock[]; unclear: boolean }>();
  const diff = check && diffRows(blocks, check.blocks);
  const undecided = diff && !!(diff.onlyHere.length || diff.onlyThere.length);
  const [replace, overwrite] = useState(false),
    [both, second] = useState(false);
  const [okay, agree] = useState(false);
  const [origin, source] = useState(false);
  const seq = useRef(0),
    container = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      seq.current++;
    },
    [],
  );
  function reset() {
    ai.cancel();
    seq.current++;
    warn("");
    set([]);
    record(undefined);
    keepCrop("");
    source(false);
    agree(false);
  }
  async function readImage(file?: File) {
    reset();
    setImage(undefined);
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 12 * 1024 * 1024)
      return warn("12MB 이하인 PNG 또는 JPEG 사진 한 장을 골라 주세요.");
    const id = seq.current;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (img.naturalWidth * img.naturalHeight > 32_000_000) throw Error();
      if (id === seq.current) setImage(img);
    } catch {
      if (id === seq.current) warn("그림을 읽을 수 없어요. 더 작은 파일로 바꿔 주세요.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function extract(uri?: string) {
    if (!uri && hasPrivateText(text)) return warn(errorMessages.INVALID_INPUT);
    reset();
    const res = await ai.request({
      task: "week",
      source: uri ? { kind: "image", dataUrl: uri } : { kind: "text", text },
    });
    if (res?.task !== "week") return;
    source(true);
    keepCrop(uri ?? "");
    set(normalTimes(res.draft.blocks));
    if (res.draft.issue !== "none")
      warn("읽기 어려운 부분이 있어요. 모든 줄을 직접 확인해 주세요.");
  }
  async function independentRead() {
    if (!crop || ai.busy) return;
    agree(false);
    const res = await ai.request({
      task: "week",
      source: { kind: "image", dataUrl: crop, check: "independent" },
    });
    if (res?.task !== "week") return;
    record({ blocks: normalTimes(res.draft.blocks), unclear: res.draft.issue !== "none" });
    keepCrop("");
    agree(false);
  }
  function update(value: WeekBlock[]) {
    ai.cancel();
    set(value);
    agree(false);
    warn("");
  }
  function edit(i: number, patch: Partial<WeekBlock>) {
    update(blocks.map((x, k) => (i === k ? { ...x, ...patch } : x)));
  }
  let draft: typeof w | undefined;
  let fail = "";
  if (blocks.length)
    try {
      const rows = confirmed(blocks),
        mode = replace ? "replace" : "append";
      const next = importWeek(w, term, rows, mode);
      draft = both ? importWeek(next, term === 1 ? 2 : 1, rows, mode) : next;
    } catch (e) {
      fail = e instanceof Error ? e.message : "일정을 확인해 주세요.";
    }
  const before = attendance(w.input.schedule, rules),
    after = draft ? attendance(draft.input.schedule, rules) : null;
  return (
    <div className="ai-stack" ref={container}>
      {access.flags.text && (
        <>
          <div className="segmented">
            <Toggle
              pressed={!imageMode}
              onClick={() => {
                if (imageMode) {
                  picture(false);
                  setImage(undefined);
                  reset();
                }
              }}
            >
              문장으로 입력
            </Toggle>
            {access.flags.image && (
              <Toggle
                pressed={imageMode}
                onClick={() => {
                  if (!imageMode) {
                    picture(true);
                    reset();
                  }
                }}
              >
                시간표 사진
              </Toggle>
            )}
          </div>
          {imageMode ? (
            <div className="substack">
              <label className="field">
                시간표 사진 선택
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => void readImage(e.currentTarget.files?.[0])}
                />
              </label>
              {image && (
                <CropPreview
                  image={image}
                  key={image.src}
                  submit={(uri) => void extract(uri)}
                  busy={ai.busy}
                  onEdit={reset}
                />
              )}
              {crop && (
                <>
                  <small>
                    글씨가 작거나 칸이 붙어 있나요? 같은 사진 범위만 OpenAI에 한 번 더 보내 두
                    결과를 비교해요. 추가 사용료가 발생해요.
                  </small>
                  <Button
                    disabled={ai.busy}
                    variant="outline"
                    onClick={() => void independentRead()}
                  >
                    {ai.busy ? "Astra와 대조 중…" : "Astra로 한 번 더 읽기"}
                  </Button>
                </>
              )}
              {check && (
                <SecondRead
                  current={blocks}
                  check={check}
                  choose={(adopt) => {
                    if (adopt) {
                      update(check.blocks);
                      if (check.unclear) warn("읽기 어려운 부분이 있어요. 직접 확인해 주세요.");
                    }
                    record(undefined);
                    agree(false);
                  }}
                />
              )}
              {ai.error && (
                <p role="alert" className="error">
                  {ai.error}
                </p>
              )}
            </div>
          ) : (
            <>
              <Prompt
                label="요일별 수업과 아르바이트"
                placeholder={example}
                value={text}
                change={(v) => {
                  reset();
                  setText(v);
                }}
                submit={() => void extract()}
                action="일정 읽기"
                busy={ai.busy}
                error={ai.error}
              />
              {!text && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    reset();
                    setText(example);
                  }}
                >
                  수업과 근로 예문 넣기
                </Button>
              )}
            </>
          )}
        </>
      )}
      {problem && (
        <p role="alert" className="warn">
          {problem}
        </p>
      )}
      {blocks.length > 0 && (
        <strong>
          {origin ? "AI가 읽은 일정 · 검토 전" : "직접 추가한 일정"} {blocks.length}개
        </strong>
      )}
      {blocks.map((b, i) => (
        <div className="ai-edit-row substack" key={i}>
          <div className="row">
            <strong>일정 {i + 1}</strong>
            <Button
              size="sm"
              variant="ghost"
              aria-label={"일정 " + (i + 1) + " 삭제"}
              onClick={() => update(blocks.filter((_, k) => k !== i))}
            >
              <Trash2 />
              삭제
            </Button>
          </div>
          {b.evidence && <small>읽은 부분 · {b.evidence}</small>}
          <div className="ai-two">
            <Select
              label="종류"
              value={b.kind}
              ariaLabel={`일정 ${i + 1} 종류`}
              options={[
                ["unknown", "종류 선택"],
                ["class", "수업"],
                ["shift", "알바·근로"],
                ["other", "다른 일정"],
              ]}
              onValue={(kind) => edit(i, { kind })}
            />
            <Select
              label="요일"
              ariaLabel={`일정 ${i + 1} 요일`}
              value={String(b.weekday ?? "")}
              options={[
                ["", "요일 선택"],
                ...dayLabels.map((day, j) => [String(j + 1), day + "요일"] as const),
              ]}
              onValue={(x) => edit(i, { weekday: x ? Number(x) : null })}
            />
            <TimeInput
              label="시작"
              ariaLabel={`일정 ${i + 1} 시작`}
              value={b.startMin}
              update={(startMin) => edit(i, { startMin })}
            />
            <TimeInput
              label="종료"
              ariaLabel={`일정 ${i + 1} 종료`}
              value={b.endMin}
              update={(endMin) => edit(i, { endMin })}
            />
          </div>
          {b.nextDay === null ? (
            <div className="segmented">
              <Button variant="outline" onClick={() => edit(i, { nextDay: false })}>
                당일 종료
              </Button>
              <Button variant="outline" onClick={() => edit(i, { nextDay: true })}>
                다음 날 종료
              </Button>
            </div>
          ) : (
            <CheckField checked={b.nextDay} onCheck={(nextDay) => edit(i, { nextDay })}>
              다음 날 종료
            </CheckField>
          )}
        </div>
      ))}
      <Button
        variant="outline"
        disabled={blocks.length >= 32 || ai.busy}
        onClick={() =>
          update([
            ...blocks,
            {
              kind: "class",
              weekday: null,
              startMin: null,
              endMin: null,
              nextDay: false,
              evidence: "",
            },
          ])
        }
      >
        <Plus />
        일정 직접 추가
      </Button>
      {blocks.length > 0 && (
        <>
          <CheckField
            checked={both}
            onCheck={(b) => {
              second(b);
              agree(false);
            }}
          >
            두 학기에 같은 일정 넣기
          </CheckField>
          <CheckField
            checked={replace}
            onCheck={(b) => {
              overwrite(b);
              agree(false);
            }}
          >
            기존 일정 교체
          </CheckField>
          <small>
            {replace
              ? "적용 학기의 근로와 기타 일정을 교체해요. 수업을 추가하면 기존 수업과 분반도 교체해요."
              : "기존 일정에 더해요. 겹치는 시간은 고쳐 주세요."}{" "}
            보강·제외 날짜는 유지해요. 근로는 반복 일정으로만 표시하고 등교일·급여에 자동으로 더하지
            않아요.
          </small>
          {fail && (
            <p role="status" className="warn">
              {fail}
            </p>
          )}
          {after && (
            <p className="note">
              연간 등교 {before.days}일 → {after.days}일 · 1학기 {after.termDays[0]}일, 2학기{" "}
              {after.termDays[1]}일
            </p>
          )}
          {undecided && (
            <p className="warn">위에서 다른 일정을 확인하고 어느 쪽을 쓸지 골라 주세요.</p>
          )}
          <CheckField checked={okay} onCheck={agree}>
            요일과 시각, 기존 일정에 미칠 변화를 확인했어요.
          </CheckField>
          <Button
            disabled={!draft || !okay || ai.busy || undecided}
            onClick={() => {
              if (
                draft &&
                !undecided &&
                !ai.busy &&
                okay &&
                validate(container.current) &&
                t.commit(draft, "확인한 일정을 반영했어요.", "week")
              )
                onClose();
            }}
          >
            {both ? "두 학기" : term + "학기"} 일정 반영
          </Button>
        </>
      )}
      <Button variant="ghost" onClick={onClose}>
        입력 취소
      </Button>
    </div>
  );
}
