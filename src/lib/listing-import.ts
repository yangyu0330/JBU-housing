import { z } from "zod";
import { advertisedPrice, buildingTypes, locations, parsePricePair } from "./room-posts";
import { district, districtFor } from "./housing-market";
import { savedBus } from "./campus-buses";

const providers = {
  "land.naver.com": "네이버 부동산",
  "new.land.naver.com": "네이버 부동산",
  "m.land.naver.com": "네이버 부동산",
  "fin.land.naver.com": "네이버 부동산",
  "naver.me": "네이버 공유 링크",
  "realty.daangn.com": "당근부동산",
  "www.daangn.com": "당근",
  "vacancy.zaritalk.com": "자리톡",
  "jeonse.lh.or.kr": "LH 전세임대포털",
  "www.peterpanz.com": "피터팬",
  "www.zigbang.com": "직방",
  "zigbang.com": "직방",
  "www.dabangapp.com": "다방",
  "dabangapp.com": "다방",
  "gobang.kr": "고방",
  "zalbang.com": "잘방",
  "wishes.co.kr": "위시스",
  "zippoom.com": "집품",
  "www.joongbu.ac.kr": "중부대학교",
} as const;

// Keep a return link, never a fetch target. Drop tokens, marketing parameters
// and fragment data. Do not retain map centres, coordinates or search filters.
export function listingLink(raw: string) {
  if (!raw || raw.length > 1500 || /[\s\\\u0000-\u001f]/.test(raw) || !raw.startsWith("https://"))
    return null;
  try {
    const u = new URL(raw);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      !Object.hasOwn(providers, u.hostname)
    )
      return null;
    const host = u.hostname as keyof typeof providers;
    if (host === "wishes.co.kr" && !/^\/map\/[1-9]\d{0,9}$/.test(u.pathname)) return null;
    if (host === "naver.me" && !/^\/[a-zA-Z0-9_-]{4,40}\/?$/.test(u.pathname)) return null;
    if (
      /(?:^|\/)(?:login|auth|oauth|redirect|logout|register|callback|account)(?:\/|$)/i.test(
        decodeURIComponent(u.pathname),
      )
    )
      return null;
    if (/\d{1,3}\.\d{3,}\s*[,;:/@]\s*\d{1,3}\.\d{3,}/.test(decodeURIComponent(u.pathname)))
      return null;
    u.hash = "";
    for (const name of [...u.searchParams.keys()]) {
      const value = u.searchParams.get(name) ?? "";
      if (
        !/^(?:articleNo|articleId|atclNo|listingId|roomId|id|complexNo|mid|bid|act|list_no)$/.test(
          name,
        ) ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(value) ||
        u.searchParams.getAll(name).length !== 1
      )
        u.searchParams.delete(name);
    }
    u.searchParams.sort();
    const article =
      u.searchParams.get("articleNo") ??
      u.searchParams.get("articleId") ??
      u.searchParams.get("atclNo") ??
      u.pathname.match(/\/(?:articles?|articleInfo)\/(\d+)/i)?.[1];
    return {
      url: u.href,
      provider: providers[host],
      identity:
        host.endsWith("land.naver.com") && article && /^\d{6,15}$/.test(article)
          ? "naver-" + article
          : host.endsWith("land.naver.com") && !article
            ? null
            : u.href,
    };
  } catch {
    return null;
  }
}
export const listingUrl = z.string().refine((s) => listingLink(s)?.url === s);
export const listingFields = z.strictObject({
  url: listingUrl.nullable(),
  area: district.nullable(),
  type: z.enum(buildingTypes),
  depositKrw: advertisedPrice.shape.depositKrw.nullable(),
  rentKrw: advertisedPrice.shape.rentKrw.nullable(),
  feeKrw: z.int().min(0).max(10000000).nullable(),
  sqm: z.number().positive().max(999).nullable(),
  months: z.int().positive().max(120).nullable(),
  minimumMonths: z.int().positive().max(120).optional(),
  areaNeedsReview: z.literal(true).optional(),
  registrationWarning: z.literal(true).optional(),
  listedUse: z.enum(["업무시설", "근린생활시설"]).optional(),
});
export type ListingFields = z.infer<typeof listingFields>;
export const privateListing = listingFields.extend({
  bus: savedBus.optional(),
  id: z.string().regex(/^[A-Za-z0-9_-]{1,96}$/),
  savedAt: z.iso.datetime(),
});
export type PrivateListing = z.infer<typeof privateListing>;
const savedConditions = z.object(listingFields.shape);
export function savedFields(item: PrivateListing): ListingFields {
  return savedConditions.parse(item);
}
export const importInput = z
  .strictObject({ text: z.string().max(12000).default(""), url: z.string().max(1500).default("") })
  .refine(({ text, url }) => !!(text.trim() || url.trim()));
