import { load } from "cheerio/slim";
import { variableCharge } from "@/lib/lease-terms";
import { z } from "zod";
import records from "@/config/gosiwon.json";
import { isBusArea, type BusArea } from "@/lib/campus-buses";
import { stopPairs, type Coordinates } from "@/lib/nearby-stops";
import { koreaTime, parsePricePair, postId } from "@/lib/room-posts";
import {
  offerUrl,
  providerOrigin,
  recentOffer,
  routeOffer,
  routeSnapshot,
  widerRadius,
  verifiedRecently,
  type OfferSource,
  type RouteOffer,
} from "@/lib/route-offers";
import { publicReader, PublicResponseError, readPublic } from "./public-source";

const wishes = providerOrigin.wishes;
const neighborhood = "/rooms/gyeonggi/goyang-deogyang";
const compact = (s: string) => s.replace(/\s+/g, " ").trim();
const roomTypes = ["1.5룸", "원룸", "투룸", "오피스텔"] as const;
const residential = (s: string) => roomTypes.find((t) => s.includes(t));
export const crawlState = routeSnapshot.extend({
  // Private, bounded resume information. No URLs or page contents.
  archiveStep: z.int().min(0).max(39),
  archiveAnchor: z.int().positive().max(99999).optional(),
  lastPage: z.int().positive().max(99999).optional(),
  retryIds: postId.array().max(16),
  // Only the server needs to remember which non-matching pages it already checked.
  inspected: z.strictObject({ id: postId, at: z.iso.datetime() }).array().max(30).optional(),
});
export type CrawlState = z.infer<typeof crawlState>;

function trips(area: BusArea, point: Coordinates) {
  return stopPairs(area, point)
    .filter((t) => t.farthest <= widerRadius)
    .map(({ pick, to, from }) => ({ pick, toMeters: to.distance, fromMeters: from.distance }));
}

export function latestPage(xml: string) {
  const $ = load(xml, { xml: true });
  const pages = $("urlset > url > loc")
    .toArray()
    .flatMap((n) => {
      const m = $(n)
        .text()
        .trim()
        .match(/^https:\/\/wishes\.co\.kr\/listings\/p\/([1-9]\d{0,4})$/);
      return m ? [Number(m[1])] : [];
    });
  if (!pages.length || !pages.includes(1) || Math.max(...pages) !== new Set(pages).size)
    throw new Error("listing sitemap");
  return Math.max(...pages);
}

// Pin the archive to one page number per pass. Otherwise a growing index can
// move the sample forward at exactly the rate at which we try to look back.
export function listingPages(last: number, step: number, previousLast?: number, anchor = last) {
  const recent = Math.min(4, Math.max(2, last - (previousLast ?? last) + 1));
  const pages = new Set(Array.from({ length: recent }, (_, i) => last - i));
  const start = Math.min(last, anchor) - 2;
  if (step < 8) {
    for (const offset of [0, 8, 16, 24]) pages.add(start - offset - ((step + 2) % 8));
  } else {
    // One extra index page per normal run catches posts edited since publication.
    pages.add(start - (step - 8));
  }
  return [...pages].filter((p) => p > 0);
}

export function wishesIds(html: string, page: number) {
  const $ = load(html);
  const links = $('a[href^="/map/"]');
  const size = compact($("body").text()).match(/이 쪽에 담긴 매물\s*([\d,]+)\s*건/);
  const title = compact($("title").text());
  if (
    !new RegExp("매물 목록\\s*" + page + "\\s*쪽").test(title) ||
    !size ||
    Number(size[1].replaceAll(",", "")) !== links.length ||
    !links.length
  )
    throw new Error("listing index");
  const ids: string[] = [];
  for (const a of links.toArray()) {
    const id = $(a)
      .attr("href")
      ?.match(/^\/map\/([1-9]\d{0,9})$/)?.[1];
    const areaAndType = compact($(a).find("span").last().text());
    if (!id || !areaAndType) throw new Error("listing link");
    if (!isBusArea(areaAndType.split(" ")[0]) || !residential(areaAndType)) continue;
    if (compact($(a).find("em").first().text()) === "월세") ids.push(id);
  }
  return ids;
}

const dateString = z.iso.datetime({ offset: true });
function listingDate(raw: unknown, now: number) {
  const instant = Date.parse(dateString.parse(raw));
  if (instant > now + 60000) throw new Error("future timestamp");
  return koreaTime(instant).slice(0, 10);
}

