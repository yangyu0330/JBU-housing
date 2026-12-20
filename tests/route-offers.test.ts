import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/route-offers/route";
import { campusRoute, lineStops } from "@/lib/campus-buses";
import { listingLink } from "@/lib/listing-import";
import { emptyRules, updateWatch, watchState, type WatchState } from "@/lib/room-alerts";
import {
  eligibleTrips,
  freshOffers,
  matchOffer,
  offerUrl,
  routeFeed,
  routeOffer,
  type RouteFeed,
  type RouteOffer,
} from "@/lib/route-offers";
import { listingQuery, listingReport } from "@/server/listings";
import { createFeedCache } from "@/server/feed-cache";
import { PublicResponseError, readPublic } from "@/server/public-source";
import {
  discover,
  latestPage,
  listingPages,
  wishesIds,
  wishesOffer,
  zalbangOffer,
  zalbangIds,
} from "@/server/route-discovery";

const now = Date.parse("2026-12-20T10:00:00Z");
const u = "https://wishes.co.kr";
const xml = (count = 1) =>
  "<urlset>" +
  Array.from(
    { length: count },
    (_, i) => "<url><loc>" + u + "/listings/p/" + (i + 1) + "</loc></url>",
  ).join("") +
  "</urlset>";
const index = (id = "72", area = "고양동", type = "원룸", deal = "월세", page = 1) =>
  "<html><head><title>매물 목록 " +
  page +
  '쪽</title></head><body>이 쪽에 담긴 매물 1건<a href="/map/' +
  id +
  '"><em>' +
  deal +
  "</em><span>" +
  area +
  " " +
  type +
  "</span></a></body></html>";
const published = "2026-12-15T16:45:00.000123+00:00";
function detail(id = "72", area = "고양동", rent = 450_000, deposit = 10_000_000) {
  const stop = lineStops("033").find((s) => s.seq === 79)!;
  const url = u + "/map/" + id;
  const json = {
    "@type": "RealEstateListing",
    url,
    datePosted: published,
    dateModified: "2026-12-18T01:00:00Z",
    description: "private-test",
    offers: {
      url,
      price: rent,
      priceCurrency: "KRW",
      availability: "https://schema.org/InStock",
      priceSpecification: [
        { name: "월세", price: rent, priceCurrency: "KRW", unitCode: "MON", billingDuration: 1 },
        { name: "보증금", price: deposit, priceCurrency: "KRW" },
      ],
    },
    about: {
      address: { streetAddress: "경기 고양시 덕양구 " + area },
      geo: { latitude: stop.lat, longitude: stop.lng },
    },
  };
  const name = area + " 원룸 월세 " + deposit / 1e4 + "/" + rent / 1e4 + "만원";
  return (
    "<title>" +
    name +
    "</title><h1>" +
    name +
    '</h1><script type="application/ld+json">' +
    JSON.stringify(json) +
    "</script><dl><dt>관리비</dt><dd>월 평균 8만원 · 청소 포함</dd></dl>"
  );
}
const zalIndex = '<html><body>경기 고양시 덕양구 방 1 개<a href="/rooms/54">위치</a></body></html>';
const lodgingHtml =
  '<a href="/rooms/gyeonggi/goyang-deogyang?dong=4128112300">화정동</a>' +
  "<p>소호고시텔</p><h1>테스트</h1><dl><dt>유형</dt><dd>단기숙박</dd><dt>주소</dt><dd>경기 고양시 덕양구 화중로 76</dd></dl>" +
  '<time datetime="' +
  published +
  '">등록</time><span>모집 중</span><div>주 12만원</div>';
const room = wishesOffer(detail(), "72", now)!;
const lodging = zalbangOffer(lodgingHtml, "54", now)!;
const batch = (items: RouteOffer[], at = now) => ({
  items,
  checkedAt: new Date(at).toISOString(),
  partial: false,
  stale: false,
});
const feed: RouteFeed = { wishes: batch([room]), zalbang: batch([lodging]) };

