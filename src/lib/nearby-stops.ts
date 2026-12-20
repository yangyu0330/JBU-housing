import { busOptions, linesFor, type BusArea, type BusLine, type BusStop } from "./campus-buses";
export type Coordinates = { lat: number; lng: number };
export const stopRadius = 600;
export function meters(p: Coordinates, stop: BusStop) {
  const rad = Math.PI / 180;
  const d =
    Math.sin(((stop.lat - p.lat) * rad) / 2) ** 2 +
    Math.cos(stop.lat * rad) *
      Math.cos(p.lat * rad) *
      Math.sin(((stop.lng - p.lng) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(d));
}

function closest(p: Coordinates, stops: BusStop[]) {
  const stop = stops.reduce((best, next) => (meters(p, next) < meters(p, best) ? next : best));
  return { stop, distance: Math.ceil(meters(p, stop)) };
}

export function nearby(area: BusArea, line: BusLine, parcel: Coordinates) {
  const to = closest(parcel, busOptions(area, line, "to").options);
  const from = closest(parcel, busOptions(area, line, "from").options);
  return {
    pick: { area, line, to: to.stop.seq, from: from.stop.seq },
    to,
    from,
    farthest: Math.max(to.distance, from.distance),
  };
}

// Rank by the longer of the two walks. Both directions must be on one line.
export function stopPairs(area: BusArea, point: Coordinates) {
  return linesFor(area)
    .map((line) => nearby(area, line, point))
    .sort((a, b) => a.farthest - b.farthest);
}

// Accept a deliberate line in a personal memo. A Naver map's center is not
// the position of the advertised room. No address or link is geocoded here.
export function memoPoint(block: string): Coordinates | null | undefined {
  const entries = block
    .normalize("NFKC")
    .split(/\r?\n/)
    .filter((line) => /^\s*(?:지도\s*)?좌표(?:\s|:)/.test(line));
  if (!entries.length) return undefined;
  if (entries.length !== 1) return null;
  const m = entries[0]
    .trim()
    .match(/^(?:지도\s*)?좌표\s*:?\s*(37\.\d{3,9})\s*,\s*(12[67]\.\d{3,9})$/);
  if (!m) return null;
  const lat = Number(m[1]),
    lng = Number(m[2]);
  return lat > 37.5 && lat < 37.85 && lng > 126.65 && lng < 127.1 ? { lat, lng } : null;
}
