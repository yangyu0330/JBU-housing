import { Copy, FilePenLine, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Fold, Numeric } from "@/components/ui/fields";
import { sum } from "@/domain/amounts";
import type {
  Area,
  Comparison,
  ComparisonInput,
  CostRow,
  Filtered,
  Line,
  RentalChoice,
} from "@/domain/types";
import { dateLabel, duration, month, shortWon, won } from "@/lib/format";
import { type Change, legLabel, quoteNote, roomLabel } from "./model";
import { lineLabel } from "./results-format";
import { MiddayNotice } from "./route-fields";
import { RouteButton, routeScope } from "@/features/mobility/route-button";
import { FundingSummary } from "@/features/planning/funding-fields";
import { NoticeSource } from "@/features/planning/notices";
import { PostSource } from "@/features/rooms/post-source";
import { ListingSource } from "@/features/rooms/listing-source";
import { PublicSource } from "@/features/rooms/public-source";
import { myPart } from "@/domain/funding";

export type RoomActions = {
  openRoom: (room: RentalChoice, copy?: boolean, focusFunding?: boolean) => void;
  removeRoom: (room: RentalChoice) => void;
};
export function RowDetails({
  row,
  input,
  areas,
  result,
  filtered,
  change,
  openRoom,
  removeRoom,
  edit,
}: RoomActions & {
  row: CostRow;
  input: ComparisonInput;
  areas: Area[];
  result: Comparison;
  filtered: Filtered | null;
  change: Change;
  edit: () => void;
}) {
  const ledgers = result.ledgers[row.id];
  const cap = result.rentCapsKrw[row.id];
  const base = result.rows.find(
    (r) => r.terms.every((l) => l.kind === "home") || r.terms.every((l) => l.kind === "dorm"),
  );
  const rooms = Object.keys(ledgers).map((id) => input.rent.choices.find((r) => r.id === id)!);
  const common = sum((input.common ?? []).map((b) => b.krw));
  const homeOnly = row.terms.every((l) => l.kind === "home");
  const dormOnly = row.terms.every((l) => l.kind === "dorm");
  const label = (id: string) =>
    id === "dorm"
      ? "수경재"
      : id === "home"
        ? "본가"
        : id === "unknown"
          ? "미정"
          : id.startsWith("gap/")
            ? "계약 밖 경로"
            : roomLabel(
                rooms.find((r) => r.id === id),
                areas,
                input.rent.choices,
              );
  function title(line: Line) {
    if (line.item.startsWith("pass/")) return label(line.item.slice(5)) + " 정기권";
    const prefix = rooms.length > 1 && line.roomId ? label(line.roomId) + " · " : "";
    return prefix + lineLabel(line.item);
  }
  const units = { schoolDay: "일", month: "개월", term: "학기", manual: "회", once: "회" };
  return (
    <div className="row-detail stack">
      <div className="terms-list">
        {row.terms.map((leg, i) => (
          <div key={i}>
            <strong>
              {i + 1}학기 · {legLabel(leg, input, areas)}
            </strong>
            <small>학기 비용 {shortWon(row.timing.termsKrw[i])}</small>
            {row.routes
              .filter((r) => r.term === i + 1)
              .map((r) => (
                <small key={r.routeId}>
                  {label(r.routeId)} 출발 {r.days}일 · {shortWon(r.krw)} · {duration(r.minutes)}
                </small>
              ))}
          </div>
        ))}
      </div>
      {row.timing.otherKrw !== 0 && (
        <small>학기 외 청구·연간 비용 {shortWon(row.timing.otherKrw)}</small>
      )}
      <dl className="ledger">
        {row.lines.map((line, i) => (
          <div key={i}>
            <dt>
              {title(line)}
              {line.count !== undefined && (
                <small>
                  {" "}
                  {line.count}
                  {units[line.frequency ?? "manual"]} × {won(line.unitKrw ?? null)}
                </small>
              )}
            </dt>
            <dd>{won(line.krw)}</dd>
          </div>
        ))}
        <div className="sum">
          <dt>연간 비교비용</dt>
          <dd>{won(row.annualKrw)}</dd>
        </div>
        {!!input.common?.length && (
          <div>
            <dt>공통 부담 포함</dt>
            <dd>{won(sum([row.annualKrw, common]))}</dd>
          </div>
        )}
      </dl>
      {!!row.skipped.length && <small>미반영 · {row.skipped.map(lineLabel).join(", ")}</small>}
      {row.entries.map((entry, i) => (
        <div className="inset substack" key={i}>
          <strong>
            {label(entry.placeId)} · {entry.start ? dateLabel(entry.start) : "입주일 미정"}{" "}
            {entry.placeId === "dorm" ? "학기 시작" : "입주"}
          </strong>
          <p>
            입주 잔액 {won(entry.dueKrw)}
            {entry.depositKrw > 0 && " · 반환 예정 보증금 " + won(entry.depositKrw)}
          </p>
          {entry.funding && (
            <>
              <FundingSummary funding={entry.funding} />
              {!!entry.funding.loanKrw && (
                <small>
                  입주 잔액은 대출을 뺀 금액이고, 반환 예정 보증금에는 상환할 원금이 포함돼요.
                </small>
              )}
            </>
          )}
        </div>
      ))}
      {homeOnly && input.home && (
        <>
          {!input.home.journey && (
            <div className="fields">
              <Numeric
                label="본가 왕복비"
                value={input.home.dailyKrw}
                onValue={(v) => change((w) => (w.input.home!.dailyKrw = v))}
              />
              <Numeric
                label="본가 왕복 시간"
                unit="min"
                value={input.home.dailyMin}
                onValue={(v) => change((w) => (w.input.home!.dailyMin = v))}
              />
            </div>
          )}
          <RouteButton
            targets={[
              {
                label: "본가",
                id: "home",
                route: input.home,
                ...routeScope([row], "home"),
                apply: (journey) =>
                  change((w) => {
                    w.input.home!.journey = journey;
                  }),
              },
            ]}
          />
        </>
      )}
      {dormOnly && input.dorm && (
        <Numeric
          label="수경재 왕복 시간"
          unit="min"
          value={input.dorm.dailyMin}
          onValue={(v) => change((w) => (w.input.dorm!.dailyMin = v))}
        />
      )}
      {rooms.map((room) => {
        const ledger = ledgers[room.id],
          name = roomLabel(room, areas, input.rent.choices);
        const { source } = room;
        const sample = filtered?.deals.filter((d) => d.areaCode === room.areaCode) ?? [];
        const deal =
          source.kind === "deal" ? sample.find((d) => d.id === source.dealId) : undefined;
        const matching =
          source.kind === "mode"
            ? sample.filter(
                (d) =>
                  d.months === source.months &&
                  d.depositKrw === room.depositKrw &&
                  d.rentKrw === room.rentKrw,
              ).length
            : 0;
        const bills =
          room.monthlyBillsKrw === undefined ? input.rent.monthlyBillsKrw : room.monthlyBillsKrw;
        const price = (key: "dailyKrw" | "dailyMin", n: number | null) =>
          change((w) => {
            w.input.rent.choices.find((r) => r.id === room.id)![key] = n;
          });
        return (
          <div key={room.id} className="substack room-info">
            <strong>
              {name} ·{" "}
              {room.post
                ? "학교 게시글 참고"
                : room.source.kind === "manual"
                  ? "직접 설정"
                  : room.source.kind === "mode"
                    ? "과거 대표 조합"
                    : "개별 거래"}
            </strong>
            {room.notice && <NoticeSource room={room} />}
            {room.post && <PostSource room={room} />}
            {room.imported && <ListingSource item={room.imported} />}
            {room.imported && ledger && (
              <div className="substack">
                <strong>
                  비교에 반영한 조건 ·{" "}
                  {ledger.allCharges.every((m) => m.coverage === "full")
                    ? ledger.allCharges.length + "개월"
                    : "청구월 " + ledger.allCharges.length + "개"}
                </strong>
                <small>{room.spans.map((s) => s.start + " ~ " + s.end).join(", ")}</small>
                <small>
                  이번 학년도 부담 합계 · 월세 {shortWon(sum(ledger.months.map((m) => m.rentKrw)))}{" "}
                  · 관리비·공과금 {shortWon(sum(ledger.months.map((m) => m.billsKrw)))}
                </small>
              </div>
            )}
            <PublicSource room={room} />
            {!room.notice &&
              !room.post &&
              !room.imported &&
              !room.market &&
              !room.lh &&
              source.kind === "manual" && (
                <small>
                  {quoteNote(room) ??
                    "직접 정한 가격과 기간이에요. 같은 조건으로 계약할 수 있는지 확인해 주세요."}
                </small>
              )}
            {source.kind !== "manual" && (
              <small>
                {source.kind === "mode"
                  ? "조건에 맞는 " +
                    sample.length +
                    "건 중 이 조합 " +
                    matching +
                    "건 · " +
                    source.months +
                    "개월"
                  : deal
                    ? deal.signedOn +
                      " 계약 · " +
                      deal.basis +
                      " " +
                      deal.sqm +
                      "㎡ · " +
                      (deal.months ? deal.months + "개월" : "기간 미상")
                    : "거래 자료 확인 필요"}
                {" · " + source.snapshotId}
              </small>
            )}
            <p>
              {room.sharing && "방 전체 · "}보증금 {shortWon(room.depositKrw)} · 월세{" "}
              {shortWon(room.rentKrw)} · 관리비·공과금 {shortWon(bills)}
            </p>
            {room.sharing && (
              <p className="note">
                {room.sharing.people}인 공동 자취 · {room.sharing.bps ? "항목별 분담" : "균등 분담"}
                <br />내 월세 {won(myPart(room.rentKrw, room.sharing, "rent"))} · 관리비{" "}
                {won(myPart(bills, room.sharing, "bills"))}
                <br />
                납부 내역과 월세 상한은 내 몫 기준이에요.
              </p>
            )}
            {!room.journey && (
              <div className="fields">
                <Numeric
                  label={name + " 왕복비"}
                  value={room.dailyKrw}
                  onValue={(v) => price("dailyKrw", v)}
                />
                <Numeric
                  label={name + " 왕복 시간"}
                  unit="min"
                  value={room.dailyMin}
                  onValue={(v) => price("dailyMin", v)}
                />
              </div>
            )}
            <MiddayNotice route={room} />
            <RouteButton
              targets={[
                {
                  label: name,
                  id: room.id,
                  route: room,
                  ...routeScope([row], room.id),
                  apply: (journey) =>
                    change((w) => {
                      w.input.rent.choices.find((r) => r.id === room.id)!.journey = journey;
                    }),
                },
              ]}
            />
            {ledger && (
              <Fold
                title="월별 납부 내역"
                subtitle={"기본 월세 " + ledger.standardRentMonths + "회"}
              >
                {row.timing.otherKrw !== 0 && (
                  <small>학기 외 청구·연간 비용 {shortWon(row.timing.otherKrw)}</small>
                )}
                <dl className="ledger">
                  {ledger.months.map((m) => (
                    <div key={m.ym}>
                      <dt>{month(m.ym)}</dt>
                      <dd>
                        {m.coverage === "outside" ? "—" : won(m.rentKrw) + " + " + won(m.billsKrw)}
                        {input.common?.some((b) => b.roomId === room.id && b.ym === m.ym)
                          ? " (공통)"
                          : ""}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p>
                  학년도 이후 잔여 월세 {won(ledger.remainingRentKrw)} · 관리비{" "}
                  {won(ledger.remainingBillsKrw)}
                </p>
              </Fold>
            )}
            {!!ledger?.uncoveredDates.length && (
              <p className="note">
                계약 밖 등교 {ledger.uncoveredDates.length}일 ·{" "}
                {room.gapTrip === "home"
                  ? "본가 통학"
                  : room.gapTrip
                    ? "별도 경로"
                    : "출발지 확인 필요"}
              </p>
            )}
            {base && rooms.length === 1 && (
              <p className="note">
                {cap == null
                  ? "월세 상한을 계산하려면 비교 비용과 기본 월세 납부 횟수를 확인해 주세요."
                  : cap < 0
                    ? "월세가 0원이어도 더 비싸요."
                    : legLabel(base.terms[0], input, areas) +
                      "보다 지출이 많지 않으려면 월세가 " +
                      won(cap) +
                      " 이하여야 해요."}
              </p>
            )}
            <div className="actions wrap-row">
              <Button variant="outline" onClick={() => openRoom(room)}>
                <FilePenLine />
                계약 수정
              </Button>
              <Button variant="outline" onClick={() => openRoom(room, true)}>
                <Copy />
                조건 복사
              </Button>
              <Button variant="ghost" className="text-danger" onClick={() => removeRoom(room)}>
                <Trash2 />
                삭제
              </Button>
            </div>
          </div>
        );
      })}
      <Button variant="secondary" onClick={edit}>
        상세 조건 수정
      </Button>
    </div>
  );
}
