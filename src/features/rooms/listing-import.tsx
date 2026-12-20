import { useEffect, useRef, useState } from "react";
import { Bookmark, ExternalLink, ImagePlus, PencilLine, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Numeric, Select, validate, CheckField } from "@/components/ui/fields";
import { Confirmation } from "@/components/ui/dialog";
import { firstYm } from "@/config";
import type { RentalChoice } from "@/domain/types";
import { shortWon, won } from "@/lib/format";
import {
  listingFields,
  listingLink,
  savedFields,
  listingBlocks,
  splitListings,
  type ListingFields,
  type PrivateListing,
} from "@/lib/listing-import";
import {
  changeListings,
  decodeListings,
  findListing,
  listingsKey as key,
  resolveListing,
} from "@/lib/saved-listings";
import { districts } from "@/lib/housing-market";
import { campusRoute, directionsLink, isBusArea, type BusPick } from "@/lib/campus-buses";
import { memoPoint, meters, stopPairs, stopRadius, type Coordinates } from "@/lib/nearby-stops";
import { BusRoute, presetBus } from "../mobility/campus-route";
import type { ListingSeed } from "./nearby";
import { buildingTypes, koreaTime } from "@/lib/room-posts";
import { newRoom, presetSpan, uniqueId } from "../compare/model";
import { ListingSource } from "./listing-source";
import { readScreenshot } from "./read-screenshot";
import { DealComparison } from "./market-panel";