const adSchema = z.object({
  "@type": z.literal("RealEstateListing"),
  url: z.string(),
  datePosted: dateString,
  dateModified: dateString,
  description: z.string().optional(),
  offers: z.object({
    url: z.string(),
    availability: z.string(),
    price: z.number(),
    priceCurrency: z.string(),
    priceSpecification: z.array(
      z.object({
        name: z.string(),
        price: z.number(),
        priceCurrency: z.string(),
        unitCode: z.string().optional(),
        billingDuration: z.number().optional(),
      }),
    ),
  }),
  about: z.object({
    address: z.object({ streetAddress: z.string() }),
    geo: z.object({
      latitude: z.number().min(37.5).max(37.85),
      longitude: z.number().min(126.65).max(127.1),
    }),
  }),
});

export function wishesOffer(html: string, id: string, now: number): RouteOffer | null {
  const $ = load(html);
  const title = compact($("title").text());
  const heading = compact($("h1").first().text()).normalize("NFKC");
  if (/거래\s*완료|비공개|삭제된 매물|종료된 매물|매물이 없습니다/.test(title + " " + heading))
    return null;
  const ads = $('script[type="application/ld+json"]')
    .toArray()
    .map((n) => JSON.parse($(n).text()) as unknown)
    .filter(
      (x) => x && typeof x === "object" && "@type" in x && x["@type"] === "RealEstateListing",
    );
  if (ads.length !== 1) throw new Error("missing listing metadata");
  const expected = offerUrl({ source: "wishes", id });
  const { offers, about, url, datePosted, dateModified, description } = adSchema.parse(ads[0]);
  if (expected !== url || offers.url !== expected) throw new Error("identity");
  if (offers.availability !== "https://schema.org/InStock") {
    if (
      /^https:\/\/schema\.org\/(?:SoldOut|OutOfStock|Discontinued|Reserved|PreOrder)$/.test(
        offers.availability,
      )
    )
      return null;
    throw new Error("listing availability");
  }
  const area = compact(about.address.streetAddress).match(
    /^경기(?:도)? 고양시 덕양구 (\S+동)(?: |$)/,
  )?.[1];
  const kind = residential(heading);
  if (
    !area ||
    !isBusArea(area) ||
    !heading.split(" ").includes(area) ||
    differentDistrict(heading, area) ||
    differentDistrict(about.address.streetAddress, area) ||
    heading.split(" ").some((token) => isBusArea(token) && token !== area) ||
    !kind ||
    !heading.includes("월세") ||
    /상가|사무실|매매|전세|단기|업무시설|근린생활/.test(heading)
  )
    return null;
  const posted = listingDate(datePosted, now);
  const updated = listingDate(dateModified, now);
  if (Date.parse(dateModified) < Date.parse(datePosted)) throw new Error("date order");
  if (!recentOffer({ updated }, now)) return null;
  const paths = trips(area, { lat: about.geo.latitude, lng: about.geo.longitude });
  if (!paths.length) return null;
  const rents = offers.priceSpecification.filter((p) => p.name === "월세");
  const bonds = offers.priceSpecification.filter((p) => p.name === "보증금");
  const monthly = rents[0],
    bond = bonds[0];
  if (
    rents.length !== 1 ||
    bonds.length !== 1 ||
    monthly.unitCode !== "MON" ||
    monthly.billingDuration !== 1 ||
    monthly.price !== offers.price ||
    [monthly, bond, offers].some((p) => p.priceCurrency !== "KRW")
  )
    throw new Error("missing monthly price");
  const price = heading.match(/월세\s+([\d,]+(?:\.\d+)?\s*\/\s*[\d,]+(?:\.\d+)?)\s*만원(?:\s|$)/);
  const pair = price && parsePricePair(price[1]);
  if (!pair || pair.depositKrw !== bond.price || pair.rentKrw !== monthly.price)
    throw new Error("conflicting prices");
  // JSON-LD often gives only the introductory month. Do not extrapolate it.
  if (!price || variableCharge(heading, price.index!, price.index! + price[0].length)) return null;
  for (const text of [title, description ?? ""]) {
    const other = text
      .normalize("NFKC")
      .match(/월\s*세\s*:?\s*([\d,]+(?:\.\d+)?\s*\/\s*[\d,]+(?:\.\d+)?)\s*만\s*원?/u);
    if (other) {
      const check = parsePricePair(other[1]);
      if (
        check?.depositKrw !== bond.price ||
        check.rentKrw !== monthly.price ||
        variableCharge(text.normalize("NFKC"), other.index!, other.index! + other[0].length)
      )
        return null;
    }
  }
  const rows = $("dt").filter((_, n) => compact($(n).text()) === "관리비");
  const value = rows.length === 1 ? compact(rows.next("dd").text()).normalize("NFKC") : "";
  const fee = value.match(/^(?:월\s*)?(?:평균\s*)?(\d{1,3}(?:\.\d{1,2})?)\s*만\s*원(?:\s*·|$)/);
  return routeOffer.parse({
    source: "wishes",
    id,
    area,
    posted,
    updated,
    kind,
    depositKrw: bond.price,
    rentKrw: monthly.price,
    feeKrw:
      fee && !variableCharge(value, 0, fee[0].length) ? Math.round(Number(fee[1]) * 10000) : null,
    trips: paths,
  });
}

