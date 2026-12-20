import { leaseDuration, variableCharge } from "@/lib/lease-terms";
import { load } from "cheerio/slim";
import robotsParser from "robots-parser";
import { z } from "zod";
import {
  advertisedPrice,
  buildingTypes,
  goyangBoard,
  isRecent,
  locations,
  postId,
  postUrl,
  roomSnapshot,
  type AdvertisedPrice,
  type RoomPost,
  type RoomSnapshot,
} from "@/lib/room-posts";

const origin = new URL(goyangBoard).origin;
const robotsUrl = origin + "/robots.txt";
const userAgent = "JBUHousing/1.0";
const pageSize = 10;
const pageLimit = 3;
const closed =
  /(?:계약|거래|임대|입주|모집|분양|예약)\s*(?:완료|마감(?!\s*(?:예정|일|\d))|종료|되었|됐)|[[(【]\s*마감\s*[\])】]|(?:^|\s)마감$|마감됐|마감되었습니다|공실\s*(?:없음|없습니다)|만실|방\s*구합니다/;
type Item = { id: string; posted: string; title: string };
type Parsed = { data: RoomPost; key?: string };
const clean = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim();
const readDate = (s: string) => z.iso.date().parse(s.trim().replaceAll("/", "-"));

export function parseBoard(html: string, now: number, page = 1) {
  const $ = load(html);
  const list = $(".tstyle_list #listView");
  const total = $(".page_info .total_page b").text().trim().replaceAll(",", "");
  if (
    list.length !== 1 ||
    !/^\d+건$/.test(total) ||
    $(".page_info .current_page strong").text().trim() !== String(page) ||
    $("select[name=cg_code] option[value=C02][selected]").text().trim() !== "고양" ||
    $("input[name=bid]").first().attr("value") !== "0022"
  )
    throw new Error("board");
  const rows = list.children("ul");
  const remaining = Number(total.slice(0, -1)) - (page - 1) * pageSize;
  if (rows.length !== Math.min(remaining, pageSize)) throw new Error("incomplete");
  const items = new Map<string, Item>();
  const closedIds: string[] = [];
  let recent = 0;
  rows.each((_, row) => {
    const cells = $(row);
    const category = cells.children("li.W10").text().trim();
    if (category === "충청") return;
    if (category !== "고양") throw new Error("category");
    const posted = readDate(cells.children("li.W13:not(.nowrap)").text());
    if (!isRecent(posted, now)) return;
    recent++;
    const link = cells.find("li.title a").first();
    const url = new URL(link.attr("href") ?? "", origin);
    if (
      url.origin !== origin ||
      url.pathname !== "/board.es" ||
      url.searchParams.get("bid") !== "0022" ||
      url.searchParams.get("act") !== "view"
    )
      throw new Error("link");
    const id = postId.parse(url.searchParams.get("list_no"));
    const title = clean(link.text());
    if (closed.test(title) && !/방\s*구합니다/.test(title)) closedIds.push(id);
    if (title && !closed.test(title) && !items.has(id)) items.set(id, { id, posted, title });
  });
  return {
    items: [...items.values()].sort(
      (a, b) => b.posted.localeCompare(a.posted) || Number(b.id) - Number(a.id),
    ),
    closedIds,
    hasMore: recent === pageSize && remaining > pageSize,
  };
}

// Require the two amounts and their units together. Do not guess monthly prices
// from a phone number, an annual/semester offer, a range or an unlabelled fraction.
export function readOptions(text: string): AdvertisedPrice[] {
  const matches = text.matchAll(
    /보증금\s*[:：]?\s*(\d{1,3}(?:,\d{3})+|\d{1,6})\s*만\s*원?\s*[,/·+|]?\s*월세\s*[:：]?\s*(\d{1,4}(?:\.\d{1,2})?)\s*만(?:[ \t]*원|(?![ \t]*원))(?![ \t]*(?:[~～∼–—+-]|부터|이상|이하|대|또는|\d))[ \t]*(?:\(([^()\n]{1,18})\))?/gu,
  );
  const prices = new Map<string, AdvertisedPrice>();
  for (const match of matches) {
    const [raw, deposit, rent, label] = match;
    const end = match.index + raw.split("(")[0].length;
    if (variableCharge(text, match.index, end)) continue;
    const item = advertisedPrice.safeParse({
      depositKrw: Number(deposit.replaceAll(",", "")) * 10000,
      rentKrw: Math.round(Number(rent) * 10000),
      window:
        label && /창문\s*(없|무)/.test(label)
          ? "창문 없음"
          : label && /창문\s*(있|방|유)/.test(label)
            ? "창문 있음"
            : undefined,
    });
    if (item.success) prices.set(JSON.stringify(item.data), item.data);
  }
  return prices.size > 10 ? [] : [...prices.values()].sort((a, b) => a.rentKrw - b.rentKrw);
}

