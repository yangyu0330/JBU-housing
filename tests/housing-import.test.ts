import { describe, expect, it, vi } from "vitest";
import { listingLink, readListing } from "@/lib/listing-import";
import { POST } from "@/app/api/listings/import/route";

const parse = (text: string) => readListing({ text }).values;
const url = "https://new.land.naver.com/rooms?articleNo=1234567890&utm_campaign=ignored";
describe("직접 가져온 매물", () => {
  it("네이버 링크와 캡처에서 복사한 월세·보증금·관리비를 원으로 정리한다", () => {
    const text =
      "화정동 원룸\n월세 1,000 / 42.5만 원\n관리비 5만 원\n전용면적 20.15㎡\n계약기간 1년\n" + url;
    expect(parse(text)).toEqual({
      url: "https://new.land.naver.com/rooms?articleNo=1234567890",
      type: "원룸",
      area: "화정동",
      rentKrw: 425000,
      depositKrw: 10000000,
      feeKrw: 50000,
      sqm: 20.15,
      months: 12,
    });
    expect(parse("삼송역 오피스텔 월세 1억 2,000/40 관리비 7만원")).toMatchObject({
      area: "삼송동",
      rentKrw: 400000,
      depositKrw: 120000000,
      feeKrw: 70000,
    });
    expect(parse("월세 1억/50")).toMatchObject({ rentKrw: 500000, depositKrw: 100000000 });
    expect(parse("보증금 5,000,000원 월세 450,000원 관리비 없음")).toMatchObject({
      depositKrw: 5000000,
      rentKrw: 450000,
      feeKrw: 0,
    });
    expect(parse("보증금 300만원, 월세 30만원, 관리비 6만원")).toMatchObject({
      depositKrw: 3000000,
      rentKrw: 300000,
      feeKrw: 60000,
    });
    expect(parse("월세 500/45 · 관리비 월 5만 원, 전용 20㎡")).toMatchObject({
      rentKrw: 450000,
      depositKrw: 5000000,
      feeKrw: 50000,
      sqm: 20,
    });
  });
  it("공급과 전용이 나란히 있는 광고에서 전용면적만 골라 쓴다", () => {
    for (const text of [
      "공급/전용면적 31.12㎡/20.11㎡",
      "계약/전용 38㎡/20.11㎡",
      "공급 면적 / 전용 면적: 31.12 / 20.11m²",
      "공급면적 35㎡ / 전용면적 20.11㎡",
      "전용 / 공급면적\n20.11/31.12㎡",
      "전용 면적: 20.11제곱미터",
      "전용 6평 (20.11m²)",
    ])
      expect(parse(text).sqm, text).toBe(20.11);
    for (const text of [
      "공급/전용면적 35㎡",
      "공급/전용 20㎡ / 35㎡",
      "공급면적 35㎡",
      "전용면적 20㎡~25㎡",
      "계약/전용 38㎡/7평",
      "공급/전용 30/17㎡ 전용 20㎡",
    ])
      expect(parse(text).sqm, text).toBeNull();
  });
  it("만원 아래 금액을 누락하지 않고 계약 하한과 확정 기간을 구분한다", () => {
    expect(parse("월세 500/42만5천원 관리비 5만 5000원 계약기간 6개월 이상")).toMatchObject({
      rentKrw: 425000,
      depositKrw: 5000000,
      feeKrw: 55000,
      months: null,
      minimumMonths: 6,
    });
    expect(parse("관리비 5만 5,300원")).toMatchObject({ feeKrw: 55300 });
    expect(parse("관리비 5만5천원")).toMatchObject({ feeKrw: 55000 });
    expect(parse("계약기간 1년 6개월")).toMatchObject({ months: 18 });
    for (const text of [
      "최소 계약기간 1년",
      "계약기간 최소 12개월",
      "최소입주 12개월",
      "임대기간 12개월부터",
    ])
      expect(parse(text)).toMatchObject({ months: null, minimumMonths: 12 });
    for (const text of ["임대기간 6개월 이내", "계약기간 1년~2년", "계약기간 6개월 미만"])
      expect(parse(text).months, text).toBeNull();
    expect(parse("계약기간 1년, 최소 거주 6개월")).toMatchObject({ months: 12, minimumMonths: 6 });
  });
  it("다른 시도의 동명 지역, 전입 제한 표시, 본문과 표제의 가격 차이를 잡는다", () => {
    for (const text of [
      "광주광역시 서구 내방로 (화정동) 원룸 200/40",
      "전남광주통합특별시 서구 화정동",
      "충청남도 천안시 서북구 백석동 원룸",
      "서울 관악구 신원동",
      "화정역과 삼송역 사이",
    ])
      expect(parse(text), text).toMatchObject({ area: null, areaNeedsReview: true });
    expect(parse("경기도 고양시 덕양구 화정동 화정역")).toMatchObject({ area: "화정동" });
    expect(parse("경기도 양주시 장흥면 원룸")).toMatchObject({ area: "장흥면" });
    expect(parse("건축물 용도 업무시설").listedUse).toBe("업무시설");
    expect(parse("건축물 주용도 : 제2종 근린생활시설").listedUse).toBe("근린생활시설");
    expect(parse("인근에 업무시설 있음").listedUse).toBeUndefined();
    expect(parse("삼송동 전입신고불가").registrationWarning).toBe(true);
    expect(parse("삼송역 전입 신고 안 됨").registrationWarning).toBe(true);
    expect(parse("삼송역 전입 가능 반려동물 불가").registrationWarning).toBeUndefined();
    const conflict = readListing({
      text: "화정동 원룸 월세 200/30\n보증금 200만 원 / 월세 35만 원 기본관리비 월 2만 원",
    });
    expect(conflict.ambiguous).toBe(true);
    expect(conflict.values.rentKrw).toBeNull();
  });
  it("링크만, 주 단위, 층수, 날짜, 연락처, 면적과 범위는 월세로 읽지 않는다", () => {
    for (const text of [
      url,
      "전세 1억 3천만원",
      "주 15만 보증금 5만",
      "2026/12/25 입주",
      "5/12층",
      "공급/전용 28/18㎡",
      "010-0000-0000",
      "관리비 35,000원",
      "월세 500/45~55만원",
      "월세 300/25만원부터",
      "25/17㎡",
      "12/25 입실 가능",
      "월세 500/40-50만원",
      "월세 500/45,000원~65,000원",
    ])
      expect(parse(text).rentKrw, text).toBeNull();
    expect(readListing({ text: "월세 500/45\n월세 500/55" }).ambiguous).toBe(true);
    expect(parse("월세 500/45\n월세 500/55").rentKrw).toBeNull();
    expect(parse("화정역과 삼송역 고시원").area).toBeNull();
  });
  it("동일 광고와 네이버 단축링크를 구분하고 추적 인자와 민감한 내용을 버린다", () => {
    expect(listingLink("https://naver.me/ap7TWDkQ?x=12")?.url).toBe("https://naver.me/ap7TWDkQ");
    expect(listingLink(url)?.identity).toBe(
      listingLink("https://fin.land.naver.com/articles/1234567890")?.identity,
    );
    for (const s of [
      "http://new.land.naver.com/",
      "https://land.naver.com.bad.test/",
      "https://land.naver.com@127.0.0.1",
      "https://a@land.naver.com/",
      "https://naver.me/",
      "javascript:alert(1)",
      "https://localhost/",
      "https://new.land.naver.com:5000/",
      "https://land.naver.com/redirect?u=http://example.com",
    ])
      expect(listingLink(s), s).toBeNull();
  });
  it("월세의 축약 표기와 억 단위를 읽고 두 개의 다른 링크를 한 방에 합치지 않는다", () => {
    expect(parse("화정동 원룸 500/45 관리비 5만원")).toMatchObject({
      depositKrw: 5000000,
      rentKrw: 450000,
      feeKrw: 50000,
    });
    expect(parse("보증금 1억 2,000만원 월세 45만원")).toMatchObject({
      depositKrw: 120000000,
      rentKrw: 450000,
    });
    expect(parse("보증금 1억 2천만원 월세 45만원")).toMatchObject({
      depositKrw: 120000000,
      rentKrw: 450000,
    });
    expect(parse("보증금 1억 월세 45만원")).toMatchObject({
      depositKrw: 100000000,
      rentKrw: 450000,
    });
    expect(parse("보증금 500 월세 45 관리비 5")).toMatchObject({
      depositKrw: 5000000,
      rentKrw: 450000,
      feeKrw: 50000,
    });
    expect(parse("월세 500/45 관리비 5%")).toMatchObject({ rentKrw: 450000, feeKrw: null });
    expect(parse("2026/12").rentKrw).toBeNull();
    expect(parse("삼송동 12/25 입주").rentKrw).toBeNull();
    expect(
      readListing({ text: "화정동 월세 500/45 https://naver.me/other123", url }).ambiguous,
    ).toBe(true);
    expect(
      readListing({
        text: "화정동 월세 500/45 https://fin.land.naver.com/articles/1234567890",
        url,
      }).ambiguous,
    ).toBe(false);
    expect(parse("월세 500/" + "\n ".repeat(5500) + "45").rentKrw).toBe(450000);
  });
  it("API로 직접 준 본문에서 필요한 필드만 반환하고 어떤 주소에도 요청하지 않는다", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no remote"));
    const call = (body: object) =>
      POST(
        new Request("http://localhost/api/listings/import", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    try {
      const response = await call({
        text: "삼송동 월세 500/45 010-1111-2222 test@example.com",
        url,
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const json = await response.json();
      expect(json).toMatchObject({
        remoteLookup: false,
        needsReview: true,
        values: { rentKrw: 450000 },
      });
      expect(JSON.stringify(json)).not.toMatch(/010-1111|example.com|ignored/);
      const point = await call({ text: "삼송동 월세 500/45\n좌표 37.654321, 126.895432" });
      expect(point.status).toBe(200);
      expect(await point.text()).not.toMatch(/37\.654321|126\.895432/);
      const text = "삼송동 월세 500/45\n" + url + "\r\n---\r\n화정동 1000/40 관리비 5만원";
      expect((await call({ text, url })).status).toBe(400);
      const batch = await (await call({ text })).json();
      expect(batch.items).toHaveLength(2);
      expect(batch.items[0].values).toMatchObject({
        area: "삼송동",
        rentKrw: 450000,
        feeKrw: null,
      });
      expect(batch.items[1].values).toMatchObject({
        area: "화정동",
        url: null,
        rentKrw: 400000,
        feeKrw: 50000,
      });
      expect((await call({ text: "월세 500/45\n---\n".repeat(11) })).status).toBe(400);
      expect((await call({ url: "https://example.com/" })).status).toBe(400);
      expect((await call({ text: "x".repeat(56001) })).status).toBe(413);
      expect((await call({})).status).toBe(400);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
