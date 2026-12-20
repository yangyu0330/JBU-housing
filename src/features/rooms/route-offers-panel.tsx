import { useRef, useState } from "react";
import { Bell, ChevronRight, ExternalLink, RefreshCw, SlidersHorizontal } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Numeric, Select, validate } from "@/components/ui/fields";
import type { RentalChoice } from "@/domain/types";
import { shortWon } from "@/lib/format";
import {
  busAreas,
  campusRoute,
  linesFor,
  type BusArea,
  type BusLine,
  type BusPick,
} from "@/lib/campus-buses";
import { stopRadius } from "@/lib/nearby-stops";
import { koreaTime } from "@/lib/room-posts";
import { housingLinks } from "@/lib/housing-links";
import { facilities } from "@/lib/facilities";
import {
  freshOffers,
  offerDays,
  offerSources,
  providerName,
  offerUrl,
  matchOffer,
  eligibleTrips,
  validBatch,
  widerRadius,
  type RouteOffer,
  type RouteView,
  type OfferTrip,
} from "@/lib/route-offers";
import { newRoom, uniqueId } from "../compare/model";
import type { RouteAlertPreset } from "@/lib/room-alerts";
import { DealComparison } from "./market-panel";
import type { RoomAlerts } from "./use-room-alerts";

type Props = {
  active: boolean;
  initial?: RouteView;
  feed: RoomAlerts["offers"];
  rooms: RentalChoice[];
  choose: (room: RentalChoice, blank: boolean) => void;
  travel: (pick: BusPick) => void;
  school: () => void;
  directory: (area: BusArea) => void;
  notify: (preset: RouteAlertPreset) => void;
};
type Filters = { area: BusArea | null; deposit: number | null; rent: number | null };
const empty: Filters = { area: null, deposit: null, rent: null };

function MoreRooms({
  area,
  line,
  directory,
}: {
  area: BusArea | null;
  line: BusLine | null;
  directory: Props["directory"];
}) {
  const addresses = facilities(area ?? undefined, line ?? undefined);
  const districts = Array.from(new Set(addresses.map((p) => p.area)));
  const center = area ?? (line === "033" ? "삼송동" : line === "85" ? "화정동" : null);
  const focus = center
    ? housingLinks(center, { area: center, line: line ?? linesFor(center)[0] })
    : null;
  const maps =
    center && focus
      ? [
          [center + " 원룸 · 당근", focus.daangn],
          [focus.stop?.name + " 주변 · 네이버", focus.naver],
        ]
      : [
          ["삼송동 원룸 · 당근", housingLinks("삼송동").daangn],
          ["화정동 원룸 · 당근", housingLinks("화정동").daangn],
        ];
  return (
    <aside className="offer-more" aria-label="다른 사이트에서 더 찾기">
      {addresses.length > 0 && (
        <details className="offer-directory">
          <summary>고시원 주소 {addresses.length}곳 · 공실 미확인</summary>
          <small>
            경기도 자료에서 등하교 정류장이 각각 600m 이내인 주소를 모았어요. 가격은 확인되지 않아
            예산을 적용하지 않아요.
          </small>
          <div className="facility-grid">
            {districts.map((a) => (
              <Button key={a} size="sm" variant="outline" onClick={() => directory(a)}>
                {a} {addresses.filter((p) => p.area === a).length}곳 보기
              </Button>
            ))}
          </div>
        </details>
      )}
      <strong>다른 사이트에서 더 찾기</strong>
      <div className="row wrap-row">
        {maps.map(([name, url]) => (
          <a className="board-link" key={name} href={url} target="_blank" rel="noreferrer">
            {name} <ExternalLink />
          </a>
        ))}
      </div>
      <small>외부 지도에는 주변 동네도 나와요. 예산과 정류장 거리는 다시 확인하세요.</small>
    </aside>
  );
}

