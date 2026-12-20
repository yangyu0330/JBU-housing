import records from "@/config/gosiwon.json";
import { busAreas, type BusLine } from "./campus-buses";
import { stopPairs, stopRadius } from "./nearby-stops";
import type { District } from "./housing-market";
export { stopRadius } from "./nearby-stops";

export const facilitySource = records.source;
export const facilityDate = records.asOf;
// One entry per parcel, including all business names at the address.
// Both stops must be close on the same route, including the return trip.
const buildings = busAreas.flatMap((area) =>
  records.parcels
    .filter((p) => p.area === area)
    .map((parcel) => ({
      ...parcel,
      area,
      routes: stopPairs(area, parcel).filter((route) => route.farthest <= stopRadius),
    }))
    .filter((p) => p.routes.length)
    .sort((a, b) => a.routes[0].farthest - b.routes[0].farthest),
);
export type Facility = (typeof buildings)[number];
export function facilities(area?: District, line?: BusLine) {
  const matches = buildings.filter((p) => !area || p.area === area);
  if (!line) return matches;
  return matches
    .map((p) => ({ ...p, routes: p.routes.filter((r) => r.pick.line === line) }))
    .filter((p) => p.routes.length)
    .sort((a, b) => a.routes[0].farthest - b.routes[0].farthest);
}
export const facilityMap = (p: Facility) =>
  "https://map.kakao.com/link/map/" +
  encodeURIComponent("고양시 덕양구 " + p.area + " " + p.lot) +
  "," +
  p.lat +
  "," +
  p.lng;
export const facilitySearch = (p: Facility) =>
  "https://map.naver.com/p/search/" +
  encodeURIComponent("고양시 덕양구 " + p.area + " " + p.lot + " 고시원");

// External references checked on 2026-12-20. Bind each link to both a government
// parcel and a facility on it. An address alone may identify several businesses.
const profiles: Record<string, [string, number]> = {
  "화정동 967-3": ["그린고시텔", 10107],
  "화정동 1145": ["서강고시텔", 2340],
  "화정동 984-9": ["오픈하우스화정역점", 1526],
  "화정동 978-2": ["쉼스테이", 12395],
  "화정동 970-1": ["소호고시텔", 11573],
  "주교동 601-3": ["원당룸고시텔", 4243],
  "주교동 614-2": ["준스테이", 9256],
  "행신동 945-3": ["하늘정원 원룸텔", 9528],
  "행신동 712": ["휴그린빌 리빙텔", 8475],
  "행신동 757-2": ["루미스테이(구 행신리빙텔 2009-54)", 10982],
  "행신동 998-2": ["호영레지던스", 23843],
};
export function facilityProfile(p: Pick<Facility, "area" | "lot" | "names">) {
  const entry = profiles[p.area + " " + p.lot];
  if (!entry || !p.names.includes(entry[0])) return null;
  return { name: entry[0], url: "https://gobang.kr/place/" + entry[1] };
}
