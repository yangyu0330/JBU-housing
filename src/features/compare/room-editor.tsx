import { useEffect, useRef, useState } from "react";
import { DoorOpen, House, Route } from "lucide-react";
import { Confirmation, Modal } from "@/components/ui/dialog";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Fold, Numeric, Select, reveal, validate } from "@/components/ui/fields";
import { firstYm, rules } from "@/config";
import { sum } from "@/domain/amounts";
import { attendance } from "@/domain/calendar";
import { buildLeaseLedger, chargePeriods, refreshEdits } from "@/domain/lease";
import { cashNeeded, myDeposit } from "@/domain/funding";
import { FundingFields } from "@/features/planning/funding-fields";
import { NoticeSource } from "@/features/planning/notices";
import { PostSource, ReusePostCosts } from "@/features/rooms/post-source";
import { ListingSource } from "@/features/rooms/listing-source";
import { PublicSource } from "@/features/rooms/public-source";
import { checkRoute } from "@/domain/travel";
import type { Area, LeaseSpan, RentalChoice, RouteInput } from "@/domain/types";
import { shortWon, won } from "@/lib/format";
import {
  type Snapshot,
  emptyTrip,
  isRoomPlan,
  manualSource,
  quoteNote,
  roomTargets,
  saveRoom,
  selectedInput,
  roomLabel,
  roomName,
  usesHomeRoute,
} from "./model";
import { Billing, Spans } from "./billing";
import { Extras, InheritedCost, MoreCosts } from "./cost-fields";
import { RouteFields, TripFields } from "./route-fields";
import { extraPreview } from "./extra-preview";
import { ApplicableDates } from "@/features/mobility/route-button";

