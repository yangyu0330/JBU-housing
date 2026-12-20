import { z } from "zod";
import {
  busInfo,
  busCheck,
  type BusLine,
  type CampusRoute,
  type BusCheck,
} from "@/lib/campus-buses";
import { providerAllowed } from "./deployment";
import { readPublic } from "./public-source";

const numeric = z.union([z.int(), z.string().regex(/^\d+$/).transform(Number)]);
const stop = z.object({ stationSeq: numeric, stationId: numeric });
const arrival = z.object({
  routeId: numeric,
  stationId: numeric,
  staOrder: numeric,
  predictTime1: z.unknown(),
  predictTime2: z.unknown().optional(),
});
type Stops = z.infer<typeof stop>[];
type Arrivals = z.infer<typeof arrival>[];
function records(raw: string, name: "busRouteStationList" | "busArrivalList") {
  const body = JSON.parse(raw);
  const { msgBody, msgHeader } = body.response ?? body;
  if (!["00", "0"].includes(String(msgHeader?.resultCode))) throw new Error("GBIS");
  const rows = msgBody?.[name];
  if (rows == null) throw new Error("GBIS missing");
  return Array.isArray(rows) ? rows : [rows];
}
const minute = z
  .union([
    z.int(),
    z
      .string()
      .regex(/^\d{1,3}$/)
      .transform(Number),
  ])
  .pipe(z.int().min(0).max(240));
export function matchArrivals(rows: Arrivals, route: CampusRoute) {
  const row = rows.find(
    (r) =>
      r.routeId === busInfo[route.line].id &&
      r.stationId === route.start.id &&
      r.staOrder === route.start.seq,
  );
  if (!row) return [];
  return [row.predictTime1, row.predictTime2].flatMap((m) => {
    const parsed = minute.safeParse(m);
    return parsed.success ? [parsed.data] : [];
  });
}

class Denied extends Error {}
type Permit = () => Promise<boolean>;
function timed<K, T>(
  ttl: number,
  read: (key: K, permit?: Permit) => Promise<T>,
  clock: () => number,
) {
  const cache = new Map<K, { at: number; task: Promise<T> }>();
  return (key: K, permit?: Permit) => {
    const hit = cache.get(key);
    if (hit && clock() - hit.at < ttl) return hit.task;
    const value = { at: clock(), task: read(key, permit) };
    cache.set(key, value);
    void value.task.catch((error) => {
      if (error instanceof Denied) {
        if (cache.get(key) === value) cache.delete(key);
        return;
      }
      value.at = clock() - ttl + Math.min(ttl, 60000);
    });
    return value.task;
  };
}
export function makeBusCheck(key: () => string | undefined, read = readPublic, clock = Date.now) {
  let windowStart = 0,
    uses = 0;
  async function get(service: string, params: Record<string, string>, permit?: Permit) {
    if (permit && !(await permit())) throw new Denied();
    // Only fixed route and stop IDs can spend the server's public-data quota.
    if (clock() - windowStart >= 3600000) {
      windowStart = clock();
      uses = 0;
    }
    if (++uses > 300) throw new Error("GBIS busy");
    const url = new URL("https://apis.data.go.kr/6410000/" + service);
    url.search = new URLSearchParams({
      serviceKey: key()!.trim(),
      format: "json",
      ...params,
    }).toString();
    const body = await read(url.href, AbortSignal.timeout(4500), undefined, 500000);
    if (!body) throw new Error("GBIS empty");
    return body;
  }
  const stations = timed<BusLine, Stops>(
    6 * 3600000,
    async (line, permit) => {
      const raw = await get(
        "busrouteservice/v2/getBusRouteStationListv2",
        {
          routeId: String(busInfo[line].id),
        },
        permit,
      );
      return z.array(stop).min(2).max(400).parse(records(raw, "busRouteStationList"));
    },
    clock,
  );
  const forecasts = timed<number, { at: number; rows: Arrivals }>(
    30000,
    async (id, permit) => {
      const raw = await get(
        "busarrivalservice/v2/getBusArrivalListv2",
        { stationId: String(id) },
        permit,
      );
      return { at: clock(), rows: z.array(arrival).max(300).parse(records(raw, "busArrivalList")) };
    },
    clock,
  );
  return async (route: CampusRoute, permit?: Permit): Promise<BusCheck> => {
    const result = (
      state: BusCheck["state"],
      arrivals: BusCheck["arrivals"] = null,
      at = clock(),
    ) => busCheck.parse({ checkedAt: new Date(at).toISOString(), state, arrivals });
    if (!key()?.trim()) return result("reference");
    try {
      const latest = await stations(route.line, permit);
      const match = route.stops.every((s) =>
        latest.some((b) => s.seq === b.stationSeq && s.id === b.stationId),
      );
      if (!match) return result("changed");
      try {
        const forecast = await forecasts(route.start.id, permit);
        return result("current", matchArrivals(forecast.rows, route), forecast.at);
      } catch {
        return result("current");
      }
    } catch {
      return result("unavailable");
    }
  };
}
export const checkBus = makeBusCheck(() =>
  providerAllowed("bus") ? process.env.GBIS_SERVICE_KEY : undefined,
);