export function zalbangIds(html: string) {
  const $ = load(html);
  $("script,style").remove();
  const count = compact($("body").text()).match(/경기\s*고양시\s*덕양구\s*방\s*([\d,]+)\s*개/);
  const links = $('a[href^="/rooms/"]')
    .toArray()
    .flatMap((n) => {
      const id = $(n)
        .attr("href")
        ?.match(/^\/rooms\/([1-9]\d{0,9})$/)?.[1];
      return id ? [id] : [];
    });
  const ids = [...new Set(links)];
  if (!count || Number(count[1].replaceAll(",", "")) !== ids.length)
    throw new Error("regional index");
  return ids;
}

// Named districts may follow a road address or appear inside parentheses.
function differentDistrict(value: string, area: BusArea) {
  const text = value.normalize("NFKC").replace(/[\u200b-\u200d\ufeff]/gu, "");
  for (const match of text.matchAll(/(?:^|[^가-힣])([가-힣]{1,10}\d{0,2}동)(?=$|[^가-힣])/gu)) {
    if (match[1] !== area) return true;
  }
  return false;
}

// A pointer only. No room text, price, photo, phone, address or source coordinates.
// Match the public facility directory by a unique name within the same district.
export function zalbangOffer(html: string, id: string, now: number): RouteOffer | null {
  const $ = load(html);
  $("script,style").remove();
  const area = compact(
    $('a[href^="' + neighborhood + '?dong=41281"]')
      .first()
      .text(),
  );
  const labels = $("span")
    .toArray()
    .map((n) => compact($(n).text()));
  const closed = /마감|모집\s*종료|비공개|(?:거래|계약|입실)\s*완료/;
  if (
    closed.test($("title,h1").text()) ||
    labels.some((s) => /^(?:마감|모집\s*(?:마감|종료)|비공개|(?:거래|계약|입실)\s*완료)$/.test(s))
  )
    return null;
  // A login page or new layout must not be mistaken for a vacancy that closed.
  if (!area || !labels.some((s) => /^모집\s*중$/.test(s))) throw new Error("lodging status");
  if (!isBusArea(area)) return null;
  const canonical = $('link[rel="canonical"]').attr("href");
  if (canonical && canonical !== offerUrl({ source: "zalbang", id })) throw new Error("identity");
  const dateFor = (label: string) => [
    ...new Set(
      $("time[datetime]")
        .toArray()
        .filter((n) => $(n).text().includes(label))
        .map((n) => listingDate($(n).attr("datetime"), now)),
    ),
  ];
  const created = dateFor("등록"),
    changed = dateFor("수정");
  if (created.length !== 1 || changed.length > 1) throw new Error("dates");
  const posted = created[0],
    updated = changed[0] ?? posted;
  if (!recentOffer({ updated }, now)) return null;
  const detail = (label: string) =>
    compact(
      $("dt")
        .filter((_, n) => compact($(n).text()) === label)
        .next("dd")
        .text(),
    );
  const kind = detail("유형");
  const address = detail("주소")
    .normalize("NFKC")
    .replace(/[\u200b-\u200d\ufeff]/gu, "");
  const name = compact($("h1").first().prev("p").text());
  if (!address || !name || !kind) throw new Error("lodging details");
  if (!/^경기(?:도)? 고양시 덕양구 /.test(address) || differentDistrict(address, area)) return null;
  const found = records.parcels.filter((p) => p.area === area && p.names.includes(name));
  if (found.length !== 1) return null;
  const local = address.slice(address.indexOf("덕양구 ") + "덕양구 ".length);
  if (!local.includes(area) && !/^[가-힣\d·.]+(?:로|길)\s*\d+/u.test(local)) return null;
  for (const m of local.matchAll(
    /(?:^|[^가-힣])([가-힣]{1,10}동)\s*(\d+(?:-\d+)?)(?=번지|[\s,.)]|$)/gu,
  )) {
    if (m[1] !== area || m[2].replace(/-0$/, "") !== found[0].lot) return null;
  }
  const paths = trips(area, found[0]);
  if (!paths.length) return null;
  return routeOffer.parse({ source: "zalbang", id, area, kind, posted, updated, trips: paths });
}