export type RoomDraft = {
  quick?: boolean;
  decisionTarget?: string;
  room: RentalChoice;
  focusFunding?: boolean;
  copy?: boolean;
  blank?: boolean;
  replacing?: boolean;
};
type Props = RoomDraft & {
  workspace: Snapshot;
  areas: Area[];
  close: () => void;
  save: (
    room: RentalChoice,
    home: RouteInput | undefined,
    standalone: boolean,
    targets: string[],
    relink: boolean,
  ) => void;
  parentError: string;
};
export function RoomEditor({
  quick,
  decisionTarget,
  room: original,
  focusFunding,
  copy,
  blank,
  replacing,
  workspace,
  areas,
  close,
  save,
  parentError,
}: Props) {
  const { input } = workspace;
  const isEdit = input.rent.choices.some((c) => c.id === original.id);
  const [simple, setSimple] = useState(!!quick && !isEdit && !copy);
  const initialPlan = input.plans.find((p) => isRoomPlan(p, original.id));
  const [room, setRoom] = useState(() => structuredClone(original));
  const [home, setHome] = useState<RouteInput>(input.home ?? emptyTrip());
  const choices = roomTargets(workspace);
  const [targets, setTargets] = useState(() =>
    choices
      .filter((t) =>
        decisionTarget
          ? t.key === decisionTarget
          : t.stay.roomId === original.id || (!t.stay.roomId && !isEdit && !copy),
      )
      .map((t) => t.key),
  );
  const [standalone, setStandalone] = useState(
    initialPlan
      ? !workspace.hidden.includes(initialPlan.id) && workspace.modes.includes("rent")
      : !decisionTarget && (workspace.modes.includes("rent") || !targets.length),
  );
  const [price, setPrice] = useState<{ depositKrw: number | null; rentKrw: number | null }>({
    depositKrw: blank ? null : original.depositKrw,
    rentKrw: blank ? null : original.rentKrw,
  });
  const [error, setError] = useState("");
  const [relink, setRelink] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [discard, setDiscard] = useState(false);
  const draft = { room, home, targets, standalone, price, relink };
  const [initialDraft] = useState(() => JSON.stringify(draft));
  function requestClose() {
    if (
      initialDraft !== JSON.stringify(draft) ||
      form.current?.querySelector('input[aria-invalid="true"]')
    )
      setDiscard(true);
    else close();
  }
  const quickBills = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusFunding) return;
    const frame = requestAnimationFrame(() => {
      const title = form.current?.querySelector<HTMLElement>("[data-funding]");
      title?.focus({ preventScroll: true });
      title?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusFunding]);
  const prior = useRef(original);
  const calendar = attendance(input.schedule, rules);
  const assigned = calendar.byTerm.flatMap((t, i) =>
    standalone || choices.some((choice) => choice.index === i && targets.includes(choice.key))
      ? t.dates
      : [],
  );
  const changed =
    original.rentKrw !== room.rentKrw ||
    original.depositKrw !== room.depositKrw ||
    JSON.stringify(original.spans) !== JSON.stringify(room.spans);
  const source = changed ? manualSource(original) : original.source;
  const note = quoteNote({ ...room, source });
  const linked = input.common?.filter((b) => b.roomId === room.id) ?? [];
  const wasLinked = linked.length > 0;

  const common = input.rent;
  const listedFee = room.imported?.feeKrw;
  const moving = room.movingKrw === undefined ? common.movingKrw : room.movingKrw;
  let ledger = null,
    wholeLedger = null,
    problem = "",
    entry: ReturnType<typeof cashNeeded> | undefined,
    paidError = "";
  try {
    ledger = buildLeaseLedger(room, firstYm, assigned, common.monthlyBillsKrw);
    wholeLedger = room.sharing
      ? buildLeaseLedger({ ...room, sharing: undefined }, firstYm, assigned, common.monthlyBillsKrw)
      : ledger;
  } catch (e) {
    problem = (e as Error).message;
  }
  try {
    entry = cashNeeded(room, ledger, moving === undefined || moving === "skip" ? 0 : moving);
  } catch (e) {
    paidError = (e as Error).message;
  }
  const gaps = ledger?.uncoveredDates.length ?? 0;
  const needsHome =
    usesHomeRoute(room) || (gaps > 0 && (room.gapTrip === "home" || usesHomeRoute(room.gapTrip)));
  const newLease = room.entry === "new";
  const before = !!ledger && ledger.allCharges[0].ym < firstYm;
  const needsLink =
    wasLinked &&
    (replacing ||
      linked.some((b) => {
        const current = ledger?.months.find((m) => m.ym === b.ym);
        return (
          !current ||
          current.coverage === "outside" ||
          sum([current.rentKrw, current.billsKrw]) !== b.krw ||
          changed
        );
      }));
  function patch(update: Partial<RentalChoice>) {
    setRoom({ ...room, ...update });
    setError("");
    setRelink(false);
  }
  function setPriceField(key: "rentKrw" | "depositKrw", value: number | null) {
    setPrice({ ...price, [key]: value });
    if (value !== null)
      patch({
        [key]: value,
        ...(before && newLease && key === "rentKrw" && value !== room.rentKrw
          ? { preWindowKrw: null }
          : {}),
      });
  }
  function spans(next: LeaseSpan[]) {
    const after = { ...room, spans: next };
    try {
      after.edits = refreshEdits({ ...prior.current, edits: room.edits }, after);
      const oldMonths = chargePeriods(prior.current.spans);
      const newMonths = chargePeriods(next);
      if (
        room.financing?.months &&
        JSON.stringify([...oldMonths]) !== JSON.stringify([...newMonths])
      )
        after.financing = { ...room.financing, months: [] };
      after.extras = room.extras?.map((item) =>
        item.frequency === "month" &&
        item.months?.some((ym) => oldMonths.has(ym) !== newMonths.has(ym))
          ? { ...item, months: undefined, previousMonths: item.months }
          : item,
      );
      const outside = next.some((s) => s.start.slice(0, 7) < firstYm);
      if (!outside || !newLease) after.preWindowKrw = 0;
      else if (JSON.stringify(next) !== JSON.stringify(prior.current.spans))
        after.preWindowKrw = null;
      prior.current = after;
    } catch {
      // Keep the last valid coverage until both dates in a new span are present.
    }
    patch(after);
  }
  function submit() {
    if (!validate(form.current) || problem || paidError) return;
    try {
      checkRoute(room);
      if (needsHome) checkRoute(home, true);
      if (gaps && room.gapTrip && room.gapTrip !== "home") checkRoute(room.gapTrip);
      if (!standalone && !targets.length)
        throw new Error("학기별 계획에 넣을 방을 지정하거나 단독 비교를 선택해 주세요.");
      if (needsLink && !relink) throw new Error("기존 공통 부담과의 연결을 확인해 주세요.");
      if (price.rentKrw === null || price.depositKrw === null)
        throw new Error("보증금과 월세를 입력해 주세요.");
      save(
        { ...room, source, name: roomName(room, areas) },
        needsHome ? home : undefined,
        standalone,
        targets,
        needsLink && relink,
      );
    } catch (e) {
      setError((e as Error).message);
      reveal(form.current?.querySelector(".form-end") ?? null);
    }
  }
  const title = copy ? "조건 복사" : replacing ? "거래 교체" : isEdit ? "계약 수정" : "자취방 추가";
  return (
    <Modal title={title} onClose={requestClose} wide>
      <form
        className="stack editor-form"
        noValidate
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <section className="stack">
          <div className="row wrap-row">
            <h3>
              <House />
              {room.post
                ? "학교 게시글 참고"
                : room.notice
                  ? "공공임대 비교"
                  : room.areaCode
                    ? roomName({ ...room, name: undefined }, areas)
                    : "내가 찾은 방"}
            </h3>
            <span className="badge">
              {room.post
                ? "공실 미확인"
                : source.kind === "manual"
                  ? "직접 설정"
                  : source.kind === "mode"
                    ? "대표 조합 참고"
                    : "개별 거래 참고"}
            </span>
          </div>
          {room.notice && <NoticeSource room={room} editing />}
          {room.post && <PostSource room={room} />}
          {room.imported && (
            <>
              <ListingSource item={room.imported} />
              <strong>비교에 사용할 계약 조건</strong>
            </>
          )}
          <PublicSource room={room} />
          {source.kind !== "manual" ? (
            <p className="muted">
              과거 계약 가격을 참고한 견적이에요. 실제 계약일과 납부 횟수를 확인해 주세요.
            </p>
          ) : (
            note && <p className="note">{note}</p>
          )}
          <label className="field">
            방 이름
            <input
              aria-label="방 이름"
              maxLength={28}
              value={room.name ?? roomName(room, areas)}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder="예) 학교 앞 A방"
            />
          </label>
          {input.rent.choices.some(
            (other) => other.id !== room.id && roomName(other, areas) === roomName(room, areas),
          ) && <small>같은 이름의 방이 있어 비교표와 목록에서만 이름 뒤에 번호를 붙여요.</small>}
          {decisionTarget && (
            <p className="note">
              과거 체결 사례를 참고한 새 계약 가정이에요. 실제 입주 기간과 관리비, 미선발 시 연결할
              계획을 확인하세요. 이미 부담할 금액은 상세 수정에서 공통 부담으로 지정하세요.
            </p>
          )}
          {(choices.length > 0 || !standalone) && (
            <fieldset className="inset substack">
              <legend>이 방을 쓸 계획</legend>
              {choices.map(({ key, label, stay }) => {
                const other = input.rent.choices.find(
                  (c) => c.id === stay.roomId && c.id !== original.id,
                );
                return (
                  <CheckField
                    key={key}
                    checked={targets.includes(key)}
                    onCheck={(checked) =>
                      setTargets((prev) =>
                        checked ? [...prev, key] : prev.filter((v) => v !== key),
                      )
                    }
                  >
                    {label}
                    {other
                      ? " · 기존 " + roomLabel(other, areas, input.rent.choices) + " 교체"
                      : ""}
                  </CheckField>
                );
              })}
              <CheckField checked={standalone} onCheck={setStandalone}>
                두 학기 모두 이 방을 쓰는 계획도 비교해요
              </CheckField>
            </fieldset>
          )}
          {!simple && (
            <div className="actions">
              {(["new", "existing"] as const).map((entry) => (
                <Toggle
                  key={entry}
                  pressed={room.entry === entry}
                  onClick={() =>
                    entry !== room.entry &&
                    patch({
                      entry,
                      preWindowKrw: entry === "existing" || !before ? 0 : null,
                      paidAtEntryKrw: 0,
                    })
                  }
                >
                  {entry === "new" ? "새 계약" : "이미 거주 중"}
                </Toggle>
              ))}
            </div>
          )}
          <div className="fields">
            <Numeric
              label="보증금"
              required
              unit="man"
              value={price.depositKrw}
              onValue={(n) => setPriceField("depositKrw", n)}
            />
            <Numeric
              label="월세"
              required
              unit="man"
              value={price.rentKrw}
              onValue={(n) => setPriceField("rentKrw", n)}
            />
          </div>
          {listedFee != null && room.monthlyBillsKrw == null && (
            <div className="substack">
              <Button
                size="sm"
                variant="outline"
                onClick={() => patch({ monthlyBillsKrw: listedFee })}
              >
                원문 관리비 {shortWon(listedFee)}으로 채우기
              </Button>
              <small>별도로 내는 전기·수도·가스비가 있으면 합산해 주세요.</small>
            </div>
          )}
          {simple && common.monthlyBillsKrw === null ? (
            <div ref={quickBills} className="substack">
              <ReusePostCosts
                room={room}
                rooms={input.rent.choices}
                apply={(costs) => {
                  if (validate(form.current)) patch(costs);
                }}
              />
              <Numeric
                label="월 관리비·공과금"
                unit="man"
                value={room.monthlyBillsKrw}
                placeholder="모르면 비워 두세요"
                hint="월세 외에 내는 금액이에요. 모두 포함이면 0을 입력하세요."
                onValue={(monthlyBillsKrw) =>
                  patch({ monthlyBillsKrw: monthlyBillsKrw ?? undefined })
                }
              />
            </div>
          ) : (
            <InheritedCost
              label="월 관리비·공과금"
              value={room.monthlyBillsKrw}
              common={common.monthlyBillsKrw}
              bills
              onChange={(monthlyBillsKrw) =>
                patch({ monthlyBillsKrw: monthlyBillsKrw === "skip" ? undefined : monthlyBillsKrw })
              }
            />
          )}
        </section>
        {simple && (
          <div className="substack">
            <p className="muted">
              {firstYm}부터 12개월 새 계약으로 계산해요. 관리비와 왕복비가 미정이면 연간 비용
              순위에서 빠져요.
            </p>
            <Button
              variant="outline"
              onClick={() => {
                if (validate(quickBills.current)) setSimple(false);
              }}
            >
              계약기간·추가 비용 설정
            </Button>
          </div>
        )}
        {!simple && <Spans spans={room.spans} problem={problem} update={spans} />}
        {!simple && (
          <FundingFields
            room={room}
            ledger={ledger}
            patch={patch}
            funding={entry?.funding}
            error={room.financing ? paidError : ""}
            priced={price.depositKrw !== null && price.rentKrw !== null}
          />
        )}
        {!simple && wholeLedger && (
          <Billing ledger={wholeLedger} room={room} update={(edits) => patch({ edits })} />
        )}
        <section className="stack">
          <h3>
            <Route />
            등하교 경로
          </h3>
          <ApplicableDates
            value={ledger ? assigned.filter((d) => !ledger.uncoveredDates.includes(d)) : undefined}
          >
            {simple ? (
              <TripFields trip={room} label="자취방" update={(trip) => patch(trip)} />
            ) : (
              <RouteFields route={room} label="자취방" update={(route) => patch(route)} />
            )}
          </ApplicableDates>
          {gaps > 0 && (
            <div className="inset stack">
              <p>
                이 계약으로는 {gaps}일의 출발지가 정해지지 않았어요. 계약 구간을 추가하거나 다른
                경로를 선택해 주세요.
              </p>
              <Select
                label="계약 밖 등교 경로"
                value={!room.gapTrip ? "unknown" : room.gapTrip === "home" ? "home" : "custom"}
                options={[
                  ["unknown", "미정"],
                  ["home", "본가 통학"],
                  ["custom", "왕복비·시간 직접 입력"],
                ]}
                onValue={(v) =>
                  patch({
                    gapTrip: v === "unknown" ? undefined : v === "home" ? "home" : emptyTrip(),
                  })
                }
              />
              {room.gapTrip && room.gapTrip !== "home" && (
                <ApplicableDates value={ledger?.uncoveredDates}>
                  <RouteFields
                    route={room.gapTrip}
                    label="계약 밖"
                    update={(gapTrip) => patch({ gapTrip })}
                  />
                </ApplicableDates>
              )}
            </div>
          )}
          {needsHome && (
            <div className="inset stack">
              <strong>본가 출발 경로</strong>
              <RouteFields route={home} isHome label="본가" update={setHome} />
            </div>
          )}
          {room.extras?.some((item) => item.previousMonths) && (
            <p className="warn">
              계약이 바뀌었어요. 비용 더하기에서 월별 항목의 적용 월을 확인해 주세요.
            </p>
          )}
          {!simple && (
            <MoreCosts>
              <InheritedCost
                label="자취 본가 방문비"
                common={common.visitsKrw}
                value={room.visitsKrw}
                onChange={(visitsKrw) => patch({ visitsKrw })}
              />
              {newLease && (
                <InheritedCost
                  label="첫 이사·중개비"
                  common={common.movingKrw}
                  value={room.movingKrw}
                  onChange={(movingKrw) => patch({ movingKrw })}
                />
              )}
              <Extras
                scope="이 방"
                preview={() => {
                  const next = structuredClone(workspace);
                  saveRoom(next, room, standalone, targets);
                  return extraPreview(selectedInput(next), areas, room.id);
                }}
                suggestedMonths={ledger?.months
                  .filter((m) => m.coverage !== "outside")
                  .map((m) => m.ym)}
                items={room.extras}
                onChange={(extras) => patch({ extras })}
              />
            </MoreCosts>
          )}
        </section>
        <section className="stack">
          <h3>
            <DoorOpen />
            입주할 때 필요한 돈
          </h3>
          {before && newLease && (
            <Numeric
              label="개강 전 추가 지출"
              value={room.preWindowKrw}
              onValue={(preWindowKrw) => patch({ preWindowKrw })}
              hint="이번 선택 때문에 3월 전에 추가로 든 비용만 입력해요. 학기분 선납액과 보증금은 제외해요."
            />
          )}
          {before && !newLease && (
            <small>이미 거주 중인 계약의 3월 전 비용은 기존 부담으로 보고 0원으로 계산해요.</small>
          )}
          {simple ? null : newLease ? (
            <Numeric
              label="이미 낸 입주 금액"
              value={room.paidAtEntryKrw ?? 0}
              onValue={(v) => patch({ paidAtEntryKrw: v ?? 0 })}
              placeholder="0"
              hint="내 보증금과 최초 회차 월세·관리비, 이사비 중 이미 낸 내 돈이에요. 대출 원금은 제외하세요."
            />
          ) : (
            <p className="muted">
              거주 중인 방은 새 입주 자금이 없어요. 반환 예정 보증금만 남겨요.
            </p>
          )}
          {paidError && !room.financing && (
            <p role="alert" className="error" tabIndex={-1} data-invalid="true">
              {paidError}
            </p>
          )}
          <div className="note">
            입주 잔액{" "}
            <strong>
              {price.depositKrw === null || price.rentKrw === null
                ? "미정"
                : won(entry?.dueKrw ?? null)}
            </strong>{" "}
            · 반환 예정 {won(price.depositKrw === null ? null : myDeposit(room))}
            {room.financing?.loan && (
              <small className="block">
                입주 잔액은 대출을 제외한 내 돈이에요. 반환 예정액에는 상환할 원금이 포함돼요.
              </small>
            )}
          </div>
          {needsLink && (
            <CheckField checked={relink} onCheck={setRelink}>
              기간·금액이 바뀐 공통 부담의 연결을 해제하고 별도 비용으로 유지해요.
            </CheckField>
          )}
          {ledger?.months.some((m) => m.rentKrw === null || m.billsKrw === null) && (
            <p className="muted">월세·관리비 미정 항목이 있어 비용 순위를 보류해요.</p>
          )}
          {source.kind !== "manual" && (
            <Fold title="참고한 자료">
              <small>
                {source.snapshotId} ·{" "}
                {source.kind === "deal" ? source.dealId : source.months + "개월 대표 조합"}
              </small>
            </Fold>
          )}
        </section>
        <div className="form-end" tabIndex={-1}>
          {(error || parentError) && (
            <p role="alert" className="error">
              {error || parentError}
            </p>
          )}
          <div className="actions">
            <Button variant="outline" onClick={close}>
              취소
            </Button>
            <Button type="submit">{isEdit ? "변경 적용" : "비교에 추가"}</Button>
          </div>
        </div>
      </form>
      {discard && (
        <Confirmation
          title="입력한 조건을 버릴까요?"
          description="저장하지 않은 변경이 사라져요. 취소하면 계속 편집할 수 있어요."
          action="변경 버리기"
          onClose={() => setDiscard(false)}
          onConfirm={close}
        />
      )}
    </Modal>
  );
}
