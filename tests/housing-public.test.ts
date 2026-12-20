import { describe, expect, it, vi } from "vitest";
import { collectMarket, parseContracts } from "@/server/molit";
import { parseNoticeList, parseNoticeDetail, collectNotices } from "@/server/lh";
import { publicReader, readPublic } from "@/server/public-source";
import { marketPeriod, verifiedMarket, liveStage, noticeUrl } from "@/lib/housing-market";
import { createFeedCache } from "@/server/feed-cache";

const now = Date.parse("2026-12-20T00:00:00Z");
const period = marketPeriod(now);
const header =
  "NO,시군구,전월세구분,전용면적(㎡),계약년월,계약일,보증금(만원),월세금(만원),계약기간,계약구분,기타";
const row = '1,경기도 고양시 덕양구 화정동,월세,23.2,202612,9,"1,000",45,202612~202712,신규,미사용';
const file = (...lines: string[]) => ["공개 자료", header, ...lines].join("\r\n");
const allow = "User-agent: *\nDisallow: /private\nDisallow: /lhapply/lhFile.do";
const id = "2015122300021154";
const noticeRow = (title: string, panId = id, group = "13") =>
  '<tr><td>1</td><td>임대</td><td><a class="wrtancInfoBtn" data-id1="' +
  panId +
  '" data-id2="03" data-id3="' +
  group +
  '" data-id4="26">' +
  title +
  "<em>New</em></a></td><td>경기</td><td>기타</td><td>2026.12.10</td><td>2026.12.23</td><td>공고중</td></tr>";
const list = (...rows: string[]) =>
  '<input name="mi" value="1026" /><select id="cnpCd"><option value="41" selected>경기도</option></select><div class="bbs_total">전체 ' +
  rows.length +
  " 건</div><table><tbody>" +
  rows.join("") +
  "</tbody></table>";
const table =
  "<table><thead><tr><th>지역</th><th>공급호수(당첨자)</th><th>모집인원(예비자)</th><th>신청건수</th><th>인터넷청약</th></tr></thead><tbody><tr><td>경기도 고양시 덕양구 향동동</td><td>1</td><td>3</td><td>0</td><td>신청</td></tr><tr><td>경기도 남양주시 다산동</td><td>15</td><td>20</td><td>0</td><td>신청</td></tr></tbody></table>";
const shell =
  '<input id="panId" value="' + id + '"/><div id="aragRcrHshCts">경기도 남양주시, 구리시</div>';
const detail =
  shell +
  table +
  table +
  "<script>var sbscAcpStDt = '2026.12.21';var sbscAcpStHm='10:00';var sbscAcpClsgDt='2026.12.23';var sbscAcpClsgHm='16:00';</script>" +
  "<a href=\"javascript:fileDownLoad('69849217');\">경기 공급대상 주택 목록.xlsx</a>";
