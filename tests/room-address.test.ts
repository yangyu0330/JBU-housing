import { describe, expect, it } from "vitest";
import { roomAddress, roomSearch } from "@/lib/room-address";
import { defaultRouteView } from "@/lib/route-offers";
import { newRoom, nextRoomName, roomLabel } from "@/features/compare/model";
import { particle } from "@/lib/format";

describe("동네별 매물 주소", () => {
  it("같은 동네의 승하차장과 방향을 복원하고 다른 노선 조건과 예산을 제외한다", () => {
    const url = roomAddress(
      new URL("https://example.com/rooms?line=85&stopMeters=1000"),
      { ...defaultRouteView, deposit: 3000000, rent: 450000 },
      {
        area: "삼송동",
        view: "route",
        bound: "from",
        bus: { area: "삼송동", line: "033", to: 58 },
      },
    );
    const params = Object.fromEntries(url.searchParams);
    expect(params).toEqual({
      tab: "nearby",
      area: "삼송동",
      view: "route",
      line: "033",
      bound: "from",
      toSeq: "58",
    });
    expect(roomSearch(params).startNearby).toMatchObject({
      area: "삼송동",
      view: "route",
      bound: "from",
      bus: { line: "033", to: 58 },
    });
    expect(roomAddress(url, null).pathname).toBe("/");
    expect(url.search).toBe("");
  });
  it("유효하지 않은 노선, 승차장과 동네를 무시한다", () => {
    expect(
      roomSearch({ tab: "nearby", area: "행신동", line: "033", view: "invalid", toSeq: "789" })
        .startNearby,
    ).toEqual({ area: "행신동", view: "route", bus: { line: "85", area: "행신동" } });
    expect(
      roomSearch({ tab: "nearby", area: "식사동", line: "033" }).startNearby?.bus,
    ).toBeUndefined();
    expect(roomSearch({ tab: "nearby", area: ["행신동", "삼송동"] }).startNearby).toBeUndefined();
  });
});
describe("비교에서 방 이름 구별", () => {
  it("빈 번호와 이름에 이미 쓰인 번호를 구분한다", () => {
    const names = ["자취방 2", "우리 집", "우리 집", "우리 집 · 1번"];
    const rooms = names.map((name, i) => ({ ...newRoom(String(i)), name }));
    expect(nextRoomName(rooms)).toBe("자취방 1");
    expect(rooms.map((r) => roomLabel(r, [], rooms))).toEqual([
      "자취방 2",
      "우리 집 · 2번",
      "우리 집 · 3번",
      "우리 집 · 1번",
    ]);
    expect(rooms.map((r) => r.name)).toEqual(names);
    expect(particle("자취방 1")).toBe("자취방 1이");
    expect(particle("자취방 2")).toBe("자취방 2가");
  });
});
