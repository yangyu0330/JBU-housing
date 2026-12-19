import { useState } from "react";
import { Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Numeric } from "@/components/ui/fields";
import { campusPoint, stopPoints } from "@/config/shuttles";
import type { Segment } from "@/domain/journey";
import type { Direction, Stop } from "@/domain/shuttle";
import { type Place, routeOption, type RouteOption } from "@/lib/route-api";
import { duration, won } from "@/lib/format";
import { type Providers, useLookup } from "./use-lookup";

type Props = {
  direction: Direction;
  origin?: Place;
  stop?: Stop;
  label: string;
  segment: Segment;
  update: (segment: Segment) => void;
  pass: boolean;
  providers: Providers;
};
function restoreManual(segment: Segment): Segment {
  return segment.manual ? { ...segment.manual, passKrw: segment.passKrw } : segment;
}
// An explicit restore returns the snapshot taken before selection. Changing
// locations should also keep corrections typed after selecting an estimate.
export function withoutEstimate(segment: Segment): Segment {
  if (!segment.manual) return segment;
  return {
    ...restoreManual(segment),
    ...(segment.corrected?.fareKrw ? { fareKrw: segment.fareKrw } : {}),
    ...(segment.corrected?.durationMin ? { durationMin: segment.durationMin } : {}),
  };
}
function optionText(item: RouteOption) {
  return [
    won(item.fareKrw),
    duration(item.durationMin),
    item.walkMin === undefined ? null : "도보 " + item.walkMin + "분 포함",
    item.transfers === undefined ? null : "환승 " + item.transfers + "회",
  ]
    .filter(Boolean)
    .join(" · ");
}
function point({ lat, lng }: Place) {
  return { lat, lng };
}
export function SegmentEditor({
  direction,
  origin,
  stop,
  label,
  segment,
  update,
  pass,
  providers,
}: Props) {
  const destination = stop ? stopPoints[stop] : campusPoint;
  const [from, to] = direction === "toSchool" ? [origin, destination] : [destination, origin];
  const lookup = useLookup("transit", routeOption, providers);
  const [revision, setRevision] = useState(0);
  const { fareKrw, durationMin, estimate } = segment;
  function select(item?: RouteOption) {
    lookup.reset();
    setRevision((n) => n + 1);
    const previous = withoutEstimate(segment);
    update(
      item
        ? {
            ...segment,
            manual: { fareKrw: previous.fareKrw, durationMin: previous.durationMin },
            corrected: undefined,
            estimate: item,
            fareKrw: item.fareKrw,
            durationMin: item.durationMin,
          }
        : restoreManual(segment),
    );
  }
  function write(patch: Partial<Segment>) {
    update({
      ...segment,
      ...patch,
      corrected: segment.estimate
        ? {
            ...segment.corrected,
            ...("fareKrw" in patch ? { fareKrw: true } : { durationMin: true }),
          }
        : undefined,
    });
  }
  return (
    <div className="substack segment-editor">
      {providers.enabled.transit && from && to && (
        <>
          <small>
            <b>
              {from.label} → {to.label}
            </b>
            <br />
            조회를 누르면 두 지점의 좌표를 ODsay에 보내 이 방향의 대중교통 요금과 예상 시간을
            찾습니다.
          </small>
          <div className="actions">
            {lookup.loading ? (
              <Button size="sm" variant="outline" onClick={lookup.reset}>
                {label} 조회 취소
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void lookup.run({ from: point(from), to: point(to) })}
              >
                <Route />
                {label} 경로 조회
              </Button>
            )}
          </div>
          <div role="status" className="lookup-results substack">
            {lookup.message && <p>{lookup.message}</p>}
            {lookup.items?.map((item, i) => (
              <Button key={i} variant="outline" size="sm" onClick={() => select(item)}>
                <span>{optionText(item)}</span>
                <b>선택</b>
              </Button>
            ))}
          </div>
        </>
      )}
      {estimate && (
        <div className="substack">
          <small>
            ODsay 예상 · {optionText(estimate)}
            {(estimate.fareKrw !== fareKrw || estimate.durationMin !== durationMin) &&
              " · 직접 수정됨"}
          </small>
          <Button variant="ghost" size="sm" onClick={() => select()}>
            조회 전 직접 입력값 복원
          </Button>
        </div>
      )}
      <div className="fields" key={revision} onInput={lookup.reset}>
        <Numeric
          label={stop ? "연결 구간 요금" : "편도 요금"}
          ariaLabel={label + " 요금"}
          value={fareKrw}
          onValue={(fareKrw) => write({ fareKrw })}
        />
        <Numeric
          label={stop ? "연결 구간 시간" : "편도 시간"}
          ariaLabel={label + " 시간"}
          unit="min"
          value={durationMin}
          onValue={(durationMin) => write({ durationMin })}
        />
        {pass && (
          <Numeric
            label="정기권 사용 시 추가 운임"
            ariaLabel={label + " 정기권 추가 운임"}
            value={segment.passKrw}
            onValue={(passKrw) => update({ ...segment, passKrw })}
          />
        )}
      </div>
    </div>
  );
}