function OfferCard({
  item,
  trips,
  rooms,
  choose,
  travel,
}: Pick<Props, "rooms" | "choose" | "travel"> & { item: RouteOffer; trips: OfferTrip[] }) {
  const [showDeals, compareDeals] = useState(false);
  const url = offerUrl(item);
  const fields =
    item.source === "wishes"
      ? {
          area: item.area,
          type: item.kind,
          depositKrw: item.depositKrw,
          rentKrw: item.rentKrw,
          feeKrw: item.feeKrw,
          url,
          months: null,
          sqm: null,
        }
      : null;
  const existing = rooms.find((room) => room.imported?.url === url);
  const name = item.area + " " + item.kind;
  function compare() {
    if (!fields) return;
    if (existing) return choose(existing, false);
    const { depositKrw, rentKrw } = fields;
    const room = newRoom(uniqueId("room"));
    room.name = name + " " + shortWon(rentKrw);
    room.imported = fields;
    room.depositKrw = depositKrw;
    room.rentKrw = rentKrw;
    room.suggestedBus = trips[0].pick;
    choose(room, false);
  }
  return (
    <article className="route-card" aria-label={name}>
      <div className="row wrap-row">
        <h3>{name}</h3>
        <small>
          {item.posted} 등록
          {item.updated !== item.posted ? " · " + item.updated.slice(5) + " 수정" : ""}
          {item.verifiedAt && " · " + koreaTime(Date.parse(item.verifiedAt)).slice(5) + " 확인"}
        </small>
      </div>
      {item.source === "wishes" ? (
        <div className="route-price">
          <strong>월 {shortWon(item.rentKrw)}</strong>
          <span>보증금 {shortWon(item.depositKrw)}</span>
          <span className="offer-cost">
            {item.feeKrw == null
              ? "관리비 확인 필요"
              : "평균 관리비 " +
                shortWon(item.feeKrw) +
                " 포함 시 월 " +
                shortWon(item.rentKrw + item.feeKrw)}
          </span>
        </div>
      ) : (
        <small>숙박 단위와 요금은 잘방 원문에서 확인하세요.</small>
      )}
      <div className="offer-routes">
        {trips.map(({ pick, toMeters, fromMeters }) => {
          const to = campusRoute(pick, "to").start,
            from = campusRoute(pick, "from").end;
          return (
            <Button
              key={pick.line}
              variant="ghost"
              className="offer-trip"
              onClick={() => travel(pick)}
            >
              <span className="sr-only">{name} </span>
              <span className="offer-bus">
                <strong>{pick.line}번</strong>
                <small>{pick.line === "033" ? "교내" : "입구"}</small>
              </span>
              <span className="offer-stop">
                <span>
                  등교 · {to.name} <b>{toMeters}m</b>
                </span>
                <span>
                  하교 · {from.name} <b>{fromMeters}m</b>
                </span>
              </span>
              <span className="sr-only">등하교 경로 보기</span>
              <ChevronRight />
            </Button>
          );
        })}
      </div>
      <div className="row wrap-row">
        <a className="board-link" href={url} target="_blank" rel="noreferrer">
          {providerName[item.source]} 원문 보기 <ExternalLink />
        </a>
        {item.source === "wishes" && (
          <Button size="sm" onClick={compare} aria-haspopup="dialog">
            {existing ? "담은 조건 수정" : "이 방으로 비교"} <ChevronRight />
          </Button>
        )}
      </div>
      {fields && (
        <details className="offer-deals" onToggle={(ev) => compareDeals(ev.currentTarget.open)}>
          <summary>같은 보증금의 {item.area} 실거래 보기</summary>
          {showDeals && <DealComparison fields={fields} />}
        </details>
      )}
    </article>
  );
}