export function parsePost(html: string, item: Item): Parsed | null {
  const $ = load(html);
  const view = $(".tstyle_view");
  const article = view.find(".tb_contents");
  if (
    view.length !== 1 ||
    article.length !== 1 ||
    $("input[name=bid]").first().attr("value") !== "0022" ||
    $("input[name=list_no]").first().attr("value") !== item.id ||
    view.find("li.cate span").text().trim() !== "고양" ||
    readDate(view.find("li.date span").text()) !== item.posted
  )
    throw new Error("post");
  article.find("script,style,iframe,object,noscript,template").remove();
  article.find("br").replaceWith("\n");
  article.find("p,li,div").append("\n");
  const body = article.text().normalize("NFKC");
  const text = clean(item.title + " " + body);
  if (closed.test(text)) return null;
  const location = locations.find((l) => text.includes(l)) ?? "고양";
  const type = buildingTypes.find((t) => text.includes(t)) ?? "자취방";
  const options = readOptions(body);
  const { months } = leaseDuration(text);
  const data: RoomPost = {
    id: item.id,
    posted: item.posted,
    type,
    location,
    loft: text.includes("복층") && !/복층(?:이|은|이란)?\s*(?:아니|아님|없|불가)/.test(text),
    options,
    earlier: [],
    ...(months ? { termMonths: months } : {}),
  };
  // Keep different terms and window options separate when grouping reposts.
  // The address and original text stay in this crawl and never reach storage.
  const road = text.match(
    /고양시\s*(덕양구|일산동구|일산서구)\s*([가-힣\d]+(?:로|길)\s*(?:\d+번길)?)\s+(\d+(?:-\d+)?)(?=\s|$|[,.)])/,
  );
  const key =
    road && options.length
      ? JSON.stringify([
          road[0].replaceAll(" ", ""),
          type,
          data.loft,
          data.termMonths ?? null,
          options.map((p) => [p.depositKrw, p.rentKrw, p.window ?? null]).sort(),
        ])
      : undefined;
  return { data, key };
}

export function groupPosts(parsed: Parsed[]) {
  const seen = new Map<string, RoomPost>();
  const posts: RoomPost[] = [];
  for (const { data, key } of parsed) {
    const newer = key && seen.get(key);
    if (newer) newer.earlier.push(data.id);
    else {
      const post = { ...data, earlier: [] as string[] };
      posts.push(post);
      if (key) seen.set(key, post);
    }
  }
  return posts;
}

async function readPage(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    redirect: "error",
    cache: "no-store",
    headers: { "User-Agent": userAgent },
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (!response.ok || !response.body) throw new Error("unavailable");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "",
    size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > 1_000_000) {
      await reader.cancel();
      throw new Error("too large");
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function collectBoard(now: number, read = readPage): Promise<RoomSnapshot> {
  const signal = AbortSignal.timeout(18000);
  const robots = await read(robotsUrl, signal);
  if (!/^\s*user-agent\s*:/im.test(robots)) throw new Error("robots");
  const policy = robotsParser(robotsUrl, robots);
  if (policy.getCrawlDelay(userAgent)) throw new Error("delay");
  const allowed = (url: string) => policy.isAllowed(url, userAgent) === true;
  const items = new Map<string, Item>();
  const closedIds = new Set<string>();
  let limited = false;
  for (let page = 1; page <= pageLimit; page++) {
    const url = page === 1 ? goyangBoard : goyangBoard + "&nPage=" + page;
    if (!allowed(url)) throw new Error("policy");
    const result = parseBoard(await read(url, signal), now, page);
    for (const id of result.closedIds) closedIds.add(id);
    for (const item of result.items) if (!items.has(item.id)) items.set(item.id, item);
    limited = result.hasMore;
    if (!limited) break;
  }
  const parsed: Parsed[] = [];
  let inspected = 0;
  let partial = limited;
  for (const item of items.values()) {
    if (signal.aborted) {
      partial = true;
      break;
    }
    const url = postUrl(item.id);
    if (!allowed(url)) throw new Error("policy");
    try {
      const html = await read(url, signal);
      const post = parsePost(html, item);
      inspected++;
      if (post) parsed.push(post);
      else if (!/방\s*구합니다/.test(load(html)(".tb_contents").text())) closedIds.add(item.id);
    } catch {
      partial = true;
    }
  }
  if (items.size && !inspected) throw new Error("details");
  return roomSnapshot.parse({
    checkedAt: new Date(now).toISOString(),
    partial,
    posts: groupPosts(parsed),
    ...(closedIds.size ? { closedIds: [...closedIds] } : {}),
  });
}