// Requests are serialized per host. Page numbers and IDs are the only values
// accepted from indexes, and all URLs are reconstructed under a fixed origin.
export async function discover(
  source: OfferSource,
  now: number,
  previous?: CrawlState,
  read = readPublic,
) {
  const origin = providerOrigin[source];
  const signal = AbortSignal.timeout(45_000);
  const get = await publicReader(origin, signal, read, read === readPublic ? 1200 : 0);
  let archiveStep = 0,
    archiveAnchor: number | undefined,
    lastPage: number | undefined,
    partial = false;
  const ids = new Set<string>();
  if (source === "wishes") {
    lastPage = latestPage(await get(wishes + "/sitemap-listings", undefined, 250_000));
    const continuous =
      previous &&
      now - Date.parse(previous.checkedAt) < 24 * 3600_000 &&
      (previous.lastPage ?? 0) <= lastPage;
    const priorPage = continuous ? previous.lastPage : undefined;
    const gap = priorPage !== undefined && lastPage - priorPage > 4;
    if (gap) partial = true;
    archiveStep = continuous && !gap ? previous.archiveStep : 0;
    archiveAnchor =
      continuous && archiveStep !== 0 && archiveStep !== 8
        ? Math.min(lastPage, previous.archiveAnchor ?? priorPage ?? lastPage)
        : lastPage;
    for (const page of listingPages(lastPage, archiveStep, priorPage, archiveAnchor)) {
      const html = await get(wishes + "/listings/p/" + page);
      wishesIds(html, page).forEach((id) => ids.add(id));
    }
    archiveStep = archiveStep === 39 ? 8 : archiveStep + 1;
    // Previously surfaced rooms may have dropped off the newest index page.
    // Check each unexpired candidate individually.
    if (continuous) previous.retryIds.forEach((id) => ids.add(id));
    previous?.items.forEach((o) => {
      if (o.source === source && recentOffer(o, now)) ids.add(o.id);
    });
  } else {
    // This is a regional list. Delisted links must not remain visible.
    zalbangIds(await get(origin + neighborhood)).forEach((id) => ids.add(id));
  }
  const cap = source === "wishes" ? 10 : 5;
  const candidates = [...ids];
  const pending = previous?.retryIds.find((id) => id !== candidates[0] && ids.has(id));
  // Reserve one place for the newest room and resume at the first deferred ID.
  // A bounded retry queue alone can starve candidates beyond its last slot.
  const cursor = pending ? candidates.indexOf(pending) : 1;
  const order =
    candidates.length > cap
      ? [candidates[0], ...candidates.slice(cursor), ...candidates.slice(1, cursor)]
      : candidates;
  const retryIds = order.slice(cap, cap + 16);
  const items: RouteOffer[] = [];
  const checkedAt = new Date(now).toISOString();
  const inspected: { id: string; at: string }[] = [];
  const parse = source === "wishes" ? wishesOffer : zalbangOffer;
  for (const id of order.slice(0, cap)) {
    let html: string;
    try {
      html = await get(offerUrl({ source, id }));
    } catch (error) {
      if (error instanceof PublicResponseError && [404, 410].includes(error.status)) {
        inspected.push({ id, at: checkedAt });
        continue;
      }
      // A disallow, rate limit, network or access error stops this host immediately.
      throw error;
    }
    try {
      const item = parse(html, id, now);
      inspected.push({ id, at: checkedAt });
      if (item) items.push({ ...item, verifiedAt: checkedAt });
    } catch {
      if (retryIds.length < 16) retryIds.push(id);
      partial = true;
    }
  }
  // Carry over only pages deliberately deferred by the cap. A failed parse,
  // a closed room and a delisted link must never resurrect an earlier price.
  const deferred = new Set(order.slice(cap));
  for (const entry of previous?.inspected ?? []) {
    if (inspected.length >= 3 * cap) break;
    if (!deferred.delete(entry.id) || !verifiedRecently(entry.at, now)) continue;
    inspected.push(entry);
    const prior = previous?.items.find((o) => o.id === entry.id);
    if (prior && prior.verifiedAt === entry.at && recentOffer(prior, now)) items.push(prior);
  }
  return crawlState.parse({
    checkedAt,
    partial: partial || inspected.length < candidates.length,
    ...(!partial && candidates.length > cap ? { rotating: true } : {}),
    inspected,
    items,
    archiveStep,
    archiveAnchor,
    lastPage,
    retryIds,
  });
}
