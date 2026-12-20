import { type Bound, type BusPick, isBusArea, linesFor, savedBus } from "./campus-buses";
import { district, type District } from "./housing-market";
import { defaultRouteView, type RouteView } from "./route-offers";

export const homeTitle = "집부대 · 중부대 주거비 비교";
export type Neighborhood = {
  area: District;
  view: "route" | "market" | "facilities" | "links";
  bus?: BusPick;
  bound?: Bound;
};
export const defaultNearby: Neighborhood = { area: "화정동", view: "route" };

export function roomTitle(nearby?: Neighborhood) {
  return nearby ? nearby.area + " 동네별로 찾기 · 집부대" : "033번·85번 노선 매물 · 집부대";
}

export function roomSearch(params: Record<string, string | string[] | undefined>): {
  startNearBus: RouteView;
  startNearby?: Neighborhood;
} {
  const { tab, area, line, stopMeters, view, bound, toSeq, fromSeq } = params;
  const selected = line === "033" || line === "85" ? line : null;
  const parsed = district.safeParse(area);
  if (tab === "nearby" && parsed.success) {
    const area = parsed.data;
    const startNearby: Neighborhood = {
      area,
      view: view === "market" || view === "facilities" || view === "links" ? view : "route",
    };
    if (isBusArea(area)) {
      const line = selected && linesFor(area).includes(selected) ? selected : linesFor(area)[0];
      const seq = (v: unknown) =>
        typeof v === "string" && /^\d{1,4}$/.test(v) ? Number(v) : undefined;
      const bus = savedBus.safeParse({ area, line, to: seq(toSeq), from: seq(fromSeq) });
      startNearby.bus = bus.success ? bus.data : { area, line };
      if (bound === "from") startNearby.bound = "from";
    }
    return { startNearBus: defaultRouteView, startNearby };
  }
  return {
    startNearBus: {
      ...defaultRouteView,
      line: selected,
      area:
        typeof area === "string" &&
        isBusArea(area) &&
        (!selected || linesFor(area).includes(selected))
          ? area
          : null,
      wide: stopMeters === "1000",
    },
  };
}

export function roomAddress(url: URL, view: RouteView | null, nearby?: Neighborhood) {
  url.pathname = view ? "/rooms" : "/";
  for (const key of ["line", "stopMeters", "area", "tab", "view", "bound", "toSeq", "fromSeq"])
    url.searchParams.delete(key);
  if (nearby) {
    url.searchParams.set("tab", "nearby");
    url.searchParams.set("area", nearby.area);
    url.searchParams.set("view", nearby.view);
    const bus =
      nearby.bus ??
      (isBusArea(nearby.area) ? { area: nearby.area, line: linesFor(nearby.area)[0] } : undefined);
    if (bus) {
      url.searchParams.set("line", bus.line);
      if (bus.to) url.searchParams.set("toSeq", String(bus.to));
      if (bus.from) url.searchParams.set("fromSeq", String(bus.from));
      if (nearby.bound === "from") url.searchParams.set("bound", "from");
    }
  } else {
    if (view?.line) url.searchParams.set("line", view.line);
    if (view?.wide) url.searchParams.set("stopMeters", "1000");
    if (view?.area) url.searchParams.set("area", view.area);
  }
  return url;
}
