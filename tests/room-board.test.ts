import { describe, it, expect, vi } from "vitest";
import { readListing } from "@/lib/listing-import";
import { collectBoard, groupPosts, parseBoard, parsePost, readOptions } from "@/server/room-board";
import { createRoomCache, retryMs, startRoomUpdates } from "@/server/room-cache";
import {
  ageInDays,
  goyangBoard,
  isRecent,
  koreaTime,
  matchingPosts,
  maxStaleMs,
  parsePricePair,
  postUrl,
  refreshMs,
  roomFeed,
  sameOption,
  type RoomPost,
  type RoomSnapshot,
} from "@/lib/room-posts";

const now = Date.parse("2026-12-20T11:00:00+09:00");
const date = "2026-12-18";
const pair = { depositKrw: 3_000_000, rentKrw: 200_000 };
const item = { id: "429", title: "새 원룸", posted: date };
const post: RoomPost = {
  id: item.id,
  posted: date,
  location: "화정역",
  type: "원룸텔",
  loft: true,
  options: [pair],
  earlier: [],
};
const robots = "User-agent: *\nDisallow: /blocked";
function row(id: string, posted = date, title = "고양 원룸", area = "고양") {
  return (
    '<ul><li class="W10">' +
    area +
    '</li><li class="title"><a href="/board.es?bid=0022&act=view&list_no=' +
    id +
    '">' +
    title +
    '</a></li><li class="W13 nowrap">이름</li><li class="W13 m-br">' +
    posted.replaceAll("-", "/") +
    "</li></ul>"
  );
}
const board = (rows: string[], total = rows.length, page = 1) =>
  '<input name="bid" value="0022"><select name="cg_code"><option value="C02" selected="selected">고양</option></select>' +
  '<p class="page_info"><span class="total_page"><b>' +
  total +
  '건</b></span><span class="current_page"><strong>' +
  page +
  "</strong></span></p>" +
  '<div class="tstyle_list"><div id="listView">' +
  rows.join("") +
  "</div></div>";
const article = (id: string, body: string, posted = date) =>
  '<input name="bid" value="0022"><input name="list_no" value="' +
  id +
  '"><div class="tstyle_view"><ul><li class="date"><span>' +
  posted.replaceAll("-", "/") +
  '</span></li><li class="cate"><span>고양</span></li></ul><div class="tb_contents">' +
  body +
  "</div></div>";
const data = (at: number, posts: RoomPost[] = [post]): RoomSnapshot => ({
  checkedAt: new Date(at).toISOString(),
  partial: false,
  posts,
});
const missing = async (): Promise<never> => {
  throw new Error("unavailable");
};

