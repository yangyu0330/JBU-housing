import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/housing-facilities/route";
import { facilities, facilityProfile, stopRadius } from "@/lib/facilities";
import { campusRoute, savedBus } from "@/lib/campus-buses";
import { memoPoint, meters, stopPairs } from "@/lib/nearby-stops";

describe("개인 메모의 좌표", () => {
  it("명시한 위치만 사용하고 지도 중심, 범위 밖, 중복 좌표는 적용하지 않는다", () => {
    expect(memoPoint("\n지도 좌표: 37.63475,126.8329667\n")).toEqual({
      lat: 37.63475,
      lng: 126.8329667,
    });
    expect(
      memoPoint("https://new.land.naver.com/rooms?ms=37.63475,126.8329667,16"),
    ).toBeUndefined();
    expect(memoPoint("37.63475,126.8329667")).toBeUndefined();
    expect(memoPoint("좌표 37.111,126.832")).toBeNull();
    expect(memoPoint("좌표 37.63475,127.832")).toBeNull();
    expect(memoPoint("좌표 37.63475,126.832\n좌표 37.638,126.829")).toBeNull();
  });
  it("같은 동네에서도 좌표에 따라 승차장이 바뀌고 고양동에서 더 가까운 노선이 앞선다", () => {
    const h = stopPairs("화정동", { lat: 37.632, lng: 126.833 })[0];
    expect(h.to.stop.no).toBe("19668");
    expect(h.from.stop.no).toBe("57241");
    const g = stopPairs("고양동", { lat: 37.717, lng: 126.902 });
    expect(g.map((r) => r.pick.line)).toEqual(["85", "033"]);
    expect(g[0].farthest).toBeLessThan(150);
    expect(g[1].farthest).toBeGreaterThan(1000);
    expect(campusRoute(g[0].pick, "to").end.no).toBe("57079");
    expect(meters(g[0].to.stop, g[0].to.stop)).toBe(0);
    const far = stopPairs("행신동", { lat: 37.625, lng: 126.845 })[0];
    expect(far.farthest).toBeGreaterThan(stopRadius);
  });
});
describe("학교 노선 주변 고시원", () => {
  it("같은 지번을 묶고 같은 노선의 등하교 정류장이 모두 거리 안인 경우만 남긴다", () => {
    const all = facilities();
    expect(all.length).toBe(39);
    expect(new Set(all.map((p) => p.area + p.lot)).size).toBe(all.length);
    expect(new Set(all.map((p) => p.area)).size).toBe(7);
    expect(facilities("화정동")).toHaveLength(14);
    expect(facilities("삼송동", "033")).toHaveLength(2);
    expect(facilities("삼송동", "85")).toHaveLength(0);
    expect(facilities("화정동").find((p) => p.lot === "970-1")?.names).toHaveLength(2);
    for (const p of all) {
      expect(p.routes.length).toBeGreaterThan(0);
      for (const { pick, to, from } of p.routes) {
        expect(savedBus.safeParse(pick).success).toBe(true);
        expect(pick.area).toBe(p.area);
        expect(Math.max(to.distance, from.distance)).toBeLessThanOrEqual(stopRadius);
        expect(campusRoute(pick, "to").start).toEqual(to.stop);
        expect(campusRoute(pick, "from").end).toEqual(from.stop);
      }
    }
  });
  it("고방 링크는 지번과 시설명이 둘 다 일치하는 경우에만 연결한다", async () => {
    const references = facilities().flatMap((p) => facilityProfile(p) ?? []);
    expect(new Set(references.map((p) => p.url)).size).toBe(11);
    expect(references.every((p) => /^https:\/\/gobang\.kr\/place\/[1-9]\d*$/.test(p.url))).toBe(
      true,
    );
    const two = facilities("화정동").find((p) => p.lot === "970-1")!;
    expect(facilityProfile(two)).toEqual({
      name: "소호고시텔",
      url: "https://gobang.kr/place/11573",
    });
    expect(facilityProfile({ ...two, names: ["한성고시원"] })).toBeNull();
    expect(facilityProfile({ ...two, area: "삼송동" })).toBeNull();
    const response = await GET(new Request("http://localhost/api/housing-facilities?line=85"));
    const data = await response.json();
    expect(data.availability).toBe("unknown");
    expect(JSON.stringify(data)).toContain("gobang.kr/place/10107");
    expect(JSON.stringify(data)).not.toContain("rentKrw");
  });
  it("API에서 공실·가격을 추정하지 않으며 중복된 입력과 잘못된 정류장을 거부한다", async () => {
    const call = (q: string) => GET(new Request("http://localhost/api/housing-facilities?" + q));
    const body = await (await call("area=삼송동&line=033")).json();
    expect(body).toMatchObject({
      asOf: "2026-08-24",
      availability: "unknown",
      maxStraightLineMeters: 600,
    });
    expect(body.parcels[0].routes[0].to.stop.no).toBe("19254");
    expect(JSON.stringify(body)).not.toContain("rentKrw");
    expect((await call("area=삼송동&area=화정동")).status).toBe(400);
    expect((await call("area=서울")).status).toBe(400);
    expect(savedBus.safeParse({ area: "화정동", line: "85", to: 1 }).success).toBe(false);
    expect(savedBus.safeParse({ area: "화정동", line: "033" }).success).toBe(false);
  });
});
