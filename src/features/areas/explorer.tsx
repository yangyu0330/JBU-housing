import { useCallback, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  List,
  Map as MapIcon,
  MapPin,
  PenLine,
  SlidersHorizontal,
} from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Launch } from "../assist/launch";
import { Fold, validate, reveal } from "@/components/ui/fields";
import { Modal } from "@/components/ui/dialog";
import { type MarkerGroup, groupMarkers, summarize } from "@/domain/deals";
import type { RentalChoice, RentalData, Filtered, Filter, AreaSummary } from "@/domain/types";
import { shortWon } from "@/lib/format";
import { canUseMap } from "@/lib/kakao";
import { filterLabel, Filters } from "./filters";
import { AreaDetail } from "./detail";
import { MapView } from "./map";

type Props = {
  candidates?: React.ReactNode;
  savedRides?: (code: string) => React.ReactNode;
  filter: Filter;
  update: (filter: Filter) => void;
  data: RentalData | null;
  filtered: Filtered | null;
  back: () => void;
  add: () => void;
  showBoard: () => void;
  select: (r: RentalChoice, blank?: boolean) => void;
  loading: boolean;
};
export function Explorer({
  filter,
  update,
  data,
  filtered,
  back,
  select,
  add,
  showBoard,
  loading,
  candidates,
  savedRides,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(filter);
  const [map, setMap] = useState(false);
  const [failed, setFailed] = useState(false);
  const [marker, setMarker] = useState<MarkerGroup>();
  const [current, setCurrent] = useState<string>();
  const summaries = useMemo(
    () => (data && filtered ? summarize(data.areas, filtered.deals).filter((g) => g.count) : []),
    [data, filtered],
  );
  const markers = useMemo(
    () => (data ? groupMarkers(data.areas, summaries) : []),
    [data, summaries],
  );
  const total = filtered?.deals.length;
  const mapped = markers.reduce((n, g) => n + g.count, 0);
  const group = summaries.find((s) => s.areaCode === current);
  const area = data?.areas.find((a) => a.areaCode === current);
  const pickMarker = useCallback((m: MarkerGroup) => {
    if (m.groups.length === 1) setCurrent(m.groups[0].areaCode);
    else setMarker(m);
  }, []);
  const onFailure = useCallback(() => {
    setFailed(true);
    setMap(false);
  }, []);
  function valid() {
    if (!validate(ref.current)) return false;
    if (draft.minSqm > draft.maxSqm) {
      reveal(ref.current?.querySelector("input[aria-label='최소 면적']") ?? null);
      return false;
    }
    return true;
  }
  function row(g: AreaSummary) {
    const a = data!.areas.find((a) => a.areaCode === g.areaCode)!;
    return (
      <button
        key={g.areaCode}
        type="button"
        data-area={g.areaCode}
        className="area-row"
        onClick={(event) => {
          if (!valid()) return;
          // A pointer click in WebKit does not focus a button before the dialog opens.
          event.currentTarget.focus({ preventScroll: true });
          setCurrent(g.areaCode);
        }}
      >
        <span>
          {a.name}
          <small>
            {Object.keys(g.byHouse).length > 1 ? "유형 혼합" : Object.keys(g.byHouse)[0]}
            {a.anchor ? " · 셔틀 기준점" : ""}
          </small>
        </span>
        <span>{g.count}건</span>
        <strong>{shortWon(g.rentQuartilesKrw![1])}</strong>
        <ChevronRight />
      </button>
    );
  }
  return (
    <main className="wrap workspace explorer">
      <div className="row">
        <Button
          variant="ghost"
          onClick={() => {
            if (valid()) back();
          }}
        >
          <ArrowLeft />
          이전
        </Button>
        <Button variant="secondary" size="sm" onClick={add}>
          <PenLine />
          직접 입력
        </Button>
      </div>
      <div className="row wrap-row">
        <h1>자취 지역 찾기</h1>
        <Button variant="outline" size="sm" aria-haspopup="dialog" onClick={showBoard}>
          최근 자취방 보기
        </Button>
      </div>
      <Launch page="areas" small>
        AI 동네 추천 지도
      </Launch>
      <div className="card stack" ref={ref}>
        <Fold
          title={
            <>
              <SlidersHorizontal />
              필터 수정
            </>
          }
        >
          <Filters
            filter={draft}
            update={(f) => {
              setDraft(f);
              if (f.minSqm <= f.maxSqm) update(f);
            }}
          />
        </Fold>
        <p className="muted">{filterLabel(filter)} · 신규 계약</p>
        <Fold title="저장한 자취 후보의 편도시간·셔틀">
          <small>직접 지정한 출발지만 비교해요. 과거 거래를 실제 집 위치로 가정하지 않아요.</small>
          {candidates ?? (
            <small>등교일과 자취 후보를 저장하면 경로 조건으로 비교할 수 있어요.</small>
          )}
        </Fold>
        {draft.minSqm > draft.maxSqm && <small>수정 중 · 이전 조건으로 보고 있어요.</small>}
      </div>
      {loading && (
        <p className="card pending" role="status">
          월세 자료를 읽고 있어요.
        </p>
      )}
      {total === 0 && (
        <div className="card stack empty">
          <strong>이 조건으로 신고된 계약을 찾지 못했어요.</strong>
          <p>검색 조건을 넓히거나 직접 찾은 방을 추가해 보세요.</p>
          <Button onClick={add}>자취방 직접 입력</Button>
        </div>
      )}
      {data && filtered && total !== undefined && total > 0 && (
        <>
          <div className="row wrap-row">
            <h2 aria-live="polite">조건에 맞는 과거 계약 {total.toLocaleString("ko-KR")}건</h2>
            <div className="segmented">
              <Toggle
                pressed={!map}
                onClick={() => {
                  setMap(false);
                  setFailed(false);
                }}
              >
                <List />
                목록
              </Toggle>
              <Toggle
                pressed={map}
                onClick={() => {
                  if (valid()) {
                    setFailed(false);
                    setMap(true);
                  }
                }}
              >
                <MapIcon />
                지도
              </Toggle>
            </div>
          </div>
          {failed && (
            <div className="warn row wrap-row">
              <p>지도를 열지 못했어요. 같은 조건의 목록을 유지했어요.</p>
              <Button
                variant="outline"
                onClick={() => {
                  setFailed(false);
                  setMap(true);
                }}
              >
                지도 다시 시도
              </Button>
            </div>
          )}
          <div className={map ? "explore-grid" : ""}>
            {map && (
              <section className="card stack marker-list">
                <h3>
                  <MapPin />
                  셔틀 기준점과 연결된 계약 {mapped}건
                </h3>
                <small>
                  전체 {total}건 중 나머지 {total - mapped}건은 목록에서만 볼 수 있어요. 지도는 셔틀
                  기준점을 표시해요.
                </small>
                {!canUseMap ? (
                  <p className="note">지도 키가 설정되지 않아 기준점별 목록을 표시해요.</p>
                ) : (
                  markers.length > 0 && (
                    <MapView groups={markers} onFailure={onFailure} select={pickMarker} />
                  )
                )}
                <div className="segmented">
                  {markers.map((m) => (
                    <Button
                      key={m.anchor.label}
                      variant="outline"
                      onClick={(event) => {
                        event.currentTarget.focus({ preventScroll: true });
                        pickMarker(m);
                      }}
                    >
                      {m.anchor.label.split("역")[0]} · {m.count}건
                    </Button>
                  ))}
                </div>
                <small>
                  {markers.map((m) => (
                    <a
                      key={m.anchor.label}
                      className="block"
                      href={m.anchor.sourceUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {m.anchor.label}
                    </a>
                  ))}
                  <a
                    href="https://www.openstreetmap.org/copyright"
                    target="_blank"
                    rel="noreferrer"
                  >
                    © OpenStreetMap 기여자
                  </a>
                </small>
              </section>
            )}
            <section className="card list-card">
              <div className="area-row head">
                <span>권역 · 계약 많은 순</span>
                <span>건수</span>
                <span>월세 중앙값</span>
                <span />
              </div>
              {summaries.map(row)}
            </section>
          </div>
          <small>
            자료 기준일 {data.asOf} · 공개 연월 기준 · 실시간 매물과 공실은 확인할 수 없어요.
          </small>
          {marker && (
            <Modal title={marker.anchor.label} onClose={() => setMarker(undefined)}>
              <div className="substack">{marker.groups.map(row)}</div>
            </Modal>
          )}
          {group && area && (
            <AreaDetail
              area={area}
              savedRides={savedRides?.(area.areaCode)}
              group={group}
              snapshot={data.snapshotId}
              deals={filtered.deals.filter((d) => d.areaCode === area.areaCode)}
              select={select}
              close={() => setCurrent(undefined)}
            />
          )}
        </>
      )}
    </main>
  );
}
