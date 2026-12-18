import type { Area, AreaSummary, Deal, Filter, Filtered, Omission, RentalChoice } from "./types";

export const defaultFilter: Filter = {
  maxDepositKrw: 10_000_000,
  maxRentKrw: null,
  term: 12,
  house: null,
  minSqm: 10,
  maxSqm: 33,
};

export function filterDeals(deals: Deal[], filter: Filter) {
  const { maxDepositKrw, maxRentKrw, minSqm, maxSqm, term, house } = filter;
  if (minSqm > maxSqm) throw new Error("최소 면적이 최대 면적보다 커요.");
  return deals.filter(
    (d) =>
      d.contract === "신규" &&
      (maxDepositKrw === null || d.depositKrw <= maxDepositKrw) &&
      (maxRentKrw === null || d.rentKrw <= maxRentKrw) &&
      d.sqm >= minSqm &&
      d.sqm <= maxSqm &&
      (house === null || house === d.house) &&
      (term === "all" ||
        (term === "short"
          ? d.months !== null && d.months >= 1 && d.months <= 4
          : d.months === term)),
  );
}
export function summarize(areas: Area[], filtered: Deal[]): AreaSummary[] {
  const groups = new Map<string, Deal[]>();
  for (const d of filtered) {
    if (!groups.has(d.areaCode)) groups.set(d.areaCode, []);
    groups.get(d.areaCode)!.push(d);
  }
  return areas
    .map(({ areaCode }): AreaSummary => {
      const rows = groups.get(areaCode) ?? [];
      const count = rows.length;
      const byHouse: AreaSummary["byHouse"] = {};
      const pairs = new Map<string, NonNullable<AreaSummary["mode"]>>();
      for (const { house, depositKrw, rentKrw } of rows) {
        byHouse[house] = (byHouse[house] ?? 0) + 1;
        const key = depositKrw + "/" + rentKrw;
        pairs.set(key, { depositKrw, rentKrw, count: (pairs.get(key)?.count ?? 0) + 1 });
      }
      if (!count)
        return { areaCode, count, byHouse, band: "none", rentQuartilesKrw: null, mode: null };
      const rents = rows.map((d) => d.rentKrw).sort((a, b) => a - b);
      function quantile(p: number) {
        const h = (count - 1) * p,
          i = Math.floor(h);
        return rents[i] + (rents[Math.ceil(h)] - rents[i]) * (h - i);
      }
      const median = quantile(0.5);
      const [mode] = [...pairs.values()].sort(
        (a, b) =>
          b.count - a.count ||
          Math.abs(a.rentKrw - median) - Math.abs(b.rentKrw - median) ||
          a.depositKrw - b.depositKrw ||
          a.rentKrw - b.rentKrw,
      );
      return {
        areaCode,
        count,
        byHouse,
        band: count >= 20 ? "usable" : count >= 10 ? "limited" : "sparse",
        rentQuartilesKrw: [quantile(0.25), median, quantile(0.75)],
        mode,
      };
    })
    .sort((a, b) => b.count - a.count || a.areaCode.localeCompare(b.areaCode, "en"));
}

export function sourceIssue(
  room: RentalChoice,
  filtered: Filtered | null,
): Omission["reason"] | null {
  const { source } = room;
  if (source.kind === "manual") return null;
  if (!filtered) return "noData";
  if (source.snapshotId !== filtered.snapshotId) return "versionChanged";
  const found = filtered.deals.some((d) =>
    source.kind === "deal"
      ? d.id === source.dealId
      : d.areaCode === room.areaCode &&
        d.depositKrw === room.depositKrw &&
        d.rentKrw === room.rentKrw &&
        d.months === source.months,
  );
  return found ? null : "outOfFilter";
}

export type MarkerGroup = {
  anchor: NonNullable<Area["anchor"]>;
  count: number;
  groups: AreaSummary[];
};
export function groupMarkers(areas: Area[], summaries: AreaSummary[]) {
  const markers = new Map<string, MarkerGroup>();
  for (const group of summaries) {
    const anchor = areas.find((a) => a.areaCode === group.areaCode)?.anchor;
    if (!anchor || !group.count) continue;
    const marker = markers.get(anchor.label) ?? { anchor, count: 0, groups: [] };
    marker.count += group.count;
    marker.groups.push(group);
    markers.set(anchor.label, marker);
  }
  return [...markers.values()];
}
