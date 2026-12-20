import { useEffect, useState } from "react";
import { AccountLink, useSession } from "../account";
import { ArrowDown, BusFront, ExternalLink, MapPin, RefreshCw } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Select } from "@/components/ui/fields";
import {
  busAreas,
  busAsOf,
  busCheck,
  busInfo,
  busOptions,
  campusRoute,
  directionsLink,
  fareSource,
  isBusArea,
  linesFor,
  nextBusLink,
  stopLink,
  type Bound,
  type BusArea,
  type BusCheck,
  type BusPick,
  type BusStop,
} from "@/lib/campus-buses";
import { won } from "@/lib/format";
import { nearby, type Coordinates } from "@/lib/nearby-stops";
import { districtFor } from "@/lib/housing-market";
import { koreaTime } from "@/lib/room-posts";
import type { RentalChoice, Trip } from "@/domain/types";

function Stop({ stop, action }: { stop: BusStop; action: string }) {
  return (
    <div className="bus-stop">
      <span>{action}</span>
      <a href={stopLink(stop)} target="_blank" rel="noreferrer">
        <strong>{stop.name}</strong> <small>{stop.no}</small>
        <MapPin aria-label="지도 보기" />
      </a>
    </div>
  );
}

function BusStatus({ query }: { query: string }) {
  const { expires, enabled } = useSession();
  const [check, set] = useState<BusCheck>();
  const [retry, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const response = await fetch("/api/campus-buses?" + query, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(11000)]),
          cache: "no-store",
        });
        const current = busCheck.parse((await response.json()).check);
        if (controller.signal.aborted) return;
        set(current);
        if (current.arrivals !== null) {
          const age = Date.now() - Date.parse(current.checkedAt);
          timer = window.setTimeout(
            () => set({ ...current, arrivals: null }),
            Math.max(0, 60000 - age),
          );
        }
      } catch {
        if (!controller.signal.aborted)
          set({ state: "unavailable", checkedAt: new Date().toISOString(), arrivals: null });
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, retry, expires]);
  if (enabled && !expires)
    return <AccountLink hint="로그인하면 실시간 버스 도착 정보를 확인할 수 있어요." />;
  if (!check) return <small role="status">노선을 확인하고 있어요.</small>;
  if (check.state === "reference")
    return <small>정류장 순서는 {busAsOf} 확인 기준이에요. 출발 전 운행 정보를 확인하세요.</small>;
  const arrivals = check.arrivals;
  return (
    <div className="row wrap-row">
      <small role="status" className={check.state === "changed" ? "error" : ""}>
        {check.state === "changed"
          ? "현재 노선이 저장된 경로와 달라요. 경기버스정보에서 다시 확인하세요."
          : check.state === "unavailable"
            ? "현재 노선을 확인하지 못해요. " + busAsOf + " 자료를 보여드려요."
            : arrivals === null
              ? "현재 경유지 확인 · 도착 정보는 다시 조회하세요."
              : "승차 정류장 도착 " +
                (arrivals.length
                  ? arrivals.map((m) => (m === 0 ? "곧 도착" : m + "분 후")).join(" · ")
                  : "예정 정보 없음") +
                " (" +
                koreaTime(Date.parse(check.checkedAt)).slice(-5) +
                " 기준)"}
      </small>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          set(undefined);
          refresh((v) => v + 1);
        }}
      >
        <RefreshCw />
        다시 조회
      </Button>
    </div>
  );
}
export function BusRoute({
  initial,
  initialBound = "to",
  onBoundChange,
  point,
  onApply,
  onChange,
}: {
  initial: BusPick;
  initialBound?: Bound;
  onBoundChange?: (bound: Bound) => void;
  point?: Coordinates;
  onApply?: (p: BusPick) => void;
  onChange?: (p: BusPick) => void;
}) {
  const [pick, setPick] = useState(initial);
  function set(next: BusPick) {
    setPick(next);
    onChange?.(next);
  }
  const [bound, setBound] = useState<Bound>(initialBound);
  function go(next: Bound) {
    setBound(next);
    onBoundChange?.(next);
  }
  const { area, line } = pick;
  const lines = linesFor(area);
  const info = busInfo[line];
  const route = campusRoute(pick, bound);
  const { options, preset } = busOptions(area, line, bound);
  const seq = pick[bound] ?? preset;
  const query = new URLSearchParams({ area, line, bound, seq: String(seq) }).toString();
  return (
    <section className="bus-panel substack" aria-label="학교 버스 경로">
      {onApply && (
        <Select
          label="출발 동네"
          value={area}
          options={busAreas.map((a) => [a, a + " · " + linesFor(a).join(" / ") + "번"] as const)}
          onValue={(value) => set({ area: value, line: linesFor(value)[0] })}
        />
      )}
      <div className="row wrap-row">
        <strong className="bus-label">
          <BusFront />
          {info.kind} {line}번
        </strong>
        {lines.length > 1 && (
          <div className="actions">
            {lines.map((item) => (
              <Toggle
                key={item}
                size="sm"
                pressed={item === line}
                onClick={() => set(point ? nearby(area, item, point).pick : { area, line: item })}
              >
                {item}번
              </Toggle>
            ))}
          </div>
        )}
        <div className="segmented">
          <Toggle size="sm" pressed={bound === "to"} onClick={() => go("to")}>
            등교
          </Toggle>
          <Toggle size="sm" pressed={bound === "from"} onClick={() => go("from")}>
            하교
          </Toggle>
        </div>
      </div>
      <div className="bus-path">
        <Stop action="승차" stop={route.start} />
        <div className="bus-bound">
          <ArrowDown />
          {route.direction} 방면 · {route.stops.length - 1}개 정류장
        </div>
        <Stop action="하차" stop={route.end} />
      </div>
      <div className="row wrap-row">
        <a
          className="board-link"
          href={directionsLink("traffic", route.start, route.end)}
          target="_blank"
          rel="noreferrer"
        >
          카카오맵 길찾기 <ExternalLink />
        </a>
        <a className="board-link" href={nextBusLink(route.start)} target="_blank" rel="noreferrer">
          승차장 도착 정보 <ExternalLink />
        </a>
        <a
          className="board-link"
          href="https://www.gbis.go.kr/gbis2014/schBus.action"
          target="_blank"
          rel="noreferrer"
        >
          경기버스정보 <ExternalLink />
        </a>
      </div>
      <BusStatus key={query} query={query} />
      <details className="route-details">
        <summary>다른 정류장 선택 · 경유지 보기</summary>
        <Select
          label={bound === "to" ? "등교 승차장" : "하교 하차장"}
          value={String(seq)}
          options={options.map((s) => [String(s.seq), s.name + " · " + s.no] as const)}
          onValue={(s) => set({ ...pick, [bound]: Number(s) })}
        />
        <small>선택한 방향의 다른 동네 정류장도 포함돼요. 등교와 하교는 각각 선택하세요.</small>
        <ol className="stop-list">
          {route.stops.map((s) => (
            <li key={s.seq}>
              <a href={stopLink(s)} target="_blank" rel="noreferrer">
                {s.name}
                <small>{s.no}</small>
              </a>
            </li>
          ))}
        </ol>
      </details>
      <small>
        <a className="inline-source" href={fareSource} target="_blank" rel="noreferrer">
          성인 교통카드
        </a>{" "}
        편도 기본 {won(info.fare)} · 추가 거리, 환승, 할인은 별도예요. 길찾기에는 다른 노선도 나올
        수 있어요. 집과 강의실까지 걷는 시간도 확인하세요.
      </small>
      {onApply && (
        <Button variant="secondary" onClick={() => onApply(pick)}>
          {line}번 왕복 기본요금 {won(info.fare * 2)} 적용
        </Button>
      )}
    </section>
  );
}
export function presetBus(area: BusArea): BusPick {
  return { area, line: linesFor(area)[0] };
}

export function BusFarePicker({ trip, update }: { trip: Trip; update: (t: Trip) => void }) {
  const [open, show] = useState(false);
  const room = trip as Partial<RentalChoice>;
  const district = room.imported?.area ?? room.market?.area ?? districtFor(room.post?.location);
  const initial =
    trip.bus ?? room.suggestedBus ?? presetBus(isBusArea(district) ? district : "삼송동");
  if (room.pass) return null;
  return (
    <div className="substack">
      <Button variant="outline" aria-expanded={open} onClick={() => show(!open)}>
        <BusFront />
        {open
          ? "노선 접기"
          : trip.bus
            ? trip.bus.area + " · " + trip.bus.line + "번 경로 보기"
            : "033·85번 정류장과 요금 보기"}
      </Button>
      {open && (
        <BusRoute
          initial={initial}
          onApply={(bus) => {
            update({ ...trip, dailyKrw: busInfo[bus.line].fare * 2, bus, walking: undefined });
            show(false);
          }}
        />
      )}
      {trip.bus && !open && (
        <small>
          {campusRoute(trip.bus, "to").start.name} → {campusRoute(trip.bus, "to").end.name} · 통학
          시간은 직접 입력하세요.
        </small>
      )}
    </div>
  );
}
