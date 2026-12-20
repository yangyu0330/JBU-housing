import { describe, expect, it } from "vitest";
import { listingLink, readListing, savedFields, type PrivateListing } from "@/lib/listing-import";
import { decodeListings, findListing, resolveListing } from "@/lib/saved-listings";

const source = "https://new.land.naver.com/rooms?articleNo=1234567890";
const base: PrivateListing = {
  ...readListing({ text: "화정동 월세 500/45 관리비 5만원", url: source }).values,
  savedAt: "2026-12-19T00:00:00.000Z",
  id: "sample",
};
const fields = savedFields(base);

describe("보관한 방의 동시 수정과 링크", () => {
  it("다른 탭의 새 월세를 유지하고 이 탭의 관리비만 더한다", () => {
    const changes = resolveListing([{ ...base, rentKrw: 490000 }], base, {
      ...fields,
      feeKrw: 70000,
    });
    expect(changes).toMatchObject({ updated: true, draft: { rentKrw: 490000, feeKrw: 70000 } });
    expect(changes.conflict).toBeUndefined();
  });
  it("동일한 변경은 한 번 적용하고 월세 충돌과 삭제·재등록은 보류한다", () => {
    const local = { ...fields, rentKrw: 460000 };
    expect(resolveListing([{ ...base, rentKrw: 460000 }], base, local).conflict).toBeUndefined();
    for (const rows of [[], [{ ...base, rentKrw: 470000 }], [{ ...base, id: "new" }]]) {
      expect(resolveListing(rows, base, local).conflict).toBeTruthy();
    }
    expect(resolveListing([base], undefined, local).conflict).toBeTruthy();
  });
  it("계약기간·최소기간 및 동네·정류장은 각각 함께 검토한다", () => {
    expect(
      resolveListing([{ ...base, minimumMonths: 12 }], base, { ...fields, months: 6 }).conflict,
    ).toBeTruthy();
    expect(
      resolveListing([{ ...base, area: "삼송동" }], base, {
        ...fields,
        bus: { area: "화정동", line: "85" },
      }).conflict,
    ).toBeTruthy();
  });
  it("저장했던 네이버 링크도 좌표와 추적 인자를 버리고 매물 번호는 남긴다", () => {
    const url = source + "&ms=37.123456,126.123456,16&lat=37.123456&token=sample&b=B2#ref";
    expect(listingLink(url)?.url).toBe(source);
    expect(decodeListings(JSON.stringify([{ ...base, url }]))).toEqual([base]);
    expect(listingLink("https://new.land.naver.com/map/37.123456,126.123456")).toBeNull();
    const search = "https://new.land.naver.com/rooms";
    expect(findListing([{ ...base, url: search }], { ...fields, url: search })).toBeUndefined();
    expect(
      findListing([base], { ...fields, url: "https://fin.land.naver.com/articles/1234567890" }),
    ).toEqual(base);
  });
  it("손상된 저장소는 빈 목록으로 덮어쓰지 않는다", () => {
    for (const raw of [
      "{",
      "{}",
      JSON.stringify([base, base]),
      JSON.stringify([{ ...base, feeKrw: -1 }]),
    ])
      expect(() => decodeListings(raw)).toThrow();
    expect(decodeListings(null)).toEqual([]);
  });
});