export function RouteOffersPanel({
  active: visibleTab,
  initial,
  feed,
  rooms,
  choose,
  travel,
  school,
  directory,
  notify,
}: Props) {
  const [line, setLine] = useState<BusLine | null>(initial?.line ?? null);
  const [wide, expand] = useState(initial?.wide ?? false);
  const [filters, apply] = useState<Filters>(empty);
  const [show, open] = useState(false);
  const [form, reset] = useState(0);
  const [invalid, setInvalid] = useState(false);
  const fields = useRef<HTMLDivElement>(null);
  const { data, observedAt = 0, failed, loading } = feed;
  const sources = data?.providers;
  const active = offerSources.filter(
    (s) => sources && validBatch(sources[s], observedAt) && !data?.stale,
  );
  const problem = !!(
    failed ||
    data?.stale ||
    (sources &&
      offerSources.some(
        (s) => !active.includes(s) || (sources[s]?.partial && !sources[s]?.rotating),
      ))
  );
  const available = active.length > 0;
  const full = freshOffers(data?.stale ? undefined : sources, observedAt);
  const options = { ...filters, line };
  const radius = wide ? widerRadius : stopRadius;
  const visible = invalid ? [] : full.filter((o) => matchOffer(o, options, radius));
  const extra = full.filter(
    (o) => matchOffer(o, options, widerRadius) && !matchOffer(o, options, stopRadius),
  ).length;
  const monthly = visible.filter((o) => o.source === "wishes");
  const lodging = visible.filter((o) => o.source === "zalbang");
  const withFilters = Object.values(filters).some((v) => v !== null);
  const areas = busAreas.filter((a) => !line || linesFor(a).includes(line));
  const lineChanged = (next: BusLine | null) => {
    setLine(next);
    if (filters.area && next && !linesFor(filters.area).includes(next))
      apply({ ...filters, area: null });
  };
  // The parent hides inactive tabs. Keep draft fields mounted so invalid text survives a tab change.
  function card(item: RouteOffer) {
    return (
      <OfferCard
        key={item.source + item.id}
        item={item}
        trips={eligibleTrips(item, line, radius)}
        rooms={rooms}
        choose={choose}
        travel={travel}
      />
    );
  }
  return (
    <div className="stack route-offers">
      <div className="board-lead">
        <div className="row wrap-row">
          <h3>학교까지 버스 한 번에</h3>
          <Button
            size="sm"
            variant="ghost"
            disabled={invalid}
            onClick={() => {
              if (validate(fields.current)) notify({ ...options, routeWide: wide });
            }}
          >
            <Bell /> 새 방 알림
          </Button>
        </div>
        <small>
          최근 {offerDays}일에 등록·수정된 글이에요. 공실과 입주일은 원문에서 확인하세요.
        </small>
      </div>
      <div className="substack">
        <div
          className="segmented board-filters offer-lines"
          role="group"
          aria-label="노선 매물 필터"
        >
          {([null, "033", "85"] as const).map((l) => (
            <Toggle key={l ?? "all"} pressed={line === l} onClick={() => lineChanged(l)}>
              {l ? l + "번" : "전체"}
            </Toggle>
          ))}
          <Button
            variant={show || withFilters ? "secondary" : "outline"}
            aria-expanded={show}
            onClick={() => {
              if (!show || validate(fields.current)) open(!show);
            }}
          >
            <SlidersHorizontal /> 조건{invalid ? " 수정" : withFilters ? " 적용" : ""}
          </Button>
        </div>
        <div hidden={!show}>
          <div
            className="fields"
            key={form}
            ref={fields}
            onChange={(e) => setInvalid(!!e.currentTarget.querySelector("input:invalid"))}
          >
            <Select
              label="노선 주변 동네"
              options={[["", "전체"], ...areas.map((a) => [a, a] as const)]}
              value={filters.area ?? ""}
              onValue={(a) => apply({ ...filters, area: a || null })}
            />
            <Numeric
              label="노선 매물 보증금 상한"
              unit="man"
              max={1_000_000_000}
              placeholder="제한 없음"
              value={filters.deposit}
              onValue={(deposit) => apply({ ...filters, deposit })}
            />
            <Numeric
              label="노선 매물 월세 상한"
              unit="man"
              min={1}
              max={10_000_000}
              placeholder="제한 없음"
              value={filters.rent}
              onValue={(rent) => apply({ ...filters, rent })}
            />
          </div>
          <small>월세 상한에서 관리비는 빼요. 예산을 정하면 가격을 확인한 월세만 보여드려요.</small>
        </div>
        {(invalid || withFilters) && (
          <div className="row wrap-row">
            {invalid ? (
              <small role="alert" className="error">
                금액을 고치면 다시 비교하거나 새 방 알림을 설정할 수 있어요.
              </small>
            ) : (
              <small>
                {[
                  filters.area,
                  filters.deposit !== null && "보증금 " + shortWon(filters.deposit) + " 이하",
                  filters.rent !== null && "월세 " + shortWon(filters.rent) + " 이하",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setInvalid(false);
                apply(empty);
                reset((v) => v + 1);
              }}
            >
              조건 초기화
            </Button>
          </div>
        )}
        <div className="row wrap-row route-radius">
          <small>등하교 모두 직선 {wide ? "1km" : "600m"} 이내</small>
          <Button size="sm" variant="outline" aria-pressed={wide} onClick={() => expand(!wide)}>
            {wide ? "600m로 좁히기" : "1km로 넓히기" + (!invalid && extra ? " +" + extra : "")}
          </Button>
        </div>
      </div>
      {loading && (
        <p className="pending" role="status">
          공개 글과 양방향 정류장을 확인하고 있어요.
        </p>
      )}
      {sources && offerSources.some((s) => sources[s]?.rotating && active.includes(s)) && (
        <small className="note">
          매물을 나누어 확인하고 있어요. 개별 확인 시각부터 18시간 이내인 글만 보여드려요.
        </small>
      )}
      {problem && (
        <div className="warn substack" role="status">
          <p>
            {available
              ? "일부 출처나 글을 읽지 못해 확인한 결과만 보여드려요."
              : "지금은 노선 매물을 확인할 수 없어요. 학교 게시판도 확인해 보세요."}
          </p>
          <Button size="sm" variant="outline" onClick={feed.retry} disabled={loading}>
            <RefreshCw /> 노선 목록 다시 읽기
          </Button>
        </div>
      )}
      {visibleTab && !invalid && available && (
        <>
          {monthly.length > 0 && (
            <section className="substack" aria-label="정류장 근처 월세">
              <div className="board-count" role="status">
                <strong>월세 {monthly.length}건</strong> · 최근 갱신순
              </div>
              {monthly.map(card)}
            </section>
          )}
          {monthly.length === 0 &&
            !loading &&
            active.includes("wishes") &&
            !sources?.wishes?.partial && (
              <p className="note" role="status">
                이번에 확인한 글 중 조건에 맞는 월세가 없어요.
                {!wide && extra > 0 ? " 거리를 1km까지 넓혀 보세요." : ""}
              </p>
            )}
          {lodging.length > 0 && (
            <section className="substack" aria-label="정류장 근처 숙소">
              <div className="board-count">
                <strong>고시원·단기 숙소 {lodging.length}건</strong>
              </div>
              {lodging.map(card)}
            </section>
          )}
        </>
      )}
      <MoreRooms area={filters.area} line={line} directory={directory} />
      <Button variant="outline" onClick={school}>
        학교 모집 글도 보기 <ChevronRight />
      </Button>
      {sources && (
        <div className="offer-credits">
          {offerSources.map((s) => {
            const batch = sources[s];
            return (
              <small key={s}>
                {providerName[s]} ·{" "}
                {batch
                  ? koreaTime(Date.parse(batch.checkedAt)) +
                    " " +
                    (!active.includes(s)
                      ? "갱신 지연"
                      : batch.rotating
                        ? "순차 확인"
                        : batch.partial
                          ? "일부 확인"
                          : "확인")
                  : "확인 불가"}
              </small>
            );
          })}
          <small>
            033번은 교내 정류장, 85번은 중부대학교입구를 기준으로 연결해요. 공개 목록 일부를
            확인해요. 위시스는 지도 표시 위치, 잘방은 같은 동네에서 이름이 일치하는 경기도 고시원
            지번을 기준으로 해요. 실제 걷는 거리는 달라요.
          </small>
        </div>
      )}
    </div>
  );
}