describe("노선별 공개 글 수집", () => {
  it("고정된 출처의 숫자 경로만 사용하고 최근 페이지와 과거 묶음을 제한한다", () => {
    expect(latestPage(xml(52))).toBe(52);
    expect(() => latestPage(xml().replace(u, "https://example.org"))).toThrow();
    expect(() => latestPage(xml(2).replace("/p/1", "/p/9"))).toThrow();
    expect(new Set(Array.from({ length: 8 }, (_, i) => listingPages(52, i)).flat()).size).toBe(34);
    expect(listingPages(52, 8, 51)).toEqual([52, 51, 50]);
    expect(listingPages(52, 8, 44)).toHaveLength(4);
    const rolling = Array.from({ length: 32 }, (_, i) => listingPages(52 + i, 8 + i, 51 + i, 52));
    expect(rolling.map((p) => p.at(-1))).toEqual(Array.from({ length: 32 }, (_, i) => 50 - i));
    expect(listingPages(1, 0)).toEqual([1]);
    expect(wishesIds(index(), 1)).toEqual(["72"]);
    for (const body of [
      index("1", "수유동"),
      index("17", "행신동", "상가"),
      index("10", "행신동", "투룸", "전세"),
    ])
      expect(wishesIds(body, 1)).toEqual([]);
    for (const body of [
      index("../x"),
      index().replace("1건", "2건"),
      index().replace("/map/", "https://invalid/"),
    ])
      expect(() => wishesIds(body, 1)).toThrow();
  });
  it("날짜는 한국 시각, 가격은 두 곳에서 대조하고 학교 양방향 정류장만 반환한다", () => {
    expect(room).toMatchObject({
      source: "wishes",
      area: "고양동",
      posted: "2026-12-16",
      updated: "2026-12-18",
      feeKrw: 80000,
      depositKrw: 10000000,
      rentKrw: 450000,
    });
    expect(
      eligibleTrips(room)
        .map((t) => t.pick.line)
        .sort(),
    ).toEqual(["033", "85"]);
    for (const t of room.trips) {
      expect(campusRoute(t.pick, "to").start.no).toEqual("57071");
      expect(campusRoute(t.pick, "from").end.no).toEqual("57075");
    }
    expect(JSON.stringify(room)).not.toMatch(
      /private-test|streetAddress|longitude|latitude|연락처/,
    );
    expect(offerUrl(room)).toBe(u + "/map/72");
    expect(listingLink(u + "/map/72?token=1")?.url).toBe(u + "/map/72");
    expect(listingLink(u + "/api/find")).toBeNull();
  });
  it("첫 달 특가·시기별 관리비와 상세 정보의 가격 충돌을 고정비로 쓰지 않는다", () => {
    for (const suffix of [
      "첫 달만, 이후 52만원",
      "6개월 뒤 10% 인상",
      "첫 두 달은 반값",
      "여름에만 3만원 할인",
      "2인 사용 시 55만원",
    ]) {
      expect(
        wishesOffer(detail().replaceAll("45만원", "45만원 " + suffix), "72", now),
        suffix,
      ).toBeNull();
    }
    expect(wishesOffer(detail().replace("private-test", "월세 1000/51만원"), "72", now)).toBeNull();
    for (const suffix of [
      "첫 달만, 이후 9만원",
      "첫 학기에만 절반",
      "2인 시 10만원",
      "매년 5% 인상",
    ]) {
      expect(wishesOffer(detail().replace("청소 포함", suffix), "72", now), suffix).toMatchObject({
        rentKrw: 450000,
        feeKrw: null,
      });
    }
    expect(
      wishesOffer(detail().replace("청소 포함", "주차 1대 3만 원 별도"), "72", now),
    ).toMatchObject({ feeKrw: 80000 });
  });
  it("삼송동 경계 너머와 벽제동은 동 이름을 통과해도 양방향 좌표를 다시 검사한다", () => {
    for (const [area, line, seq] of [
      ["동산동", "033", 59],
      ["원흥동", "033", 54],
      ["지축동", "033", 60],
      ["벽제동", "85", 8],
    ] as const) {
      expect(wishesIds(index("72", area), 1)).toEqual(["72"]);
      const { lat, lng } = lineStops(line).find((s) => s.seq === seq)!;
      const atPoint = (latitude: number, longitude: number) =>
        detail("72", area).replace(
          /"geo":\{[^}]+\}/,
          '"geo":' + JSON.stringify({ latitude, longitude }),
        );
      const offer = wishesOffer(atPoint(lat, lng), "72", now)!;
      expect(eligibleTrips(offer, line)[0].pick).toMatchObject({ line, area, to: seq });
      expect(wishesOffer(atPoint(37.55, 126.98), "72", now)).toBeNull();
    }
  });
  it("종료·다른 지역·기한 밖·유효하지 않은 가격과 다른 ID를 걸러낸다", () => {
    for (const html of [
      "<title>거래완료된 매물</title>" + detail(),
      "<h1>현재 비공개인 매물</h1>",
      detail().replace("InStock", "OutOfStock"),
      detail().replace("경기 고양시", "경기 광주시"),
      detail().replace("경기 고양시 덕양구 고양동", "경기 고양시 덕양구 화정동"),
    ])
      expect(wishesOffer(html, "72", now)).toBeNull();
    expect(wishesOffer(detail(), "72", now + 30 * 86400000)).toBeNull();
    for (const bad of [
      detail("73"),
      detail().replaceAll("/45만원", "/46만원"),
      detail().replace("MON", "WEE"),
      detail().replace("InStock", "Unknown"),
      detail().replace("2026-12-18", "2027-12-18"),
      detail().replace("KRW", "USD"),
      "<html/>",
    ])
      expect(() => wishesOffer(bad, "72", now)).toThrow();
  });
  it("같은 동의 고시원 이름이 확인된 숙소만 연결하고 주 요금은 월세로 쓰지 않는다", () => {
    expect(zalbangIds(zalIndex)).toEqual(["54"]);
    expect(() => zalbangIds(zalIndex.replace("/54", "/../"))).toThrow();
    expect(lodging).toMatchObject({ kind: "단기숙박", source: "zalbang", area: "화정동" });
    expect("rentKrw" in lodging).toBe(false);
    for (const h of [
      lodgingHtml.replace("소호고시텔", "미상"),
      lodgingHtml.replace("모집 중", "마감"),
      lodgingHtml.replace("화정동", "행신동"),
      lodgingHtml.replace("덕양구", "일산동구"),
      lodgingHtml.replace("화중로 76", "화정동 967-3번지"),
      lodgingHtml.replace("화중로 76", "행신동 970-1"),
      lodgingHtml.replace("화중로 76", "행신동 시험용"),
      lodgingHtml.replace("화중로 76", "가상로 51 (행신동)"),
      lodgingHtml.replace("화중로 76", "행신동(가상건물)"),
      lodgingHtml.replace("화중로 76", "화중로 76 (화정동 967-3)"),
      lodgingHtml.replace("화중로 76", "위치미상"),
    ])
      expect(zalbangOffer(h, "54", now)).toBeNull();
    expect(matchOffer(lodging, { rent: 500000 })).toBe(false);
  });
  it("숙소 상세의 차단 화면과 형식 변경은 일부 확인으로 처리하고 목록 삭제와 구분한다", async () => {
    let body = lodgingHtml;
    let indexPage = zalIndex;
    const read = async (url: string) => {
      if (url.endsWith("/robots.txt")) return "User-agent: *\nAllow: /";
      if (url.endsWith("/goyang-deogyang")) return indexPage;
      return body;
    };
    const first = await discover("zalbang", now, undefined, read);
    expect(first.items).toHaveLength(1);
    const state = updateWatch({ rules: emptyRules, events: [] }, undefined, undefined, [], {
      wishes: null,
      zalbang: { ...first, stale: false },
    }).next;
    for (const page of [
      "<h1>로그인이 필요합니다</h1>",
      lodgingHtml.replace("모집 중", "상태 미상"),
      lodgingHtml.replace("<dt>주소</dt>", ""),
    ]) {
      body = page;
      const later = await discover("zalbang", now + 21600000, first, read);
      expect(later).toMatchObject({ partial: true, items: [], retryIds: ["54"] });
      const comparison = updateWatch(state, undefined, undefined, [], {
        wishes: null,
        zalbang: { ...later, stale: false },
      });
      expect(comparison.changed).toBe(false);
      expect(comparison.next.zalbang?.items).toHaveLength(1);
    }
    body = lodgingHtml.replace("화중로 76", "화정동 970-1번지");
    const back = await discover("zalbang", now + 43200000, first, read);
    expect(back.items).toHaveLength(1);
    expect(
      updateWatch(state, undefined, undefined, [], {
        wishes: null,
        zalbang: { ...back, stale: false },
      }).added,
    ).toEqual([]);
    indexPage = "<body>경기 고양시 덕양구 방 0개</body>";
    const last = await discover("zalbang", now + 64800000, back, read);
    expect(last).toMatchObject({ partial: false, items: [], retryIds: [] });
  });
  it("새 링크를 다음 갱신에 추가하고 첫 목록 밖의 방도 다시 확인한다", async () => {
    let next = "72",
      closed = false;
    const get = vi.fn(async (url: string) => {
      if (url === u + "/robots.txt") return "User-Agent: *\nDisallow: /api/";
      if (url === u + "/sitemap-listings") return xml();
      if (url === u + "/listings/p/1") return index(next);
      if (url === u + "/map/72" && closed) throw new PublicResponseError(410);
      return detail(url.split("/").at(-1));
    });
    const first = await discover("wishes", now, undefined, get);
    next = "73";
    const second = await discover("wishes", now + 21600000, first, get);
    expect(second.items.map((o) => o.id)).toEqual(["73", "72"]);
    closed = true;
    const third = await discover("wishes", now + 43200000, second, get);
    expect(third.items.map((o) => o.id)).toEqual(["73"]);
    expect(third.partial).toBe(false);
    expect(get.mock.calls.every(([url]) => url.startsWith(u + "/") && !url.includes("/api/"))).toBe(
      true,
    );
  });
  it("새 목록이 매번 늘어나도 첫 여덟 번에 이전 32쪽을 빠짐없이 나눠 본다", async () => {
    let last = 52,
      previous;
    const checked = new Set<number>();
    const get = async (url: string) => {
      if (url.endsWith("robots.txt")) return "User-agent: *\nAllow: /";
      if (url.endsWith("sitemap-listings")) return xml(last);
      const page = Number(url.split("/").at(-1));
      checked.add(page);
      return index("42", "타지역", "원룸", "월세", page);
    };
    for (let i = 0; i < 8; i++, last++) {
      previous = await discover("wishes", now + 21600000 * i, previous, get);
      expect(previous.archiveAnchor).toBe(52);
      expect(previous.partial).toBe(false);
    }
    expect([...checked].sort((a, b) => b - a)).toEqual(
      Array.from({ length: 41 }, (_, i) => 59 - i),
    );
    const next = await discover("wishes", now + 21600000 * 8, previous, get);
    expect(next.archiveAnchor).toBe(60);
    expect(next.archiveStep).toBe(9);
  });
  it("매번 같은 앞쪽 글이 조회돼도 한도 밖에 있던 글을 다음에 우선 확인한다", async () => {
    const many = Array.from({ length: 12 }, (_, i) => String(i + 1));
    const read = async (url: string) => {
      if (url.endsWith("robots.txt")) return "User-agent: *\nAllow: /";
      if (url.endsWith("sitemap-listings")) return xml();
      if (url.includes("/listings/p/"))
        return index()
          .replace("1건", "12건")
          .replace(
            /<a .*?<\/a>/,
            many
              .map((id) => '<a href="/map/' + id + '"><em>월세</em><span>고양동 원룸</span></a>')
              .join(""),
          );
      return detail(url.split("/").at(-1));
    };
    const first = await discover("wishes", now, undefined, read);
    expect(first.partial).toBe(true);
    expect(first.items).toHaveLength(10);
    expect(first.retryIds).toEqual(["11", "12"]);
    const second = await discover("wishes", now + 21600000, first, read);
    expect(second.items).toHaveLength(12);
    expect(second.items.filter((o) => o.verifiedAt === second.checkedAt)).toHaveLength(10);
    expect(second.partial).toBe(false);
    expect(second.items.filter((o) => o.verifiedAt === first.checkedAt)).toHaveLength(2);
    expect(second.items.slice(0, 3).map((o) => o.id)).toEqual(["1", "11", "12"]);
    expect(new Set([...first.items, ...second.items].map((o) => o.id)).size).toBe(12);
  });
  it("수집 한도를 넘는 고정 목록도 기준을 세우고 누락과 검증 실패를 구분한다", async () => {
    let total = 6;
    const checked = new Set<string>();
    let failed = "";
    const read = async (url: string) => {
      if (url.endsWith("robots.txt")) return "User-agent: *\nAllow: /";
      if (url.endsWith("/goyang-deogyang"))
        return (
          "<html><body>경기 고양시 덕양구 방 " +
          total +
          " 개" +
          Array.from({ length: total }, (_, i) => '<a href="/rooms/' + (i + 1) + '">위치</a>').join(
            "",
          ) +
          "</body></html>"
        );
      const id = url.split("/").at(-1)!;
      checked.add(id);
      return id === failed ? "<h1>정보 없음</h1>" : lodgingHtml;
    };
    const hours = 3600000;
    const start = await discover("zalbang", now, undefined, read);
    expect(start).toMatchObject({ partial: true, rotating: true });
    const second = await discover("zalbang", now + 6 * hours, start, read);
    expect(second).toMatchObject({ partial: false, rotating: true });
    expect(second.items).toHaveLength(6);
    const apply = (state: WatchState, s: typeof start) =>
      updateWatch(state, undefined, undefined, [], {
        wishes: null,
        zalbang: { ...s, stale: false },
      });
    const firstView = apply({ rules: emptyRules, events: [] }, start);
    expect(firstView.next.zalbang?.items).toHaveLength(5);
    const next = apply(firstView.next, second);
    expect(next.next.zalbang?.items).toHaveLength(6);
    expect(next.added).toEqual([]);
    expect(
      freshOffers({ wishes: null, zalbang: { ...second, stale: false } }, now + 18 * hours),
    ).toHaveLength(5);
    failed = "1";
    const third = await discover("zalbang", now + 12 * hours, second, read);
    expect(third.rotating).toBeUndefined();
    expect(third.partial).toBe(true);
    expect(third.items.some((o) => o.id === failed)).toBe(false);
    expect(apply(next.next, third).changed).toBe(false);
    failed = "";
    total = 32;
    checked.clear();
    let current = third;
    for (let i = 0; i < 9; i++) {
      current = await discover("zalbang", now + (18 + 6 * i) * hours, current, read);
      expect(current.items.length).toBeLessThanOrEqual(15);
      expect(current.items.filter((o) => o.verifiedAt === current.checkedAt)).toHaveLength(5);
    }
    expect(checked.size).toBe(32);
  });
  it("정책 변경과 호출 제한은 즉시 중단하고, 형식이 바뀐 상세 글은 재확인한다", async () => {
    const blocked = vi.fn(async () => "User-agent: *\nDisallow: /");
    await expect(discover("wishes", now, undefined, blocked)).rejects.toThrow();
    expect(blocked).toHaveBeenCalledTimes(1);
    const read = async (url: string) => {
      if (url.endsWith("robots.txt")) return "User-agent: *\nAllow: /";
      if (url.endsWith("sitemap-listings")) return xml();
      if (url.endsWith("p/1")) return index();
      return "<html>unsupported</html>";
    };
    const missing = await discover("wishes", now, undefined, read);
    expect(missing).toMatchObject({ partial: true, items: [], retryIds: ["72"] });
    const limited = vi.fn(async (url: string) => {
      if (url.endsWith("p/1")) return index("83");
      if (url.includes("/map/")) throw new PublicResponseError(429);
      return read(url);
    });
    await expect(discover("wishes", now, missing, limited)).rejects.toThrow();
    expect(limited.mock.calls.at(-1)?.[0]).toBe(u + "/map/83");
  });
  it("429·503 응답이 더 긴 대기를 요청하면 다른 캐시를 멈추지 않고 그 시각까지 기다린다", async () => {
    const hour = 3600_000;
    const initial = Date.now();
    let clock = initial;
    const limited = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 429, headers: { "Retry-After": "14400" } }));
    try {
      const error = await readPublic(u + "/robots.txt", new AbortController().signal).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(PublicResponseError);
      if (!(error instanceof PublicResponseError)) throw new Error("missing error");
      expect(error.retryAt).toBeGreaterThanOrEqual(initial + 4 * hour);
      const collect = vi.fn(async () => batch([room], clock)).mockRejectedValueOnce(error);
      const load = createFeedCache({
        clock: () => clock,
        storage: {
          read: async () => {
            throw new Error("empty");
          },
          write: async () => {},
        },
        collect,
        interval: 6 * hour,
        maxAge: 18 * hour,
        retry: 2 * hour,
      });
      expect(await load()).toBeNull();
      clock = error.retryAt - 1;
      expect(await load()).toBeNull();
      expect(collect).toHaveBeenCalledTimes(1);
      clock++;
      expect((await load())?.items).toHaveLength(1);
      expect(collect).toHaveBeenCalledTimes(2);
      const date = new Date(now + 3 * hour).toUTCString();
      expect(new PublicResponseError(503, date, now).retryAt).toBe(now + 3 * hour);
      for (const header of ["0", "-4", "0.5", "invalid", new Date(now - 10000).toUTCString()]) {
        expect(new PublicResponseError(429, header, now).retryAt).toBe(0);
      }
      expect(new PublicResponseError(404, "7200", now).retryAt).toBe(0);
    } finally {
      limited.mockRestore();
    }
  });
  it("동시 조회를 합치고, 6시간 뒤 원문 확인 실패 시 어제 방을 숨긴다", async () => {
    let clock = now;
    const first = batch([room]);
    const refresh = vi.fn(async () => {
      throw new Error("network");
    });
    const load = createFeedCache({
      clock: () => clock,
      storage: { read: async () => first, write: async () => {} },
      collect: async () => first,
      refresh,
      interval: 6 * 3600000,
      maxAge: 18 * 3600000,
    });
    expect((await load())?.stale).toBe(false);
    clock += 21600000;
    const [a, b] = await Promise.all([load(), load()]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(clock, first);
    expect(a).toEqual(b);
    expect(freshOffers({ wishes: a, zalbang: null }, clock)).toEqual([]);
    clock += 12 * 3600000;
    expect(await load()).toBeNull();
  });
});

