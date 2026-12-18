import { describe, it, expect } from "vitest";
import { demoInput } from "@/config";
import { defaultFilter, filterDeals, groupMarkers, summarize, sourceIssue } from "@/domain/deals";
import { parseRentalData } from "@/lib/rental-data";
import { data, filtered, run, front } from "./support";
import { buildLeaseLedger } from "@/domain/lease";

const group = (area: string, deals = filtered.deals) =>
  summarize(data.areas, deals).find((g) => g.areaCode === area)!;
describe("거래 자료", () => {
  it("D01 · 신규 계약, 기본 표본과 기간", () => {
    expect(data.deals).toHaveLength(1721);
    expect(data.deals.filter((d) => d.contract === "신규")).toHaveLength(1386);
    expect(
      ["all", 12, 24].map(
        (term) =>
          filterDeals(data.deals, { ...defaultFilter, term: term as "all" | number }).length,
      ),
    ).toEqual([1020, 678, 280]);
  });
  it("D02 · 경계 포함과 단기", () => {
    const { filter } = demoInput();
    expect(
      (["all", 12, "short"] as const).map(
        (term) => filterDeals(data.deals, { ...filter, term }).length,
      ),
    ).toEqual([353, 132, 3]);
    expect(filterDeals(data.deals, { ...filter, maxRentKrw: 0 })).toHaveLength(0);
  });
  it("D03 · 표본과 대표 조합, 셔틀 기준점", () => {
    expect(
      ["campus_front", "goyang", "baekseok_officetel"].map((a) => [
        group(a).count,
        group(a).mode?.count,
      ]),
    ).toEqual([
      [19, 16],
      [27, 6],
      [44, 21],
    ]);
    expect(group("baekseok_officetel").rentQuartilesKrw?.[1]).toBe(485000);
    expect(group("baekseok_officetel").mode?.rentKrw).toBe(500000);
    expect(
      groupMarkers(data.areas, summarize(data.areas, filtered.deals)).map((m) => m.count),
    ).toEqual([57, 2, 2]);
  });
  it("D04 · 표본 단계", () => {
    const sample = filtered.deals.filter((d) => d.areaCode === "goyang");
    expect([0, 1, 9, 10, 19, 20].map((n) => group("goyang", sample.slice(0, n)).band)).toEqual([
      "none",
      "sparse",
      "sparse",
      "limited",
      "limited",
      "usable",
    ]);
    expect(group("goyang", [])).toMatchObject({ mode: null, rentQuartilesKrw: null });
  });
  it("D05 · 선형 보간과 대표 동률", () => {
    const sample = [400000, 300000].map((rentKrw, i) => ({
      ...data.deals[0],
      id: String(i),
      rentKrw,
    }));
    expect(group(sample[0].areaCode, sample)).toMatchObject({
      rentQuartilesKrw: [325000, 350000, 375000],
      mode: { rentKrw: 300000 },
    });
  });
  it("D06 · 0원과 기간 미상, 중복과 형식 오류", () => {
    expect(data.deals.some((d) => d.depositKrw === 0)).toBe(true);
    expect(data.deals.filter((d) => d.months === null)).toHaveLength(8);
    expect(data.areas.find((a) => a.areaCode === "campus_front")?.anchor).toBeNull();
    const bad = structuredClone(data);
    bad.deals[0].id = bad.deals[1].id;
    expect(() => parseRentalData(bad)).toThrow();
    expect(() => parseRentalData({ ...data, version: 2 })).toThrow();
    expect(() => parseRentalData({ ...data, deals: [] })).toThrow();
  });
  it("D07 · 가격이 같은 다른 거래로 자동 대체하지 않음", () => {
    const input = demoInput(),
      room = input.rent.choices[0];
    const small = {
      ...filtered,
      deals: filterDeals(filtered.deals, { ...input.filter, maxSqm: 25 }),
    };
    expect(group("campus_front", small.deals).mode?.count).toBe(15);
    expect(sourceIssue(room, small)).toBeNull();
    room.source = { kind: "deal", snapshotId: data.snapshotId, dealId: "20261219-41281-C-03864" };
    expect(sourceIssue(room, small)).toBe("outOfFilter");
    expect(sourceIssue(room, { ...filtered, snapshotId: "new" })).toBe("versionChanged");
    expect(sourceIssue(room, null)).toBe("noData");
    expect(run(input).base.rows.some((r) => r.id === front)).toBe(true);
    expect(buildLeaseLedger(room, "2027-03", [], null)?.months).toHaveLength(12);
  });
  it("D08 · 관산동 필터별 집계", () => {
    expect(
      ([12, "all"] as const).map((term) => {
        const g = group("gwansan", filterDeals(data.deals, { ...defaultFilter, term }));
        return [g.count, g.rentQuartilesKrw?.[1]];
      }),
    ).toEqual([
      [5, 470000],
      [28, 350000],
    ]);
  });
  it("D09 · 유형 혼합과 면적 기준", () => {
    expect(group("goyang").byHouse).toEqual({ 연립다세대: 19, 단독다가구: 8 });
    const houses = filterDeals(data.deals, { ...demoInput().filter, house: "단독다가구" }).filter(
      (d) => d.areaCode === "goyang",
    );
    expect(houses).toHaveLength(8);
    expect(houses.every((d) => d.basis === "계약면적" && d.leaseStartYm && d.leaseEndYm)).toBe(
      true,
    );
  });
});