const amount = String.raw`(\d{1,3}(?:,\d{3})+|\d{1,10}(?:\.\d{1,4})?)\s*(만원|만\s*원?|원)?`;
const end = String.raw`(?![\d만억천원]|[,.]\d|\s*(?:[~∼～–—/%\-]|\+(?!\s*관리비)|에서\s*\d|층|평|m2|개월|년|만원?|억|천|원|부터|이상|이하|대(?:\s|$)|또는|\d+\s*천))`;
const safeSingle = (values: (number | null)[]) =>
  values.length && values.every((x) => x === values[0]) ? values[0] : null;
function krw(raw: string, unit: string | undefined, unlabelled = false) {
  const n = Number(raw.replaceAll(",", ""));
  if (!unit && n !== 0 && !unlabelled) return null;
  const value = Math.round(n * (unit === "원" ? 1 : 10000));
  return Number.isSafeInteger(value) ? value : null;
}

// e.g. 공급/전용면적 31㎡/20㎡. Consume the whole label even when the
// second number is missing, so supply area can't become usable area.
function exclusiveArea(text: string) {
  const usable: (number | null)[] = [];
  const unit = "(?:m2|제곱미터)";
  const value = "(\\d{1,3}(?:\\.\\d{1,6})?)";
  const suffix = "(?!\\s*(?:[~∼～+–—-]|이상|이하|부터))";
  const combined = new RegExp(
    "(공급|계약|전용)\\s*(?:면적)?\\s*/\\s*(공급|계약|전용)\\s*(?:면적)?\\s*:?\\s*" +
      "(?:" +
      value +
      "\\s*" +
      unit +
      "?\\s*/\\s*" +
      value +
      "\\s*" +
      unit +
      suffix +
      ")?",
    "giu",
  );
  const rest = text.replace(combined, (_all, left, right, first, second) => {
    if ((left === "전용") !== (right === "전용") && first && second) {
      const [net, gross] = left === "전용" ? [+first, +second] : [+second, +first];
      usable.push(net <= gross ? net : null);
    }
    return " ";
  });
  // Some cards show the rounded 평 count first, with the actual m² in parentheses.
  const pyeong = "(?:\\d{1,3}(?:\\.\\d{1,3})?\\s*평\\s*\\(\\s*)?";
  for (const m of rest.matchAll(
    new RegExp("전용\\s*(?:면적)?\\s*:?\\s*" + pyeong + value + "\\s*" + unit + suffix, "giu"),
  ))
    usable.push(Number(m[1]));
  return listingFields.shape.sqm.safeParse(safeSingle(usable)).data ?? null;
}

// A flat monthly field cannot describe a promotion or seasonal price. Check the
// rest of this price clause up to the next explicitly labelled charge.
function variablePrice(text: string, start: number) {
  const after = text
    .slice(start, start + 160)
    .split(
      /보\s*증\s*금|월\s*세|관\s*리\s*비|전기료?|전기세|가스비|난방비|수도세|주차비|청소비|중개수수료|인터넷/u,
      1,
    )[0];
  return /(?:→|->|⇒|변경|조정|이후|부터)\s*[:：]?\s*\d|(?:첫\s*달|첫\s*개월|처음\s*\d+\s*개월|\d+\s*개월)\s*(?:만|한정)|\d\s*(?:천\s*만|만|천)?\s*원|\d\s*만(?=$|[\s.,)])/u.test(
    after,
  );
}
function leaseDuration(text: string) {
  const exact: number[] = [],
    minima: number[] = [];
  for (const m of text.matchAll(
    /(최소\s*(?:계약|거주|입주|임대)?\s*(?:기간)?|(?:계약|임대)\s*기간)\s*:?\s*(최소\s*)?(\d{1,3})\s*(개월|년)(?:\s*(\d{1,2})\s*개월)?\s*(이상|부터|\+|이하|이내|미만|초과|까지|또는|혹은|이나|이거나|내지|중\s*선택|[,·、]?\s*\d{1,3}\s*(?:개월|년)|[~∼～–—/-])?/gu,
  )) {
    if (/(?:최대|최장)\s*$/.test(text.slice(Math.max(0, m.index - 10), m.index))) continue;
    if (m[6] && !["이상", "부터", "+"].includes(m[6])) continue;
    if (m[5] && (m[4] !== "년" || Number(m[5]) >= 12)) continue;
    const months = Number(m[3]) * (m[4] === "년" ? 12 : 1) + Number(m[5] ?? 0);
    const min = m[1].startsWith("최소") || m[2] || m[6];
    (min ? minima : exact).push(months);
  }
  const minimum = listingFields.shape.minimumMonths.safeParse(safeSingle(minima)).data;
  return {
    months: listingFields.shape.months.safeParse(safeSingle(exact)).data ?? null,
    ...(minimum ? { minimumMonths: minimum } : {}),
  };
}

