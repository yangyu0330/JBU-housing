import { load } from "cheerio/slim";
import { z } from "zod";
import { lhList } from "@/config/public-housing";
import { liveNotice, noticeUrl, noticesSnapshot, type LiveNotice } from "@/lib/housing-market";
import { koreaTime } from "@/lib/room-posts";
import { publicReader, readPublic } from "./public-source";

const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
const date = (s: string) => z.iso.date().parse(s.trim().replaceAll(".", "-"));
function cities(text: string) {
  return (["고양시", "양주시"] as const).filter((city) =>
    city === "고양시"
      ? /고양(?:시|삼송|지축|행신|장항|창릉|향동|원흥|덕은|일산|화정|덕양|[^가-힣]|$)/.test(text)
      : /(?<!남)양주(?:시|회천|옥정|고읍|장흥|[^가-힣]|$)/.test(text),
  );
}
export function parseNoticeList(html: string) {
  const $ = load(html);
  const count = normalize($(".bbs_total").first().text()).match(/전체\s*([\d,]+)\s*건/);
  if (
    !count ||
    $("#cnpCd option[selected]").attr("value") !== "41" ||
    !$('input[name="mi"][value="1026"]').length
  )
    throw new Error("LH list");
  const total = Number(count[1].replaceAll(",", ""));
  const links = $("tbody tr a.wrtancInfoBtn");
  if (links.length !== Math.min(total, 100)) throw new Error("LH rows");
  const items = new Map<string, LiveNotice>();
  for (const link of links.toArray()) {
    const a = $(link),
      cells = a.closest("tr").children("td");
    const group = a.attr("data-id3");
    if (group !== "06" && group !== "13") continue;
    const title = normalize(a.clone().find("em").remove().end().text());
    const regions = cities(title);
    if (!regions.length && !/(?:경기(?!남부)|수도권|전국)/.test(title)) continue;
    const end = cells.eq(6).text().trim();
    const item = liveNotice.parse({
      id: a.attr("data-id1"),
      service: a.attr("data-id2"),
      group,
      kind: a.attr("data-id4"),
      title,
      published: date(cells.eq(5).text()),
      deadline: /^\d{4}\.\d\d\.\d\d$/.test(end) ? date(end) : null,
      status: cells.eq(7).text().trim(),
      regions,
      supply: [],
    });
    items.set(item.id, item);
  }
  return { items: [...items.values()], partial: total > 100 };
}

// LH repeats the same rows in several hidden table layouts. Extract just the
// explicitly labelled units / reserve applicants layout once, never sum duplicates.
export function parseNoticeDetail(item: LiveNotice, html: string) {
  const $ = load(html);
  if ($("input#panId").attr("value") !== item.id) throw new Error("LH mismatch");
  const scope = normalize($("#aragRcrHshCts").text());
  const verified = cities(scope);
  const supply: LiveNotice["supply"] = [];
  const table = $("table")
    .filter((_, t) => {
      const cols = normalize($(t).find("thead").text()).replace(/\s/g, "");
      return cols.includes("공급호수(당첨자)모집인원(예비자)신청건수인터넷청약");
    })
    .first();
  for (const row of table.find("tbody tr").toArray()) {
    const cells = $(row)
      .children("td")
      .toArray()
      .map((c) => normalize($(c).text()));
    const place = cells.find((s) =>
      /^(경기도 )?(고양시|양주시) [가-힣0-9 ]+(?:동|면|읍|리)$/.test(s),
    );
    const units = cells.at(-4),
      applicants = cells.at(-3);
    if (!place || !units || !applicants || !/^\d+$/.test(units) || !/^\d+$/.test(applicants))
      continue;
    supply.push({ place, units: Number(units), applicants: Number(applicants) });
  }
  const regions = cities([...item.regions, ...verified, ...supply.map((s) => s.place)].join(" "));
  // "경기북부" on its own is insufficient. For example a Guri-only call is ineligible.
  if (!regions.length) return null;
  function time(field: "St" | "Clsg") {
    const d = html.match(
      new RegExp("var\\s+sbscAcp" + field + "Dt\\s*=\\s*'(\\d{4}\\.\\d\\d\\.\\d\\d)'"),
    );
    const t = html.match(new RegExp("var\\s+sbscAcp" + field + "Hm\\s*=\\s*'(\\d\\d:\\d\\d)'"));
    return d && t ? date(d[1]) + "T" + t[1] + ":00" : undefined;
  }
  const from = time("St"),
    to = time("Clsg");
  // Link to the public sheet on explicit user action only. Never request LH attachment paths here.
  const listFile = $("a[href]")
    .toArray()
    .flatMap((a) => {
      const file = $(a)
        .attr("href")
        ?.match(/^javascript:fileDownLoad\('(\d{5,15})'\);?$/);
      return file && /주택목록[^.]*\.xlsx$/i.test(normalize($(a).text()).replace(/\s/g, ""))
        ? [file[1]]
        : [];
    });
  return liveNotice.parse({
    ...item,
    regions,
    supply,
    ...(listFile.length === 1 ? { listFile: listFile[0] } : {}),
    ...(from && to && from < to ? { from, to } : {}),
  });
}

export async function collectNotices(now: number, read = readPublic) {
  const url = new URL(lhList);
  const get = await publicReader(url.origin, AbortSignal.timeout(28000), read);
  const params = {
    srchUppAisTpCd: "061339",
    uppAisTpCd: "06",
    cnpCd: "41",
    panSs: "",
    schTy: "0",
    srchY: "Y",
    startDt: koreaTime(now - 59 * 86400000).slice(0, 10),
    endDt: koreaTime(now).slice(0, 10),
    listCo: "100",
    prevListCo: "100",
    currPage: "1",
  };
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const list = parseNoticeList(await get(url.href, undefined, 4_000_000));
  let partial = list.partial;
  const items: LiveNotice[] = [];
  let attempts = 0,
    successes = 0;
  for (const item of list.items) {
    const closed = item.status === "접수마감" || item.status === "접수종료";
    if (
      closed &&
      params.endDt > (item.deadline ?? item.published) &&
      !item.regions.length &&
      (item.deadline ?? item.published) < koreaTime(now - 14 * 86400000).slice(0, 10)
    )
      continue;
    if (attempts >= 12) {
      partial = true;
      if (item.regions.length) items.push(item);
      continue;
    }
    attempts++;
    try {
      const detail = parseNoticeDetail(item, await get(noticeUrl(item), undefined, 3_000_000));
      if (detail) items.push(detail);
      successes++;
    } catch {
      partial = true;
      if (item.regions.length) items.push(item);
    }
  }
  if (attempts && !successes) throw new Error("LH details");
  return noticesSnapshot.parse({ checkedAt: new Date(now).toISOString(), items, partial });
}
