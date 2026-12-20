import { useState } from "react";
import { BusFront, ExternalLink, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { busAreas, directionsLink, type BusArea, type BusPick } from "@/lib/campus-buses";
import {
  facilities,
  facilityDate,
  facilityMap,
  facilityProfile,
  facilitySearch,
  facilitySource,
  stopRadius,
  type Facility,
} from "@/lib/facilities";
import type { District } from "@/lib/housing-market";
import type { RentalChoice } from "@/domain/types";
import { newRoom, uniqueId } from "../compare/model";

function FacilityLinks({ parcel }: { parcel: Facility }) {
  const profile = facilityProfile(parcel);
  return (
    <>
      {profile && (
        <a className="board-link" href={profile.url} target="_blank" rel="noreferrer">
          {parcel.names.length > 1 ? profile.name + " · " : ""}고방 시설 정보 <ExternalLink />
        </a>
      )}
      <a className="board-link" href={facilitySearch(parcel)} target="_blank" rel="noreferrer">
        네이버 지도에서 찾기 <ExternalLink />
      </a>
    </>
  );
}

export function FacilitiesPanel({
  area,
  focus,
  route,
  choose,
}: {
  area: District;
  focus: (area: BusArea) => void;
  route: (bus: BusPick) => void;
  choose: (room: RentalChoice, blank: boolean) => void;
}) {
  const [limit, show] = useState(4);
  const found = facilities(area);
  function quote(p: Facility) {
    const room = newRoom(uniqueId("room"));
    room.name = (p.area + " " + p.names[0]).slice(0, 28);
    room.facility = { area: p.area, lot: p.lot };
    room.suggestedBus = p.routes[0].pick;
    choose(room, true);
  }
  return (
    <section className="substack" aria-label="정류장 주변 고시원">
      <h3>
        {area} 고시원 · 주소 {found.length}곳
      </h3>
      <small>
        <a className="inline-source" href={facilitySource} target="_blank" rel="noreferrer">
          경기도 고시원 현황
        </a>{" "}
        {facilityDate} 기준. 영업·공실·가격은 직접 확인하세요.
      </small>
      <p className="note">
        {found.length
          ? "등하교 정류장이 모두 직선 " +
            stopRadius +
            "m 안에 있는 주소예요. 정류장을 누르면 카카오맵에서 걷는 길을 볼 수 있어요."
          : "이 동네는 좌표와 정류장 거리 조건을 충족한 주소가 없어요. 다른 동네를 선택해 보세요."}
      </p>
      {found.length > 0 && (
        <small>양쪽 중 더 먼 정류장까지의 거리가 짧은 순 · 같은 지번은 함께 표시</small>
      )}
      {found.slice(0, limit).map((p) => (
        <article className="post-card" key={p.lot} aria-label={p.names.join(" · ")}>
          <div className="row wrap-row">
            <h4>{p.names.join(" · ")}</h4>
            <a className="board-link" href={facilityMap(p)} target="_blank" rel="noreferrer">
              <MapPin />
              {p.area} {p.lot}
            </a>
          </div>
          {p.routes.map(({ pick, to, from }) => (
            <div className="facility-stops" key={pick.line}>
              <div>
                <a
                  href={directionsLink("walk", { ...p, name: p.area + " " + p.lot }, to.stop)}
                  target="_blank"
                  rel="noreferrer"
                >
                  등교 · {to.stop.name} 약 {to.distance}m <ExternalLink />
                </a>
                <a
                  href={directionsLink("walk", from.stop, { ...p, name: p.area + " " + p.lot })}
                  target="_blank"
                  rel="noreferrer"
                >
                  하교 · {from.stop.name} 약 {from.distance}m <ExternalLink />
                </a>
              </div>
              <Button size="sm" variant="secondary" onClick={() => route(pick)}>
                <BusFront />
                {pick.line}번 경로
              </Button>
            </div>
          ))}
          <div className="row wrap-row">
            <FacilityLinks parcel={p} />
            <Button size="sm" variant="outline" aria-haspopup="dialog" onClick={() => quote(p)}>
              확인한 가격 입력
            </Button>
          </div>
        </article>
      ))}
      {limit < found.length && (
        <Button variant="outline" onClick={() => show(limit + 5)}>
          다른 주소 더 보기 · {found.length - limit}곳 남음
        </Button>
      )}
      <h4>다른 동네 고시원</h4>
      <div className="facility-grid">
        {busAreas.map((a) => {
          const n = facilities(a).length;
          return n && a !== area ? (
            <Button key={a} size="sm" variant="outline" onClick={() => focus(a)}>
              {a} {n}곳
            </Button>
          ) : null;
        })}
      </div>
    </section>
  );
}