const listed = list(noticeRow("경기북부 청년 매입임대"));
describe("공개 자료 원본 계약", () => {
  it("90일 기준은 한국 날짜이고 신규 월세와 10~33㎡만 원 단위로 남긴다", () => {
    expect(period).toEqual({ from: "2026-09-22", to: "2026-12-20" });
    expect(marketPeriod(Date.parse("2026-12-20T15:00:00Z")).to).toBe("2026-12-21");
    const data = file(
      row,
      row.replace("23.2", "9.99"),
      row.replace("23.2", "33.1"),
      row.replace("신규", "갱신"),
      row.replace("월세", "전세"),
      row.replace("화정동", "기타동"),
    );
    const deals = parseContracts(data, "B", 41281, period, 6);
    expect(deals).toEqual([
      {
        area: "화정동",
        house: "연립다세대",
        signedOn: "2026-12-09",
        sqm: 23.2,
        depositKrw: 10000000,
        rentKrw: 450000,
        months: 12,
      },
    ]);
    expect(
      parseContracts(file(row).replace("전용면적", "계약면적"), "C", 41281, period, 1)[0].house,
    ).toBe("단독다가구");
    expect(
      parseContracts(file(row).replace("202612~202712", "-"), "D", 41281, period, 1)[0].months,
    ).toBeNull();
    const snapshot = { ...period, checkedAt: new Date(now).toISOString(), deals };
    expect(verifiedMarket.safeParse(snapshot).success).toBe(true);
    expect(verifiedMarket.safeParse({ ...snapshot, from: snapshot.to }).success).toBe(false);
    expect(
      verifiedMarket.safeParse({ ...snapshot, deals: [{ ...deals[0], signedOn: "2026-08-12" }] })
        .success,
    ).toBe(false);
  });
  it("누락·범위 불일치·날짜 오류·형식 변경은 조용히 0건으로 처리하지 않는다", () => {
    for (const raw of [
      file(row, row),
      file(row.replace("덕양구", "일산동구")),
      file(row.replace("202612", "202512")),
      file(row.replace("1,000", "100,0")),
      file(row).replace("시군구", "주소"),
      file(row + ",추가"),
      "<html>점검</html>",
    ]) {
      expect(() => parseContracts(raw, "D", 41281, period, 1)).toThrow();
    }
  });
  it("9개 지역·유형 조합을 확인하고 수량이 있을 때만 해당 공개 CSV를 받는다", async () => {
    const read = vi.fn(async (url: string, _signal: AbortSignal, form?: URLSearchParams) => {
      if (url.endsWith("robots.txt")) return allow;
      if (!form) return "ptXlsDownDataCheck.do ptXlsCSVDown.do srhDelngSecd";
      expect(form.get("srhFromDt")).toBe(period.from);
      expect(form.get("srhToDt")).toBe(period.to);
      if (url.endsWith("ptXlsDownDataCheck.do"))
        return JSON.stringify({
          cnt: form.get("srhSggCd") === "41281" && form.get("srhThingNo") === "B" ? 1 : 0,
        });
      return file(row);
    });
    const snapshot = await collectMarket(now, read);
    expect(snapshot.deals).toHaveLength(1);
    expect(read).toHaveBeenCalledTimes(12);
    expect(read.mock.calls.every(([url]) => new URL(url).origin === "https://rt.molit.go.kr")).toBe(
      true,
    );
  });
});
describe("LH 공고", () => {
  it("남양주를 양주로 읽지 않고 공급지역과 공급·예비를 대조한다", () => {
    const { items } = parseNoticeList(
      list(
        noticeRow("남양주 청년", "2025122300021154"),
        noticeRow("경기북부 청년 매입임대"),
        noticeRow("고양·양주 공고", "2015122300021152", "06"),
        noticeRow("고양 일반분양", "2015122300021153", "05"),
      ),
    );
    expect(items).toHaveLength(2);
    expect(items[0].regions).toEqual([]);
    expect(items[1].regions).toEqual(["고양시", "양주시"]);
    expect(items[0].title).toBe("경기북부 청년 매입임대");
    expect(parseNoticeDetail(items[0], shell)).toBeNull();
    const call = parseNoticeDetail(items[0], detail)!;
    expect(call.supply).toEqual([
      { place: "경기도 고양시 덕양구 향동동", units: 1, applicants: 3 },
    ]);
    expect(call.listFile).toBe("69849217");
    expect(call.regions).toEqual(["고양시"]);
    expect(liveStage(call, now)).toBe("접수 예정");
    expect(liveStage(call, Date.parse("2026-12-21T01:00:00Z"))).toBe("접수 기간");
    expect(liveStage(call, Date.parse("2026-12-23T07:00:00Z"))).toBe("접수 종료");
    expect(() => parseNoticeDetail(items[0], detail.replace(id, "1234567890"))).toThrow(
      "LH mismatch",
    );
    expect(() => parseNoticeList(listed.replace("전체 1", "전체 2"))).toThrow("LH rows");
    expect(() => parseNoticeList(listed.replace('value="41"', 'value="11"'))).toThrow("LH list");
  });
  it("목록과 상세만 확인하며 첨부는 요청하지 않고 지역 검증 실패 시 전체를 비우지 않는다", async () => {
    const read = vi.fn(async (url: string) =>
      url.endsWith("robots.txt") ? allow : url.includes("panId=") ? detail : listed,
    );
    const result = await collectNotices(now, read);
    expect(result.items).toHaveLength(1);
    expect(result.partial).toBe(false);
    expect(read.mock.calls[2][0]).toBe(noticeUrl(result.items[0]));
    expect(read).toHaveBeenCalledTimes(3);
    await expect(
      collectNotices(now, async (url) => (url.endsWith("robots.txt") ? allow : listed)),
    ).rejects.toThrow("LH details");
  });
});
describe("출처별 자동 갱신", () => {
  it("원래 출처만 요청하고 로봇 접근 제한과 응답 크기를 지킨다", async () => {
    const read = vi.fn(async (url: string) => (url.endsWith("robots.txt") ? allow : "ok"));
    const get = await publicReader("https://example.org", new AbortController().signal, read);
    expect(await get("https://example.org/public")).toBe("ok");
    for (const url of [
      "https://example.org/private",
      "https://elsewhere.test/data",
      "https://user@example.org/public",
    ])
      await expect(get(url)).rejects.toThrow("robots");
    expect(read).toHaveBeenCalledTimes(2);
    await expect(
      publicReader(
        "https://example.org",
        new AbortController().signal,
        async () => "<html>점검</html>",
      ),
    ).rejects.toThrow("robots format");
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("12345"));
    try {
      await expect(
        readPublic("https://example.org/public", new AbortController().signal, undefined, 4),
      ).rejects.toThrow("size");
      expect(f.mock.calls[0][1]?.redirect).toBe("error");
    } finally {
      f.mockRestore();
    }
  });
  it("동시 요청을 합치고 실패 시 마지막 정상본을 쓰되 재시도·만료를 지킨다", async () => {
    let clock = now;
    const data = { checkedAt: new Date(now).toISOString(), items: [1] };
    const read = vi.fn(async () => {
      throw new Error("damaged file");
    });
    const write = vi.fn(async () => {
      throw new Error("read-only");
    });
    const collect = vi.fn(async () => {
      if (clock > now) throw new Error("maintenance");
      return data;
    });
    const load = createFeedCache({
      storage: { read, write },
      collect,
      clock: () => clock,
      interval: 6000,
      maxAge: 12000,
      retry: 3000,
    });
    await Promise.all([load(), load(), load()]);
    expect(write).toHaveBeenCalledOnce();
    expect(collect).toHaveBeenCalledOnce();
    clock += 5999;
    expect((await load())?.stale).toBe(false);
    clock++;
    expect(await load()).toEqual({ ...data, stale: true });
    clock += 2999;
    await load();
    expect(collect).toHaveBeenCalledTimes(2);
    clock++;
    await load();
    expect(collect).toHaveBeenCalledTimes(3);
    clock += 3000;
    expect(await load()).toBeNull();
    expect(read).toHaveBeenCalledOnce();
  });
});
