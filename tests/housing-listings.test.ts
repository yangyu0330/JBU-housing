import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/listings/route";
import { listingQuery, listingReport } from "@/server/listings";
import type { RoomPost } from "@/lib/room-posts";
import { marketPeriod, type Contract } from "@/lib/housing-market";

const checkedAt = "2026-12-20T08:30:00.000Z";
const post: RoomPost = {
  id: "12005",
  type: "원룸",
  location: "화정역",
  posted: "2026-12-09",
  termMonths: 12,
  earlier: [],
  loft: false,
  options: [
    { depositKrw: 5000000, rentKrw: 450000 },
    { depositKrw: 5000000, rentKrw: 510000 },
    { depositKrw: 10000000, rentKrw: 320000 },
  ],
};
const deal: Contract = {
  area: "화정동",
  house: "연립다세대",
  depositKrw: 5000000,
  rentKrw: 450000,
  sqm: 20,
  months: 12,
  signedOn: "2026-12-09",
};
describe("노선과 예산으로 보는 통합 조회", () => {
  it("금액·계약기간은 글과 계약에만 적용하고, 공실을 추정하거나 세 종류의 건수를 더하지 않는다", () => {
    const q = listingQuery.parse({
      line: "85",
      maxDepositMan: "500",
      maxRentMan: "45.5",
      months: "12",
    });
    const response = listingReport(
      q,
      {
        posts: [
          post,
          { ...post, id: "12505", termMonths: undefined },
          { ...post, id: "12345", location: "삼송동" },
        ],
        partial: false,
        stale: false,
        checkedAt,
      },
      {
        checkedAt,
        stale: false,
        ...marketPeriod(Date.parse(checkedAt)),
        deals: [
          deal,
          { ...deal, area: "삼송동" },
          { ...deal, months: 24 },
          { ...deal, depositKrw: 9000000 },
        ],
      },
      { checkedAt, partial: false, stale: false, items: [] },
    );
    expect(response.criteria.maxRentKrw).toBe(455000);
    expect(response.school?.posts).toHaveLength(1);
    expect(response.school?.posts[0].options).toEqual([post.options[0]]);
    expect(response.historical?.count).toBe(1);
    expect(response.areas.find((a) => a.area === "화정동")).toMatchObject({
      pastContracts: 1,
      facilityAddresses: 14,
      routes: [{ line: "85", to: { startNo: "57389" }, from: { endNo: "57240" } }],
    });
    expect(response.areas.find((a) => a.area === "삼송동")).toBeUndefined();
    expect(response.publicHousing?.items).toHaveLength(0);
    expect(response.naverRemoteLookup).toBe(false);
  });
  it("잘못된 필터·외부 URL은 호출 전에 거절하며, 꺼진 출처를 빈 목록으로 돌려주지 않는다", async () => {
    vi.stubEnv("JBU_PUBLIC_FEED", "off");
    vi.stubEnv("JBU_ROOM_FEED", "off");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network"));
    const read = (query: string) => GET(new Request("http://localhost/api/listings?" + query));
    try {
      for (const q of [
        "line=85&area=삼송동",
        "line=033&line=85",
        "url=https://example.com",
        "maxRentMan=-1",
        "months=0",
        "maxDepositMan=100001",
      ])
        expect((await read(q)).status).toBe(400);
      const reply = await read("line=033&area=삼송동&maxDepositMan=0");
      expect(reply.status).toBe(200);
      expect(await reply.json()).toMatchObject({
        school: null,
        historical: null,
        publicHousing: null,
        facilities: { addresses: 2 },
        areas: [{ pastContracts: null }],
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
