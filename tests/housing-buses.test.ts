import { describe, expect, it, vi } from "vitest";
import {
  campusRoute,
  busAreas,
  linesFor,
  busOptions,
  busQuery,
  directionsLink,
} from "@/lib/campus-buses";
import { makeBusCheck } from "@/server/campus-buses";
import { GET } from "@/app/api/campus-buses/route";

const route = campusRoute({ area: "화정동", line: "85" }, "to");
const stations = {
  busRouteStationList: route.stops.map((p) => ({ stationSeq: p.seq, stationId: p.id })),
};
const forecast = {
  routeId: "218000001",
  stationId: 218001149,
  staOrder: "100",
  predictTime1: "3",
  predictTime2: 15,
};
const json = (msgBody: object) =>
  JSON.stringify({ response: { msgHeader: { resultCode: 0 }, msgBody } });

describe("고양캠퍼스 노선 양방향", () => {
  it("경로 링크는 현재 방향의 실제 출발·도착 좌표와 정류장 번호를 전달한다", () => {
    const home = campusRoute({ area: "화정동", line: "85" }, "from");
    const link = decodeURIComponent(directionsLink("traffic", home.start, home.end));
    expect(link).toBe(
      "https://map.kakao.com/link/by/traffic/중부대학교입구 (57079)," +
        home.start.lat +
        "," +
        home.start.lng +
        "/화정역3호선 (57240)," +
        home.end.lat +
        "," +
        home.end.lng,
    );
    expect(directionsLink("walk", { ...home.end, name: "A/B#2" }, home.start)).toContain(
      "/walk/A%2FB%232",
    );
  });
  it("화정과 고양동에서 85번의 방향이 반대이고 삼송에서는 033번을 이용한다", () => {
    const home = campusRoute({ area: "화정동", line: "85" }, "from");
    expect([route.start.no, route.end.no, route.stops.length, route.fare]).toEqual([
      "57389",
      "57078",
      34,
      2650,
    ]);
    expect([home.start.no, home.end.no, home.direction]).toEqual(["57079", "57240", "송정역"]);
    const g = campusRoute({ area: "고양동", line: "85" }, "to");
    expect([g.start.no, g.end.no, g.direction]).toEqual(["19281", "57079", "송정역"]);
    const other = campusRoute({ area: "삼송동", line: "033" }, "to");
    expect([other.start.no, other.end.no, other.fare]).toEqual(["19654", "57429", 1650]);
    expect(campusRoute({ area: "삼송동", line: "033", to: 58 }, "to").start.no).toBe("19254");
    expect(campusRoute({ area: "삼송동", line: "033" }, "from").end.no).toBe("57439");
    expect(busQuery.safeParse({ area: "삼송동", line: "85", bound: "to" }).success).toBe(false);
  });
  it("삼송역 건너편과 벽제동에서도 학교 방향의 승하차 순번을 구별한다", () => {
    for (const [area, stop, home] of [
      ["동산동", "19654", "57439"],
      ["원흥동", "19588", "19589"],
      ["지축동", "19264", "19263"],
    ] as const) {
      const to = campusRoute({ area, line: "033" }, "to");
      const from = campusRoute({ area, line: "033" }, "from");
      expect([to.start.no, from.end.no, to.end.no]).toEqual([stop, home, "57429"]);
    }
    const p = { area: "벽제동", line: "85" } as const;
    const to = campusRoute(p, "to");
    const from = campusRoute(p, "from");
    expect([to.start.no, to.end.no, to.direction]).toEqual(["19272", "57079", "송정역"]);
    expect([from.start.no, from.end.no]).toEqual(["57078", "19273"]);
    expect(busQuery.safeParse({ ...p, bound: "to", seq: "100" }).success).toBe(false);
  });
  it("전체 동네의 선택 가능한 정류장 순서와 교내·입구 구분을 유지한다", () => {
    for (const area of busAreas)
      for (const line of linesFor(area))
        for (const bound of ["to", "from"] as const) {
          const options = busOptions(area, line, bound);
          expect(options.options.some((p) => p.seq === options.preset)).toBe(true);
          for (const s of options.options) {
            const { stops, start, end } = campusRoute({ area, line, [bound]: s.seq }, bound);
            expect(start.seq).toBeLessThan(end.seq);
            expect(stops.length).toEqual(end.seq - start.seq + 1);
            expect((bound === "to" ? end : start).name).toBe(
              line === "033" ? "중부대학교" : "중부대학교입구",
            );
            expect(s.no).toMatch(/^\d{5}$/);
            expect(s.lat).toBeGreaterThan(37);
            expect(s.lng).toBeGreaterThan(126);
          }
        }
  });
  it("불가능한 경로와 외부 주소를 거절한다", async () => {
    const get = (q: string) => GET(new Request("http://localhost/api/campus-buses?" + q));
    for (const q of [
      "area=고양동&line=033&bound=to&seq=12",
      "line=85&area=삼송동&bound=to",
      "area=화정동&line=85&bound=from&url=https://elsewhere.invalid",
    ])
      expect((await get(q)).status).toBe(400);
    expect((await (await get("")).json()).areas).toHaveLength(busAreas.length);
  });
  it("서버 키가 없으면 네트워크 요청이나 가상 도착 시간을 만들지 않는다", async () => {
    const read = vi.fn();
    expect(await makeBusCheck(() => undefined, read)(route)).toMatchObject({
      state: "reference",
      arrivals: null,
    });
    expect(read).not.toHaveBeenCalled();
  });
  it("승인을 거절한 사용자가 다른 사용자의 정류장 조회를 막지 않는다", async () => {
    const read = vi.fn(async (url: string) =>
      json(url.includes("routeId") ? stations : { busArrivalList: [forecast] }),
    );
    const get = makeBusCheck(() => "fixture", read);
    const deny = vi.fn(async () => false);
    expect((await get(route, deny)).state).toBe("unavailable");
    expect(read).not.toHaveBeenCalled();
    const allow = vi.fn(async () => true);
    expect((await get(route, allow)).state).toBe("current");
    expect((await get(route, allow)).state).toBe("current");
    expect(allow).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("GBIS의 노선·정류장·순번이 맞는 도착 예보만 골라 30초 재사용한다", async () => {
    let now = Date.parse("2026-12-20T00:00:00Z");
    const read = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      expect(parsed.origin).toBe("https://apis.data.go.kr");
      expect(parsed.searchParams.get("serviceKey")).toBe("a+b%=");
      if (parsed.searchParams.has("routeId")) return json(stations);
      return json({
        busArrivalList: [
          { ...forecast, staOrder: 57, predictTime1: 2 },
          { ...forecast, routeId: 32 },
          forecast,
        ],
      });
    });
    const get = makeBusCheck(
      () => "a+b%=",
      read,
      () => now,
    );
    const result = await Promise.all([get(route), get(route)]);
    expect(result[0]).toMatchObject({ state: "current", arrivals: [3, 15] });
    expect(JSON.stringify(result)).not.toContain("a+b");
    expect(read).toHaveBeenCalledTimes(2);
    now += 31000;
    await get(route);
    expect(read).toHaveBeenCalledTimes(3);
  });
  it("노선이 달라지거나 조회에 실패하면 실시간으로 표시하지 않는다", async () => {
    const changed = vi.fn(async () =>
      json({ busRouteStationList: stations.busRouteStationList.slice(1) }),
    );
    expect((await makeBusCheck(() => "k", changed)(route)).state).toBe("changed");
    expect(changed).toHaveBeenCalledTimes(1);
    expect(
      (
        await makeBusCheck(
          () => "k",
          async () => "<html/>",
        )(route)
      ).state,
    ).toBe("unavailable");
  });
});