type Props = {
  choose: (room: RentalChoice, blank: boolean) => void;
  rooms: RentalChoice[];
  active: boolean;
  seed?: ListingSeed;
};
// Keep user-entered map coordinates out of both ListingFields and storage.
type ReviewBlock = { fields: ListingFields; point?: Coordinates | null };
function WalkEstimate({ point, bus }: { point: Coordinates; bus: BusPick }) {
  const start = campusRoute(bus, "to").start;
  const end = campusRoute(bus, "from").end;
  const to = Math.ceil(meters(point, start)),
    from = Math.ceil(meters(point, end));
  const building = { ...point, name: "방 위치" };
  return (
    <div className="facility-stops">
      <div>
        <strong>입력한 위치에서 정류장까지 · 직선거리</strong>
        <a href={directionsLink("walk", building, start)} target="_blank" rel="noreferrer">
          등교 · {start.name} 약 {to}m <ExternalLink />
        </a>
        <a href={directionsLink("walk", end, building)} target="_blank" rel="noreferrer">
          하교 · {end.name} 약 {from}m <ExternalLink />
        </a>
      </div>
      {Math.max(to, from) > stopRadius && (
        <strong>한쪽 이상이 {stopRadius}m를 넘어요. 걸리는 시간을 확인하세요.</strong>
      )}
      <small>
        눌러서 카카오맵으로 걸어갈 길을 확인하세요. 해당 위치는 링크를 열 때만 전달해요. 보관 시에는
        선택한 정류장만 남아요.
      </small>
    </div>
  );
}
function stored() {
  try {
    return decodeListings(localStorage.getItem(key));
  } catch {
    return [];
  }
}
export function ListingImport({ choose, rooms, active, seed }: Props) {
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [saved, setSaved] = useState<PrivateListing[]>(stored);
  const [removing, remove] = useState<PrivateListing>();
  const [input, setDraft] = useState<ListingFields>();
  const [base, setBase] = useState<PrivateListing>();
  const [invalid, flag] = useState(false);
  const [writing, setWriting] = useState(false);
  const [revision, bump] = useState(0);
  const [hint, suggest] = useState<BusPick>();
  const [routeOpen, showRoute] = useState(false);
  const [queue, queueRooms] = useState<ReviewBlock[]>([]);
  const [position, advance] = useState(0);
  const [edit, setEdit] = useState<string>();
  const [confirmedFee, includeFee] = useState<number | null>(null);
  const [message, notify] = useState("");
  const [problem, error] = useState("");
  const [busy, progress] = useState("");
  const pending = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const memo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === key || !event.key) setSaved(stored());
    };
    window.addEventListener("storage", sync);
    let mounted = true;
    // Remove obsolete query parameters from already stored links as well.
    void changeListings((rows) => rows)
      .then(({ rows }) => {
        if (mounted) setSaved(rows);
      })
      .catch(() => {
        if (mounted) error("이 브라우저에서 보관한 방을 읽을 수 없어요. 지금 비교는 가능해요.");
      });
    return () => {
      mounted = false;
      pending.current?.abort();
      window.removeEventListener("storage", sync);
    };
  }, []);
  function reset() {
    queueRooms([]);
    advance(0);
    setDraft(undefined);
    suggest(undefined);
    setText("");
    setUrl("");
    notify("");
    error("");
    includeFee(null);
    setBase(undefined);
    setEdit(undefined);
  }
  async function keep(update: Parameters<typeof changeListings>[0]) {
    if (writing) return false;
    setWriting(true);
    try {
      const result = await changeListings(update);
      setSaved(result.rows);
      error(result.error ?? "");
      return !result.error;
    } catch {
      error("이 브라우저에서 보관할 수 없어요. 지금 비교는 가능해요.");
      return false;
    } finally {
      setWriting(false);
    }
  }
  function review(values: ListingFields, id?: string, bus?: BusPick) {
    bump((n) => n + 1);
    flag(false);
    setBase(findListing(saved, values, id));
    setDraft(values);
    showRoute(false);
    suggest(bus);
    setEdit(id);
    includeFee(null);
    error("");
    notify("");
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("h3")?.focus());
  }
  function reviewBlock(blocks: ReviewBlock[], index: number) {
    const { fields: values, point } = blocks[index];
    advance(index);
    const area = values.areaNeedsReview ? null : (values.area ?? seed?.area ?? null);
    review({ ...values, area }, undefined, point ? undefined : seed?.bus);
    if (values.depositKrw === null || values.rentKrw === null)
      notify("확인할 수 없는 금액은 비워 뒀어요. 원문에서 금액을 확인해 주세요.");
  }
  function parse(content: string) {
    const parsed = listingBlocks({ url, text: content });
    if (parsed.error) {
      error(
        parsed.error === "TOO_MANY"
          ? "한 번에 최대 10개까지 읽을 수 있어요."
          : parsed.error === "SHARED_URL"
            ? "여러 방의 링크는 각 방의 내용에 붙여 넣고 위 링크 칸은 비워 주세요."
            : "방의 내용이나 링크를 넣어 주세요.",
      );
      return;
    }
    const index = parsed.results.findIndex((r) => r.invalidLink || r.ambiguous);
    if (index >= 0) {
      const label = parsed.results.length > 1 ? index + 1 + "번째 방 · " : "";
      error(
        label +
          (parsed.results[index].invalidLink
            ? "지원하는 부동산 서비스의 https 링크만 남기거나 링크를 지워 주세요."
            : "링크나 가격이 여러 개예요. 한 방이면 원문에서 확인한 가격만 남겨 주세요. 여러 방은 --- 한 줄로 구분하세요."),
      );
      return;
    }
    const originals = splitListings(content);
    const blocks = parsed.results.map((r, i) => ({
      fields: r.values,
      point: memoPoint(originals[i] ?? ""),
    }));
    const invalid = blocks.findIndex((block) => block.point === null);
    if (invalid >= 0) {
      error(
        (blocks.length > 1 ? invalid + 1 + "번째 방 · " : "") +
          "좌표는 고양 통학권의 위도, 경도 한 쌍만 입력하세요. 위치를 모르면 좌표 줄을 지워 주세요.",
      );
      return;
    }
    queueRooms(blocks);
    reviewBlock(blocks, 0);
  }
  async function readMemo(file: File) {
    if (file.size > 48000 || !/\.txt$/i.test(file.name)) {
      error("12,000자 이하의 UTF-8 텍스트 파일(.txt)을 선택하세요.");
      return;
    }
    error("");
    notify("");
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    progress("이 기기에서 파일을 읽고 있어요.");
    try {
      const raw = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      if (controller.signal.aborted) return;
      const content = raw.replace(/\r\n?/g, "\n").trim();
      if (!content || content.length > 12000 || content.includes("\u0000")) {
        error("파일에 1~12,000자의 매물 내용을 넣어 주세요.");
        return;
      }
      setText(content);
      parse(content);
    } catch {
      if (!controller.signal.aborted)
        error("텍스트를 읽지 못했어요. UTF-8로 저장하거나 내용을 붙여 넣으세요.");
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        progress("");
      }
    }
  }
  async function scan(file: File) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    error("");
    notify("");
    progress("기기에서 한글 인식을 준비하고 있어요.");
    const timer = setTimeout(() => {
      if (controller.signal.aborted || pending.current !== controller) return;
      controller.abort();
      error("시간이 오래 걸려 중단했어요. 가격 부분을 잘라서 다시 시도해 주세요.");
      progress("");
    }, 50000);
    controller.signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    try {
      const result = await readScreenshot(file, controller.signal, progress);
      if (controller.signal.aborted) return;
      if (!result) {
        error("읽을 수 있는 글자가 없어요. 가격을 직접 붙여 넣어 주세요.");
        return;
      }
      setText(result);
      notify("캡처에서 읽었어요. 숫자와 단위가 맞는지 확인하세요.");
    } catch (e) {
      if (!controller.signal.aborted)
        error(
          e instanceof Error && /캡처|잘라서/.test(e.message)
            ? e.message
            : "캡처를 읽지 못했어요. 금액을 붙여 넣거나 직접 입력할 수 있어요.",
        );
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) {
        progress("");
        pending.current = null;
      }
    }
  }
  const point = !edit && input ? (queue[position]?.point ?? undefined) : undefined;
  function selectedBus() {
    if (!input?.area || !isBusArea(input.area)) return;
    if (hint?.area === input.area) return hint;
    return point ? stopPairs(input.area, point)[0].pick : presetBus(input.area);
  }
  const mine = input && { ...input, bus: selectedBus() };
  const resolved = mine && resolveListing(saved, base, mine);
  const draft = resolved?.draft;
  const bus = resolved?.bus;
  const departure = bus && campusRoute(bus, "to");
  const identity = draft?.url ? listingLink(draft.url)?.identity : null;
  const existing = resolved?.current;
  const included = rooms.find(
    (r) => identity && r.imported?.url && listingLink(r.imported.url)?.identity === identity,
  );
  function checked() {
    if (!draft || resolved?.conflict || !validate(panel.current)) return;
    const result = listingFields.safeParse(draft);
    if (!result.success) {
      error("입력 범위를 확인해 주세요.");
      return;
    }
    const { months, minimumMonths } = result.data;
    if (minimumMonths && months !== null && months < minimumMonths) {
      error(
        "최소 " + minimumMonths + "개월 이상으로 계약기간을 입력하거나 원문을 다시 확인해 주세요.",
      );
      return;
    }
    return result.data;
  }
  async function save() {
    if (!mine || !checked()) return;
    const kept = await keep((rows) => {
      const latest = resolveListing(rows, base, mine);
      if (latest.conflict) return latest.conflict;
      if (!latest.current && rows.length >= 30)
        return "최대 30개까지 보관해요. 이전 방을 하나 지워 주세요.";
      const id =
        latest.current?.id ??
        crypto.randomUUID?.() ??
        crypto.getRandomValues(new Uint32Array(4)).join("-");
      const entry = { ...latest.draft, bus: latest.bus, id, savedAt: new Date().toISOString() };
      return [entry, ...rows.filter((row) => row.id !== id)];
    });
    if (kept) {
      if (queue[position + 1]) {
        reviewBlock(queue, position + 1);
        notify("앞의 방을 보관했어요. 다음 방의 조건을 확인하세요.");
        return;
      }
      reset();
      notify(
        existing ? "보관한 조건을 변경했어요. 기존 비교는 유지해요." : "이 기기에 보관했어요.",
      );
    }
  }
  function compare() {
    const fields = checked();
    if (!fields) return;
    const { depositKrw, rentKrw, feeKrw, months } = fields;
    if (depositKrw === null || rentKrw === null) {
      error("비교할 보증금과 월세를 입력해 주세요.");
      return;
    }
    if (fields.minimumMonths && months === null) {
      error("최소 기간만 적혀 있어요. 비교할 계약기간을 입력해 주세요.");
      return;
    }
    const room = newRoom(uniqueId("room"));
    room.imported = fields;
    room.suggestedBus = bus;
    room.name = [fields.area, fields.type, shortWon(rentKrw)].filter(Boolean).join(" ");
    room.rentKrw = rentKrw;
    room.depositKrw = depositKrw;
    room.monthlyBillsKrw = confirmedFee === feeKrw ? feeKrw : null;
    if (months && months <= 36) room.spans = [presetSpan(firstYm + "-01", months)];
    choose(room, false);
  }
  function patch(fields: Partial<ListingFields>) {
    if (input) setDraft({ ...input, ...fields });
    error("");
    notify("");
  }
  return (
    <div className="stack import-panel" ref={panel}>
      {draft ? (
        <div className="stack">
          <h3 tabIndex={-1}>
            가져온 조건 확인{queue.length > 1 && " · " + (position + 1) + " / " + queue.length}
          </h3>
          <ListingSource item={draft} />
          {resolved?.conflict ? (
            <div className="substack">
              <p role="alert" className="warn">
                {resolved.conflict}
              </p>
              {existing && (
                <Button
                  variant="outline"
                  onClick={() => review(savedFields(existing), existing.id, existing.bus)}
                >
                  내 수정 취소하고 최신 조건 열기
                </Button>
              )}
            </div>
          ) : (
            resolved?.updated && (
              <p role="status" className="note">
                다른 탭에서 변경한 조건과 이 탭에서 수정한 내용을 함께 표시했어요. 저장 전에 확인해
                주세요.
              </p>
            )
          )}
          {draft.minimumMonths && (
            <div className="substack">
              <small>최소 거주 기간을 확인하고 비교할 계약기간을 직접 입력하세요.</small>
              <Button
                size="sm"
                variant="outline"
                onClick={() => patch({ minimumMonths: undefined })}
              >
                잘못 읽은 최소 기간 지우기
              </Button>
            </div>
          )}
          <div
            className="fields"
            key={revision}
            onChange={(event) => flag(!!event.currentTarget.querySelector("input:invalid"))}
          >
            <Select
              label="동네"
              value={draft.area ?? ""}
              options={[["", "미확인"], ...districts.map((s) => [s, s] as const)]}
              onValue={(area) => {
                showRoute(false);
                patch({ area: area || null, areaNeedsReview: undefined });
              }}
            />
            <Select
              label="방 종류"
              value={draft.type}
              options={buildingTypes.map((t) => [t, t] as const)}
              onValue={(type) => patch({ type })}
            />
            <Numeric
              label="보증금"
              unit="man"
              value={draft.depositKrw}
              max={1000000000}
              onValue={(depositKrw) => patch({ depositKrw })}
            />
            <Numeric
              label="월세"
              unit="man"
              value={draft.rentKrw}
              min={1}
              max={10000000}
              onValue={(rentKrw) => patch({ rentKrw })}
            />
            <Numeric
              label="월 관리비"
              unit="man"
              value={draft.feeKrw}
              max={10000000}
              onValue={(feeKrw) => patch({ feeKrw })}
            />
            <Numeric
              label="계약기간"
              unit="months"
              value={draft.months}
              max={120}
              onValue={(months) => patch({ months })}
            />
            <Numeric
              label="전용면적"
              unit="sqm"
              min={0.001}
              max={999}
              value={draft.sqm}
              onValue={(sqm) => patch({ sqm })}
            />
          </div>
          {draft.feeKrw !== null && (
            <CheckField
              checked={confirmedFee === draft.feeKrw}
              onCheck={(checked) => includeFee(checked ? draft.feeKrw : null)}
            >
              월 관리비를 공과금 포함 예상액으로 사용
            </CheckField>
          )}
          {!invalid && !resolved?.conflict && draft.rentKrw !== null && draft.feeKrw !== null && (
            <strong>월세와 관리비 합계 {shortWon(draft.rentKrw + draft.feeKrw)}</strong>
          )}
          {draft.months === null && !draft.minimumMonths && (
            <small>계약기간이 미정이에요. 비워 두면 다음 화면에서 12개월로 가정해요.</small>
          )}
          {draft.months && draft.months > 36 && (
            <small>36개월을 넘는 기간은 다음 화면에서 직접 설정하세요.</small>
          )}
          {!invalid &&
            !resolved?.conflict &&
            existing?.rentKrw != null &&
            draft.rentKrw != null &&
            existing.rentKrw !== draft.rentKrw && (
              <p className="note">
                보관한 월세보다 {shortWon(Math.abs(existing.rentKrw - draft.rentKrw))}{" "}
                {existing.rentKrw > draft.rentKrw ? "내렸어요" : "올랐어요"}. 보증금과 관리비도
                비교하세요.
              </p>
            )}
          {bus && departure && (
            <div className="substack">
              <Button
                variant="outline"
                aria-expanded={routeOpen}
                onClick={() => showRoute(!routeOpen)}
              >
                {routeOpen
                  ? "통학 경로 접기"
                  : bus.line + "번 · " + departure.start.name + "에서 등교"}
              </Button>
              <small>
                {departure.end.name} 하차 · 왕복 기본 {won(departure.fare * 2)}.
                {!point && " 동네 기준이므로 매물 위치와 정류장을 확인하세요."} 요금은 비교 화면에서
                적용할 수 있어요.
              </small>
              {point && <WalkEstimate point={point} bus={bus} />}
              {active && routeOpen && (
                <BusRoute key={bus.area} initial={bus} point={point} onChange={suggest} />
              )}
            </div>
          )}
          {active && !invalid && !resolved?.conflict && draft.area && (
            <DealComparison fields={draft} />
          )}
          {included && (
            <small>같은 링크가 비교에 있어요. 새 조건으로 담으면 별도 후보로 비교해요.</small>
          )}
          {message && (
            <p role="status" className="note">
              {message}
            </p>
          )}
          {problem && problem !== resolved?.conflict && (
            <p role="alert" className="error">
              {problem}
            </p>
          )}
          <Button
            onClick={compare}
            disabled={invalid || !!resolved?.conflict || writing}
            aria-haspopup="dialog"
          >
            {included ? "새 조건으로 비교" : "확인하고 비교하기"}
          </Button>
          {included && (
            <Button variant="outline" onClick={() => choose(included, false)}>
              이미 담은 방 열기
            </Button>
          )}
          <Button
            onClick={save}
            disabled={invalid || !!resolved?.conflict || writing}
            variant="secondary"
          >
            <Bookmark />
            {base || existing ? "보관한 조건 변경" : "이 기기에 보관"}
            {queue[position + 1] && " 후 다음 방"}
          </Button>
          {queue[position + 1] && (
            <Button variant="outline" onClick={() => reviewBlock(queue, position + 1)}>
              이 방 건너뛰기
            </Button>
          )}
          <small>
            보관을 누른 경우에만 원문 링크와 검토한 조건이 이 브라우저에 남아요. 이미지와 원문
            내용은 저장하지 않아요.
          </small>
          <Button
            variant="ghost"
            onClick={() => {
              if (edit) reset();
              else {
                queueRooms([]);
                setDraft(undefined);
                error("");
                notify("");
              }
            }}
          >
            {edit ? "목록으로 돌아가기" : "입력으로 돌아가기"}
          </Button>
        </div>
      ) : (
        <>
          <div className="substack">
            <h3>네이버 등에서 본 방 가져오기</h3>
            <small>
              링크는 원문을 다시 열 때 써요. 가격이 보이는 글을 복사하거나 캡처를 선택하면 이
              기기에서 읽어요.
            </small>
          </div>
          <label className="field">
            원문 링크 (선택)
            <input
              type="url"
              inputMode="url"
              autoComplete="off"
              maxLength={1500}
              disabled={!!busy}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                error("");
              }}
              placeholder="https://naver.me/…"
            />
          </label>
          <label className="field">
            매물 내용
            <textarea
              aria-label="매물 내용"
              rows={4}
              maxLength={12000}
              autoComplete="off"
              disabled={!!busy}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                error("");
              }}
              onPaste={(e) => {
                const file = e.clipboardData.files[0];
                if (file) {
                  e.preventDefault();
                  void scan(file);
                }
              }}
              placeholder="예) 화정동 원룸 월세 500/45&#10;관리비 5만 원, 전용 20㎡, 계약기간 1년"
            />
          </label>
          <input
            ref={upload}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="매물 캡처 파일"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void scan(file);
            }}
          />
          <div className="actions">
            <Button variant="outline" disabled={!!busy} onClick={() => upload.current?.click()}>
              <ImagePlus />
              캡처 선택
            </Button>
            {busy ? (
              <Button
                variant="ghost"
                onClick={() => {
                  pending.current?.abort();
                  progress("");
                }}
              >
                인식 취소
              </Button>
            ) : (
              <Button onClick={() => parse(text)} disabled={!url.trim() && !text.trim()}>
                조건 읽기
              </Button>
            )}
          </div>
          <small>
            캡처는 한 번에 방 하나씩, PNG·JPG·WebP 최대 8MB예요. 연락처를 가려 주세요. 인식한 내용이
            기존 글을 대체해요.
          </small>
          <details className="route-details">
            <summary>여러 방 한 번에 붙여 넣기 · 파일 열기</summary>
            <p>
              매물 내용에 방 사이마다 --- 한 줄을 넣으면 최대 10개까지 차례로 확인할 수 있어요. 원문
              링크도 각 방 내용에 넣어 주세요. 위치를 알면 별도 줄에 ‘좌표 37.63475, 126.83297’처럼
              위도와 경도를 적으세요. 동네를 확인하면 가까운 등하교 정류장을 찾을 수 있어요.
            </p>
            <input
              hidden
              ref={memo}
              type="file"
              accept=".txt,text/plain"
              aria-label="매물 메모 파일"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void readMemo(file);
              }}
            />
            <Button
              variant="outline"
              disabled={!!busy || !!text.trim() || !!url.trim()}
              onClick={() => memo.current?.click()}
            >
              텍스트 파일 열기
            </Button>
            <small>
              {text.trim() || url.trim()
                ? "파일을 열려면 입력한 링크와 내용을 먼저 비워 주세요."
                : "UTF-8 .txt 파일을 이 기기에서만 읽어요. 최대 12,000자까지 가능해요."}
            </small>
            <p className="inset">
              화정동 월세 500/45 관리비 5만원
              <br />
              ---
              <br />
              삼송동 월세 1000/55 관리비 6만원
            </p>
          </details>
          {problem && (
            <p role="alert" className="error">
              {problem}
            </p>
          )}
          {(message || busy) && (
            <p role="status" className="note">
              {busy || message}
            </p>
          )}
          {!!saved.length && (
            <section className="substack">
              <h3>보관한 방 {saved.length}개</h3>
              {saved.map((s) => (
                <div className="inset substack" key={s.id}>
                  <strong>
                    {[s.area, s.type].filter(Boolean).join(" ")} · {shortWon(s.depositKrw)} /{" "}
                    {shortWon(s.rentKrw)}
                  </strong>
                  <small>
                    {koreaTime(Date.parse(s.savedAt))} 보관 · 가격과 모집 상태는 원문에서
                    확인하세요.
                  </small>
                  <div className="actions">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => review(savedFields(s), s.id, s.bus)}
                    >
                      <PencilLine />
                      조건 확인·비교
                    </Button>
                    <Button size="sm" variant="ghost" disabled={writing} onClick={() => remove(s)}>
                      <Trash2 />
                      보관 삭제
                    </Button>
                  </div>
                </div>
              ))}
              {removing && (
                <Confirmation
                  title="보관한 방을 지울까요?"
                  description="이 브라우저에 보관한 링크와 조건만 지워요. 비교에 담은 방은 유지해요."
                  action="보관 삭제"
                  onClose={() => remove(undefined)}
                  onConfirm={() => {
                    void keep((rows) => {
                      const current = rows.find((row) => row.id === removing.id);
                      if (current && JSON.stringify(current) !== JSON.stringify(removing))
                        return "다른 탭에서 변경한 방이에요. 확인하고 다시 삭제해 주세요.";
                      return rows.filter((row) => row.id !== removing.id);
                    });
                    remove(undefined);
                  }}
                />
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