describe("통학권 필터와 알림", () => {
  it("출처, 정류장 방향, 경로 중복, 비정상 항목을 거절한다", () => {
    expect(routeFeed.safeParse(feed).success).toBe(true);
    expect(routeFeed.safeParse({ ...feed, wishes: feed.zalbang }).success).toBe(false);
    expect(routeFeed.safeParse({ ...feed, wishes: batch([room, room]) }).success).toBe(false);
    expect(routeOffer.safeParse({ ...room, trips: [room.trips[0], room.trips[0]] }).success).toBe(
      false,
    );
    expect(
      routeOffer.safeParse({
        ...room,
        trips: [{ ...room.trips[0], pick: { area: "고양동", line: "033", to: 1, from: 80 } }],
      }).success,
    ).toBe(false);
    expect(routeOffer.safeParse({ ...room, area: "삼송동" }).success).toBe(false);
    expect(routeOffer.safeParse({ ...room, photo: "untrusted" }).success).toBe(false);
  });
  it("환산하지 않은 월세와 보증금 둘 다 적용하고 한쪽 정류장만 600m를 넘는 경우도 제외한다", () => {
    const far = { ...room, trips: [{ ...room.trips[0], fromMeters: 601 }] };
    expect(matchOffer(room, { deposit: 10000000, rent: 450000, line: "033" })).toBe(true);
    expect(matchOffer(room, { deposit: 9900000 })).toBe(false);
    expect(matchOffer(room, { term: 12 })).toBe(false);
    expect(matchOffer(room, { rent: 440000 })).toBe(false);
    expect(matchOffer(far, {})).toBe(false);
    expect(matchOffer(far, {}, 1000)).toBe(true);
    expect(matchOffer(lodging, { line: "033" })).toBe(false);
    expect(
      freshOffers({ wishes: batch([room], now - 19 * 3600000), zalbang: batch([lodging]) }, now),
    ).toEqual([lodging]);
  });
  it("조회 결과에 선택한 노선만 남기고 원문과 정류장 번호를 포함한다", () => {
    const q = listingQuery.parse({ line: "85", maxRentMan: "45", stopMeters: "600" });
    const report = listingReport(q, null, null, null, now, feed);
    expect(report.routeOffers?.items).toHaveLength(1);
    expect(report.routeOffers?.items[0]).toMatchObject({
      url: u + "/map/72",
      trips: [{ pick: { line: "85" }, toStop: { no: "57071" }, fromStop: { no: "57075" } }],
    });
    expect(listingQuery.safeParse({ stopMeters: "2000" }).success).toBe(false);
  });
  it("꽉 찬 첫 조회를 기준으로 삼고 변경분만 알려 준다", () => {
    const state: WatchState = { events: [], rules: { ...emptyRules, line: "85", rent: 450000 } };
    const update = (prev: WatchState, r: RouteFeed) =>
      updateWatch(prev, undefined, undefined, [], r);
    const start = update(state, feed);
    expect(start.added).toHaveLength(0);
    const later = batch(
      [
        { ...room, rentKrw: 400000 } as RouteOffer,
        { ...room, id: "91" },
        { ...room, id: "93", rentKrw: 460000 } as RouteOffer,
      ],
      now + 21600000,
    );
    for (const source of [{ ...later, partial: true }, { ...later, stale: true }, null]) {
      const change = update(start.next, { wishes: source, zalbang: null });
      expect(change.added).toHaveLength(0);
      expect(change.changed).toBe(false);
    }
    const nextFeed = { wishes: later, zalbang: null };
    const result = update(start.next, nextFeed);
    expect(result.added).toHaveLength(2);
    expect(result.added[0].label).toContain("월세 인하");
    expect(result.added[0].label).toContain("월 합계 53만 원 → 48만 원 (감소)");
    for (const [feeKrw, expected] of [
      [150000, "월 합계 53만 원 → 55만 원 (증가)"],
      [130000, "(동일)"],
      [null, "월 합계 변동 확인 필요"],
    ] as const) {
      const fees = batch([{ ...room, rentKrw: 400000, feeKrw } as RouteOffer], now + 21600000);
      expect(update(start.next, { wishes: fees, zalbang: null }).added[0].label).toContain(
        expected,
      );
    }
    expect(result.added[1].target).toEqual({ type: "offer", source: "wishes", id: "91" });
    expect(watchState.safeParse(result.next).success).toBe(true);
    expect(update(result.next, nextFeed).added).toEqual([]);
    expect(
      update(start.next, {
        wishes: batch(
          [{ ...room, rentKrw: 350000, depositKrw: 12000000 } as RouteOffer],
          now + 1000,
        ),
        zalbang: null,
      }).added,
    ).toEqual([]);
    const old = { ...start.next, rules: { ...state.rules, routeOffers: undefined } };
    expect(update(old, nextFeed).added).toEqual([]);
  });
  it("꺼진 출처와 URL 주입은 외부 요청 없이 거절한다", async () => {
    vi.stubEnv("JBU_ROUTE_FEED", "off");
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network"));
    try {
      expect((await GET(new Request("http://localhost/api/route-offers"))).status).toBe(503);
      expect(
        (await GET(new Request("http://localhost/api/route-offers?url=https://example.org")))
          .status,
      ).toBe(400);
      expect(network).not.toHaveBeenCalled();
    } finally {
      network.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});

it("알림 반경은 양방향 거리의 큰 값에 적용하고 1km는 선택한 경우만 허용한다", () => {
  const item = { ...room, trips: [{ ...room.trips[0], toMeters: 900 }] };
  const before = { checkedAt: new Date(now - 60000).toISOString(), items: [] };
  for (const routeWide of [false, true]) {
    const state: WatchState = { rules: { ...emptyRules, routeWide }, events: [], wishes: before };
    const res = updateWatch(state, undefined, undefined, [], {
      wishes: batch([item]),
      zalbang: null,
    });
    expect(res.added.length).toBe(routeWide ? 1 : 0);
  }
});
