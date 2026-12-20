import { z } from "zod";
import data from "@/config/campus-bus-stops.json";
import { type District } from "./housing-market";

export const busAsOf = "2026-12-20";
export const fareSource =
  "https://www.goyang.go.kr/www/www03/www03_4/www03_4_10/www03_4_10_tab1.jsp";
export const busInfo = {
  "033": { id: 241328006, kind: "마을", fare: 1650 },
  "85": { id: 218000001, kind: "좌석", fare: 2650 },
} as const;
export type BusLine = keyof typeof busInfo;
export type Bound = "to" | "from";
export type BusStop = {
  seq: number;
  id: number;
  no: string;
  name: string;
  lat: number;
  lng: number;
};
export const busAreas = [
  "화정동",
  "삼송동",
  "신원동",
  "고양동",
  "관산동",
  "대자동",
  "성사동",
  "주교동",
  "행신동",
  "토당동",
  "동산동",
  "원흥동",
  "지축동",
  "벽제동",
] as const satisfies readonly District[];
export type BusArea = (typeof busAreas)[number];
// Sequence numbers are directional. The school lies in the middle of route 85.
// The two numbers per preset denote the neighborhood stops for school / home.
const pairs: Record<BusArea, Partial<Record<BusLine, [number, number]>>> = {
  화정동: { "85": [100, 57] },
  삼송동: { "033": [59, 26] },
  동산동: { "033": [59, 26] },
  원흥동: { "033": [54, 31] },
  지축동: { "033": [60, 25] },
  벽제동: { "85": [8, 147] },
  신원동: { "033": [63, 22] },
  고양동: { "033": [73, 10], "85": [12, 143] },
  관산동: { "85": [121, 35] },
  대자동: { "85": [127, 28], "033": [66, 18] },
  성사동: { "85": [106, 51] },
  주교동: { "85": [107, 50] },
  행신동: { "85": [96, 61] },
  토당동: { "85": [89, 68] },
};
export function isBusArea(value?: string): value is BusArea {
  return !!value && Object.hasOwn(pairs, value);
}
export function linesFor(area: BusArea) {
  return (["033", "85"] as const).filter((line) => !!pairs[area][line]);
}
export const lineStops = (line: BusLine): BusStop[] =>
  data[line].map(([seq, id, no, name, lat, lng]) => ({
    seq: Number(seq),
    id: Number(id),
    no: String(no),
    name: String(name),
    lat: Number(lat),
    lng: Number(lng),
  }));
export function busOptions(area: BusArea, line: BusLine, bound: Bound) {
  const preset = pairs[area][line];
  if (!preset) throw new Error("not on route");
  const inbound = bound === "to";
  // Route 85 passes the campus between the Goyang/Byeokje and Hwajeong sides.
  const north = area === "고양동" || area === "벽제동";
  const toGoyang = north ? !inbound : inbound;
  const [start, end] =
    line === "033"
      ? inbound
        ? [42, 82]
        : [1, 41]
      : north
        ? inbound
          ? [1, 22]
          : [133, 154]
        : inbound
          ? [89, 133]
          : [22, 68];
  const direction =
    line === "033"
      ? inbound
        ? "중부대학교"
        : "송강마을"
      : toGoyang
        ? "고양동종점.로뎀빌라"
        : "송정역";
  const stops = lineStops(line).filter((s) => s.seq >= start && s.seq <= end);
  return {
    direction,
    options: inbound ? stops.slice(0, -1) : stops.slice(1),
    campus: inbound ? stops[stops.length - 1] : stops[0],
    preset: preset[inbound ? 0 : 1],
  };
}
export type BusPick = { area: BusArea; line: BusLine; to?: number; from?: number };
export const savedBus = z
  .strictObject({
    area: z.enum(busAreas),
    line: z.enum(["033", "85"]),
    to: z.int().positive().optional(),
    from: z.int().positive().optional(),
  })
  .refine(
    (pick) =>
      linesFor(pick.area).includes(pick.line) &&
      (["to", "from"] as const).every(
        (bound) =>
          pick[bound] === undefined ||
          busOptions(pick.area, pick.line, bound).options.some((s) => s.seq === pick[bound]),
      ),
  );
export function campusRoute(pick: BusPick, bound: Bound) {
  const { line, area } = pick;
  const { direction, options, campus, preset } = busOptions(area, line, bound);
  const selected = options.find((s) => s.seq === (pick[bound] ?? preset));
  if (!selected) throw new Error("invalid stop");
  const start = bound === "to" ? selected : campus;
  const end = bound === "to" ? campus : selected;
  const stops = lineStops(line).filter((s) => s.seq >= start.seq && s.seq <= end.seq);
  return { area, line, bound, direction, stops, start, end, fare: busInfo[line].fare };
}
export type CampusRoute = ReturnType<typeof campusRoute>;
export const busCheck = z.strictObject({
  checkedAt: z.iso.datetime(),
  state: z.enum(["reference", "changed", "unavailable", "current"]),
  arrivals: z.array(z.int().min(0).max(240)).max(2).nullable(),
});
export type BusCheck = z.infer<typeof busCheck>;
export const busQuery = z
  .strictObject({
    area: z.enum(busAreas),
    line: z.enum(["033", "85"]),
    bound: z.enum(["to", "from"]),
    seq: z
      .string()
      .regex(/^[1-9]\d{0,2}$/)
      .optional(),
  })
  .refine(
    ({ area, line, bound, seq }) =>
      linesFor(area).includes(line) &&
      (!seq || busOptions(area, line, bound).options.some((stop) => stop.seq === Number(seq))),
  );
export const stopLink = (stop: BusStop) =>
  "https://map.kakao.com/link/map/" +
  encodeURIComponent(stop.name + " (" + stop.no + ")") +
  "," +
  stop.lat +
  "," +
  stop.lng;
export const nextBusLink = (stop: BusStop) => "https://tagobus.com/stop/31100/GGB" + stop.id;
type Point = Pick<BusStop, "lat" | "lng" | "name"> & { no?: string };
const locationLabel = (point: Point) =>
  encodeURIComponent(point.name + (point.no ? " (" + point.no + ")" : "")) +
  "," +
  point.lat +
  "," +
  point.lng;
export function directionsLink(mode: "walk" | "traffic", start: Point, end: Point) {
  return (
    "https://map.kakao.com/link/by/" + mode + "/" + locationLabel(start) + "/" + locationLabel(end)
  );
}
