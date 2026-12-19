import { z } from "zod";
import anchors from "../../data/areas.json";
import { directions, serves, stops, type ShuttleTrip } from "@/domain/shuttle";
import reference from "./shuttle-2026-2.json";

export const stopPoints = {
  삼송: anchors.samsong_house,
  원흥: anchors.wonheung_house,
  백석: anchors.baekseok_house,
  대곡: anchors.daegok_villa,
};
export const campusPoint = {
  label: "중부대학교 정류장 (57429)",
  lat: 37.7117333,
  lng: 126.8887833,
  sourceUrl: "https://www.data.go.kr/data/15067528/fileData.do",
};

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .transform((value) => {
    const [hour, minute] = value.split(":").map(Number);
    return hour * 60 + minute;
  });
const days = z.array(z.int().min(1).max(7)).nonempty();
const notice = z.strictObject({
  year: z.int(),
  term: z.union([z.literal(1), z.literal(2)]),
  start: z.iso.date(),
  end: z.iso.date(),
  sourceUrl: z.url({ protocol: /^https$/ }),
  fareKrw: z.int().nonnegative().nullable(),
  weekdays: days,
  routes: z.array(
    z.strictObject({
      stop: z.enum(stops),
      direction: z.enum(directions),
      trips: z.array(
        z.strictObject({
          line: z.string().min(1),
          via: z.boolean().optional(),
          weekdays: days.optional(),
          depart: time,
          arrive: time.optional(),
          durationMin: z.int().positive().optional(),
        }),
      ),
    }),
  ),
});
export function parseNotice(data: unknown): ShuttleTrip[] {
  const { routes, weekdays, ...base } = notice.parse(data);
  if (
    base.end < base.start ||
    Number(base.start.slice(0, 4)) !== base.year ||
    Number(base.end.slice(0, 4)) !== base.year
  )
    throw new Error("셔틀 운행기간을 확인해 주세요.");
  return routes.flatMap(({ trips, direction, stop }) =>
    trips.map((entry): ShuttleTrip => {
      if (
        !serves(stop, direction, entry.via) ||
        (entry.line !== stop && !entry.via) ||
        (entry.arrive !== undefined && entry.arrive <= entry.depart) ||
        (entry.durationMin !== undefined &&
          (entry.depart + entry.durationMin >= 1440 ||
            (entry.arrive !== undefined && entry.depart + entry.durationMin !== entry.arrive)))
      )
        throw new Error("정류장 경유 여부와 셔틀 시각을 확인해 주세요.");
      return {
        ...base,
        stop,
        direction,
        via: entry.via,
        weekdays: entry.weekdays ?? weekdays,
        departMin: entry.depart,
        arriveMin: entry.arrive ?? null,
        durationMin: entry.durationMin ?? null,
        basis: entry.arrive === undefined && entry.durationMin === undefined ? "unknown" : "notice",
      };
    }),
  );
}

// Keep every notice scoped to its own service year, term and operating dates.
export const notices = [...parseNotice(reference)];
export const schoolUrl = reference.sourceUrl;