export function readListing(input: { text: string; url?: string }) {
  const normalized = input.text
    .slice(0, 12000)
    .normalize("NFKC")
    .replace(/\u200b/g, "");
  const links =
    normalized.match(/https?:\/\/[^\s<>"']+/gi)?.map((s) => s.replace(/[.)\]>,]+$/, "")) ?? [];
  const candidate = input.url?.trim() || links[0];
  const link = candidate ? listingLink(candidate) : null;
  const invalidLink = !!candidate && !link;
  const text = normalized
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[^\S\n]+/g, " ")
    .replace(
      /(보\s*증\s*금\s*:?\s*)([1-9])\s*천\s*만\s*원?/gu,
      (_all, label, n) => label + n + "000만원",
    )
    .replace(/[ ]*\n(?:[ ]*\n)*[ ]*/g, "\n")
    .replace(
      /(\d{1,3}(?:,\d{3})+|\d{1,6}) *만 *(?:(\d) *천|(\d,\d{3}|\d{1,4})) *원/gu,
      (_all, man, thousand, won) =>
        String(
          Number(man.replaceAll(",", "")) * 10000 +
            (thousand ? Number(thousand) * 1000 : Number(won.replace(",", ""))),
        ) + "원",
    )
    .trim();
  const deposit: (number | null)[] = [],
    rent: (number | null)[] = [],
    fees: (number | null)[] = [];
  const pair = new RegExp(
    "(?:^|\\n|월\\s*세\\s*[:]?|보증금\\s*[:]?|(?:원룸텔?|투룸|오피스텔|고시텔|고시원|하숙|[가-힣]{2,6}(?:동|역)) +)\\s*(?:(\\d{1,2})\\s*억\\s*)?" +
      amount +
      "\\s*[/／]\\s*(?:월세\\s*[:]?\\s*)?" +
      amount +
      end,
    "gu",
  );
  const remaining = text.replace(pair, (_all, uk, d, du, r, ru, offset) => {
    if (
      !uk &&
      !du &&
      !ru &&
      !/월\s*세|보증금/.test(_all) &&
      Number(d) > 0 &&
      ((Number(d) <= 12 && Number(r) <= 31) ||
        (Number(d) >= 1900 && Number(d) <= 2099 && Number(r) <= 12))
    )
      return _all;
    const dep = krw(d, du, true),
      monthly = krw(r, ru, true);
    deposit.push(dep === null ? null : Number(uk ?? 0) * 100000000 + dep);
    rent.push(variablePrice(text, offset + _all.length) ? null : monthly);
    return " ";
  });
  // Korean property pages also show "1억/50", without a remainder.
  const labelled = remaining.replace(
    /(?:^|\n|월\s*세\s*[:]?|보증금\s*[:]?)\s*(\d{1,2})\s*억\s*\/\s*(\d{1,3})\s*(?:만\s*원?)?(?![\d만천원]|[,.]\d|\s*[~∼～+–—/\-]|부터|이상|이하)/gu,
    (_all, d, r, offset) => {
      deposit.push(Number(d) * 100000000);
      rent.push(variablePrice(remaining, offset + _all.length) ? null : Number(r) * 10000);
      return " ";
    },
  );
  // Only combine large units when directly attached to an explicit deposit.
  const rest = labelled.replace(
    /보\s*증\s*금\s*:?\s*(\d{1,2})\s*억(?:\s*(\d{1,3}(?:,\d{3})|\d{1,4})\s*(천)?\s*만?)?\s*원?(?![\d천억만원]|[,.]\d|\s*(?:[~∼～+–—/\-]|부터|이상|이하|\d))/gu,
    (_all, uk, extra, thousand) => {
      const part = Number((extra ?? "0").replaceAll(",", "")) * (thousand ? 1000 : 1);
      deposit.push(part < 10000 ? Number(uk) * 100000000 + part * 10000 : null);
      return " ";
    },
  );
  const both = /보\s*증\s*금\s*:?\s*\d/.test(labelled) && /월\s*세\s*:?\s*\d/.test(labelled);
  for (const m of rest.matchAll(
    new RegExp(
      "(보\\s*증\\s*금|월\\s*세|관\\s*리\\s*비)\\s*[:]?\\s*(?:월\\s*)?" + amount + end,
      "gu",
    ),
  )) {
    const label = m[1].replace(/\s/g, ""),
      n = krw(
        m[2],
        m[3],
        (both || (label === "관리비" && rent.length > 0)) &&
          Number(m[2].replaceAll(",", "")) <= (label === "보증금" ? 99999 : 999),
      );
    if (n === null) continue;
    const fixed = variablePrice(rest, m.index + m[0].length) ? null : n;
    if (label === "보증금") deposit.push(fixed);
    if (label === "월세") rent.push(fixed);
    if (label === "관리비") fees.push(fixed);
  }
  if (/보증금\s*[:]? *(?:없음|없어요|무보증)|(?:^|\s)무보증(?:금)?(?:\s|$)/.test(rest))
    deposit.push(0);
  if (/관리비\s*[:]? *(?:없음|없어요|무료)/.test(rest)) fees.push(0);
  const simple = parsePricePair(text.trim());
  if (simple && !deposit.length && !rent.length && /월세|만/.test(text)) {
    deposit.push(simple.depositKrw);
    rent.push(simple.rentKrw);
  }
  const places = [
    ...new Set(
      locations
        .filter((label) => text.includes(label))
        .map(districtFor)
        .filter((x) => x !== undefined),
    ),
  ];
  // 화정동, 신원동 and 백석동 exist in other cities. Never inherit the search
  // station when the pasted address points elsewhere or names several districts.
  const areaNeedsReview =
    places.length > 1 ||
    /(?:^|[^가-힣])(?!(?:고양시|양주시)\s)(?:[가-힣]{2,10}(?:시|군)|서울|광주|부산|인천|대전|대구|울산)\s+[가-힣0-9·]{1,15}(?:구|읍|면|동|로|길)(?=$|[^가-힣])/u.test(
      text,
    ) ||
    (/양주시\s/u.test(text) && places[0] !== "장흥면");
  const registrationWarning =
    /전입\s*(?:신고)?\s*:?\s*(?:불가|불가능|안\s*됨|안\s*돼|안\s*되|금지)/u.test(text);
  const use = text.match(
    /건축물\s*(?:주\s*)?용도\s*:?\s*(?:제\s*[12]\s*종\s*)?(업무시설|근린생활시설)/u,
  )?.[1];
  const listedUse = listingFields.shape.listedUse.safeParse(use).data;
  // Keep a deposit in one district from being paired with a different room's rent.
  const pricedLocations = new Set(
    text
      .split("\n")
      .filter((row) => /보\s*증\s*금|월\s*세|\d+\s*\/\s*\d+/.test(row))
      .map((row) => locations.find((p) => row.trimStart().startsWith(p)))
      .map((p) => (p ? districtFor(p) : undefined))
      .filter((x) => x !== undefined),
  );
  const ambiguous = !!(
    pricedLocations.size > 1 ||
    new Set(
      [...(input.url?.trim() ? [input.url.trim()] : []), ...links].map(
        (s) => listingLink(s)?.identity ?? s,
      ),
    ).size > 1 ||
    (deposit.length > 1 && safeSingle(deposit) === null) ||
    (rent.length > 1 && safeSingle(rent) === null)
  );
  const values: ListingFields = {
    url: link?.url ?? null,
    area: !areaNeedsReview && places.length === 1 ? places[0] : null,
    ...(areaNeedsReview ? { areaNeedsReview: true } : {}),
    ...(registrationWarning ? { registrationWarning: true } : {}),
    ...(listedUse ? { listedUse } : {}),
    type: buildingTypes.find((type) => text.includes(type)) ?? "자취방",
    depositKrw: ambiguous
      ? null
      : (listingFields.shape.depositKrw.safeParse(safeSingle(deposit)).data ?? null),
    rentKrw: ambiguous
      ? null
      : (listingFields.shape.rentKrw.safeParse(safeSingle(rent)).data ?? null),
    feeKrw: listingFields.shape.feeKrw.safeParse(safeSingle(fees)).data ?? null,
    sqm: exclusiveArea(text),
    ...leaseDuration(text),
  };
  return { values, invalidLink, ambiguous };
}

// Require an explicit divider to avoid accidentally joining one room's deposit
// with another room's monthly fee in a multi-card selection.
export function splitListings(text: string) {
  return text
    .split(/^[ \t]*-{3,}[ \t]*\r?$/m)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function listingBlocks(input: { text: string; url?: string }) {
  const blocks = splitListings(input.text);
  if (blocks.length > 10) return { error: "TOO_MANY" } as const;
  if (blocks.length > 1 && input.url?.trim()) return { error: "SHARED_URL" } as const;
  if (!blocks.length && !input.url?.trim()) return { error: "EMPTY" } as const;
  const results =
    blocks.length > 1 ? blocks.map((text) => readListing({ text })) : [readListing(input)];
  return { results } as const;
}