describe("고양 모집 글을 읽을 때", () => {
  it("동네가 다른 줄의 보증금과 월세를 한 방으로 합치지 않는다", () => {
    const mixed = readListing({ text: "화정동 원룸 보증금 500만원\n\n고양동 원룸 월세 35만원" });
    expect(mixed.ambiguous).toBe(true);
    expect(mixed.values).toMatchObject({ depositKrw: null, rentKrw: null });
    expect(
      readListing({ text: "화정동 원룸 보증금 500만원\n화정동 원룸 월세 35만원" }).values,
    ).toMatchObject({ depositKrw: 5000000, rentKrw: 350000 });
  });
  it("최소·복수 기간이나 인하 전 월세로 계약 조건을 채우지 않는다", () => {
    const parse = (text: string) => readListing({ text }).values;
    for (const term of [
      "최소 거주 3개월",
      "계약기간 6개월 이상",
      "계약기간 1년 또는 2년",
      "최대 계약기간 1년",
      "계약기간 6개월 혹은 12개월",
      "최소 계약기간 6개월",
    ])
      expect(parse("월세 500/45 " + term).months).toBeNull();
    expect(parse("월세 500/45 계약기간 1년 6개월").months).toBe(18);
    expect(parse("월세 45만 원에서 42만 원으로 인하").rentKrw).toBeNull();
    expect(parse("월세 45만 원 + 관리비 5만 5천 원, 계약기간 1년")).toMatchObject({
      rentKrw: 450000,
      feeKrw: 55000,
      months: 12,
    });
  });
  it("첫 달 및 계절 요금과 복수 계약 선택지를 한 금액이나 기간으로 확정하지 않는다", () => {
    const parse = (text: string) => readListing({ text }).values;
    expect(parse("월세 500/45 첫 달만, 둘째 달부터 52만 원")).toMatchObject({
      depositKrw: 5000000,
      rentKrw: null,
    });
    expect(parse("보증금 500만 원 월세 40만 원(방학) / 학기 중 48만 원").rentKrw).toBeNull();
    expect(parse("월세 50만 원 → 43만 원으로 조정").rentKrw).toBeNull();
    expect(parse("월세 500/45 관리비 4만 원(여름), 겨울엔 8만 원")).toMatchObject({
      rentKrw: 450000,
      feeKrw: null,
    });
    expect(parse("월세 500/45 계약기간 6개월, 1년 중 택1").months).toBeNull();
    expect(parse("보증금 1천만 원 월세 40만 원 관리비 3만 원 전기세 2만 원")).toMatchObject({
      depositKrw: 10000000,
      rentKrw: 400000,
      feeKrw: 30000,
    });
  });
  it("창문 또는 계약기간이 다른 모집 글을 하나로 묶지 않는다", () => {
    const post = (id: string, window: string, period: number) =>
      parsePost(
        article(
          id,
          "고양시 덕양구 가상로 9876 원룸 복층 아님 보증금 500만원 월세 45만원 (창문 " +
            window +
            ") 계약기간 " +
            period +
            "개월",
        ),
        { ...item, id },
      )!;
    const older = post("430", "있음", 12);
    expect(older.data.loft).toBe(false);
    expect(groupPosts([post("431", "있음", 12), older])).toHaveLength(1);
    expect(groupPosts([post("431", "있음", 6), older])).toHaveLength(2);
    expect(groupPosts([post("431", "없음", 12), older])).toHaveLength(2);
  });
  it("한국 자정에 90일 경계를 적용하고 미래 날짜를 노출하지 않는다", () => {
    const midnight = Date.parse("2026-12-19T15:00:00Z");
    expect(koreaTime(midnight)).toBe("2026-12-20 00:00");
    expect(ageInDays("2026-09-21", midnight)).toBe(90);
    expect(isRecent("2026-09-21", midnight - 1)).toBe(true);
    expect(isRecent("2026-09-21", midnight)).toBe(false);
    expect(isRecent("2026-12-21", midnight)).toBe(false);
  });
  it("고양 분류만, 최신순으로 정렬하고 중복 ID, 완료, 기간 밖을 제외한다", () => {
    const html = board([
      row("12", "2026-11-11"),
      row("25"),
      row("25"),
      row("22", date, "계약 완료"),
      row("26", date, "고양동", "충청"),
      row("15", "2026-06-15"),
      row("99", "2027-03-05"),
    ]);
    expect(parseBoard(html, now).items.map((p) => p.id)).toEqual(["25", "12"]);
    expect(parseBoard(board([]), now).items).toEqual([]);
  });
  it("구조 변경, 외부 링크, 다른 게시판, 잘린 목록은 빈 목록으로 오인하지 않는다", () => {
    for (const html of [
      "<html>점검 중</html>",
      board([row("13")], 2),
      board([row("1")]).replace("/board.es", "https://not-school.invalid/board.es"),
      board([row("1")]).replace("bid=0022", "bid=0028"),
      board([row("not-an-id")]),
      board([row("2")]).replace("W10", "unknown"),
      board([row("2", "2026-02-30")]),
    ])
      expect(() => parseBoard(html, now)).toThrow();
  });
  it("금액의 만 원 단위, 창문 유무, 복수 선택지를 보존하고 중복을 제거한다", () => {
    const prices = readOptions(
      "보증금 300만 원 월세 30만원(창문 방)\n보증금:300만원 / 월세20만원(창문 없음)\n보증금 300만원 월세 30만원(창문 방)",
    );
    expect(prices).toEqual([
      { ...pair, window: "창문 없음" },
      { depositKrw: 3000000, rentKrw: 300000, window: "창문 있음" },
    ]);
    expect(readOptions("보증금 1,000만원 월세 42.5만")).toEqual([
      { depositKrw: 10000000, rentKrw: 425000 },
    ]);
  });
  it("단위가 불분명한 금액, 범위, 연세와 관리비, 연락처를 가격으로 쓰지 않는다", () => {
    for (const text of [
      "300/45",
      "보증금 100 월세 30",
      "보증금 100만원 연세 250만원",
      "보증금 300만원 관리비 5만원",
      "주 15만원, 월세 30만원",
      "보증금 500만원 월세 35~40만원",
      "보증금 500만원 월세 35만원~40만원",
      "보증금 500만원 월세 35만원부터",
      "보증금 500만원 월세 30만원대",
      "보증금 500만원 월세 0원",
      "010-0000-0000",
    ])
      expect(readOptions(text), text).toEqual([]);
  });
  it("개인정보와 홍보 문구, 이미지, 본문 스크립트를 전달하지 않는다", () => {
    const result = parsePost(
      article(
        "429",
        "화정역 복층 원룸텔<br>보증금 300만원 월세 20만원<br>담당자 010-0000-0000 someone@example.com <script>보증금 10만원 월세 5만원</script><img src='https://not-school.invalid/x'>",
      ),
      item,
    );
    expect(result?.data).toEqual(post);
    expect(
      roomFeed.safeParse({
        ...data(now),
        posts: [{ ...post, contact: "누락되어야 함" }],
        stale: false,
      }).success,
    ).toBe(false);
    expect(parsePost(article("429", "모집 종료"), item)).toBeNull();
    expect(parsePost(article("429", "화정역 고시텔"), item)?.data.options).toEqual([]);
    expect(() => parsePost(article("1", "본문"), item)).toThrow();
    expect(() => parsePost(article("429", "본문").replace("고양", "충청"), item)).toThrow();
    expect(() => parsePost(article("429", "본문", "2025-01-01"), item)).toThrow();
  });
  it("주소와 가격이 같은 재등록만 묶고 오래된 글의 ID를 유지한다", async () => {
    const read = vi.fn(async (url: string) => {
      if (url.endsWith("robots.txt")) return robots;
      if (url === goyangBoard) return board([row("4"), row("3"), row("2"), row("1")]);
      const id = new URL(url).searchParams.get("list_no")!;
      return article(
        id,
        "고양시 덕양구 가상로 12번길 " +
          (id === "2" ? "55" : "36") +
          "<br>보증금 300만원 월세 " +
          (id === "1" ? "50" : "20") +
          "만원",
      );
    });
    const snapshot = await collectBoard(now, read);
    expect(snapshot.posts.map((p) => [p.id, p.earlier])).toEqual([
      ["4", ["3"]],
      ["2", []],
      ["1", []],
    ]);
    expect(JSON.stringify(snapshot)).not.toContain("가상로");
    expect(read.mock.calls.map((call) => call[0])).toContain(postUrl("4"));
    expect(sameOption({ id: "3", posted: date, price: pair }, snapshot.posts[0], pair)).toBe(true);
  });
  it("게시판 한 페이지를 넘겨도 동일 글은 한 번만 읽고 상세 오류는 따로 알린다", async () => {
    const read = vi.fn(async (url: string) => {
      if (url.endsWith("robots.txt")) return robots;
      if (url === goyangBoard)
        return board(
          Array.from({ length: 10 }, (_, i) => row(String(12 - i))),
          12,
        );
      if (url === goyangBoard + "&nPage=2") return board([row("3"), row("1")], 12, 2);
      const id = new URL(url).searchParams.get("list_no")!;
      return id === "4" ? missing() : article(id, id === "9" ? "만실" : "자취방");
    });
    const snapshot = await collectBoard(now, read);
    expect(snapshot.partial).toBe(true);
    expect(snapshot.posts).toHaveLength(9);
    expect(snapshot.posts.at(-1)?.id).toBe("1");
    expect(read.mock.calls.filter((c) => c[0] === postUrl("3"))).toHaveLength(1);
  });
  it("일부 상세가 실패해도 마감이 확인된 글을 지난 목록에서 되살리지 않는다", async () => {
    const result = await collectBoard(now, async (url) => {
      if (url.endsWith("robots.txt")) return robots;
      if (url === goyangBoard)
        return board([row("3", date, "[마감] 화정 원룸"), row("2"), row("1")]);
      if (url === postUrl("2")) return article("2", "이미 계약되었습니다.");
      return missing();
    });
    expect(result).toMatchObject({ partial: true, posts: [] });
  });
  it("로봇 정책을 먼저 확인하고 접근 제한 또는 상세 전체 실패 시 중단한다", async () => {
    for (const policy of ["<html>잠시 후</html>", "User-agent: *\nDisallow: /board.es"]) {
      const read = vi.fn(async () => policy);
      await expect(collectBoard(now, read)).rejects.toThrow();
      expect(read).toHaveBeenCalledTimes(1);
    }
    await expect(
      collectBoard(now, async (url) => (url.endsWith("robots.txt") ? robots : board([row("1")]))),
    ).rejects.toThrow("details");
  });
});
describe("게시판 갱신", () => {
  it("방문이 없어도 시작 직후와 6시간 뒤 수집하고, 실패 후 15분 뒤 복구한다", async () => {
    vi.useFakeTimers({ now });
    try {
      const collect = vi.fn(async (at: number) => {
        if (at === now + refreshMs) return missing();
        return data(at, at === now ? [post] : [{ ...post, id: "431" }]);
      });
      const write = vi.fn<(snapshot: RoomSnapshot) => Promise<void>>().mockResolvedValue(undefined);
      const load = createRoomCache(collect, { read: missing, write });
      const timer = startRoomUpdates(load);
      await vi.advanceTimersByTimeAsync(0);
      expect(write.mock.calls[0][0].posts[0].id).toBe("429");
      await vi.advanceTimersByTimeAsync(refreshMs - 1);
      expect(collect).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(collect).toHaveBeenCalledTimes(2);
      expect(write).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(retryMs);
      expect(collect.mock.calls.map(([time]) => time)).toEqual([
        now,
        now + refreshMs,
        now + refreshMs + retryMs,
      ]);
      expect(write.mock.calls[1][0].posts[0].id).toBe("431");
      clearInterval(timer);
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });
  it("상한에 걸린 일부 목록은 실패 재시도 주기마다 재수집하지 않는다", async () => {
    const collect = vi.fn(async (t: number) => data(t));
    const cached = { ...data(now), partial: true };
    const load = createRoomCache(
      collect,
      { read: async () => cached, write: missing },
      () => now + retryMs,
    );
    expect(await load()).toEqual({ ...cached, stale: false });
    expect(collect).not.toHaveBeenCalled();
  });
  it("동시 요청을 하나로 묶고 6시간 뒤 새 글과 사라진 글을 반영한다", async () => {
    let at = now;
    const fetch = vi.fn(async (time: number) =>
      data(time, time === now ? [post] : [{ ...post, id: "430" }]),
    );
    const write = vi.fn(async () => {});
    const load = createRoomCache(fetch, { read: missing, write }, () => at);
    const results = await Promise.all([load(), load(), load()]);
    expect(results[0]?.posts).toEqual([post]);
    expect(fetch).toHaveBeenCalledTimes(1);
    at += refreshMs - 1;
    expect((await load())?.stale).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    at++;
    expect((await load())?.posts.map((p) => p.id)).toEqual(["430"]);
    expect(write).toHaveBeenCalledTimes(2);
  });
  it("마지막 확인 시각을 그대로 두고 15분간 재요청을 제한하며 48시간 이후에는 숨긴다", async () => {
    let at = now;
    const fetch = vi.fn(missing),
      write = vi.fn(async () => {});
    const load = createRoomCache(fetch, { read: async () => data(now), write }, () => at);
    expect((await load())?.stale).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    at += refreshMs;
    expect(await load()).toEqual({ ...data(now), stale: true });
    at += retryMs - 1;
    expect((await load())?.stale).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    at = now + maxStaleMs;
    expect(await load()).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });
  it("첫 조회 장애를 0건과 구분하고 읽기 전용 서버에서도 회복한다", async () => {
    let at = now;
    const load = createRoomCache(
      (t) => (t === now ? missing() : Promise.resolve(data(t, []))),
      { read: missing, write: missing },
      () => at,
    );
    expect(await load()).toBeNull();
    at += retryMs;
    expect(await load()).toEqual({ ...data(at, []), stale: false });
  });
});
describe("게시글 비교", () => {
  it("보증금과 월세가 동시에 맞는 한 쌍만 고르고 가격 미상은 상한에서 제외한다", () => {
    const posts = [
      { ...post, options: [pair, { depositKrw: 1000000, rentKrw: 400000 }] },
      { ...post, id: "7", options: [] },
    ];
    expect(matchingPosts(posts, { deposit: null, rent: null })).toHaveLength(2);
    expect(matchingPosts(posts, { deposit: 2000000, rent: 300000 })).toEqual([]);
    expect(matchingPosts(posts, { deposit: 3000000, rent: 200000 })).toEqual([post]);
    expect(posts[0].options).toHaveLength(2);
  });
  it("직접 입력에만 단축 표기를 허용하고 연락처나 여러 금액이 섞이면 거절한다", () => {
    expect(parsePricePair("300/20")).toEqual(pair);
    expect(parsePricePair("월세 1,000 / 45.5만원")).toEqual({
      depositKrw: 10000000,
      rentKrw: 455000,
    });
    expect(parsePricePair("０／５０")).toEqual({ depositKrw: 0, rentKrw: 500000 });
    for (const text of [
      "10,00/50",
      "-1/40",
      "010-0000-0000",
      "2026/12/20",
      "500/0",
      "300/30 관리비 5",
      "10000000/500000",
      "500/40~50",
    ])
      expect(parsePricePair(text)).toBeNull();
  });
});
