import { parse } from "csv-parse/sync";
import { z } from "zod";
import {
  contract,
  district,
  districtSlug,
  marketPeriod,
  marketSnapshot,
  molitPage,
  type Contract,
} from "@/lib/housing-market";
import { publicReader, readPublic } from "./public-source";

const homes = { C: "단독다가구", B: "연립다세대", D: "오피스텔" } as const;
const counties = { 41281: "고양시 덕양구", 41285: "고양시 일산동구", 41630: "양주시" } as const;
type Category = keyof typeof homes;
type County = keyof typeof counties;
type Period = ReturnType<typeof marketPeriod>;

function months(span: string) {
  const m = span.match(/^(\d{4})(0[1-9]|1[0-2])~(\d{4})(0[1-9]|1[0-2])$/);
  if (!m) return null;
  const duration = (Number(m[3]) - Number(m[1])) * 12 + Number(m[4]) - Number(m[2]);
  return duration > 0 && duration <= 600 ? duration : null;
}
function money(value: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) throw new Error("MOLIT amount");
  return Number(value.replaceAll(",", "")) * 10000;
}

export function parseContracts(
  raw: string,
  kind: Category,
  county: County,
  period: Period,
  count: number,
) {
  const rows: string[][] = parse(raw, {
    bom: true,
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
    max_record_size: 20000,
  });
  const header = rows.findIndex((r) => r[0] === "NO" && r[1] === "시군구");
  if (header < 0 || header > 50 || rows.length - header - 1 !== count)
    throw new Error("MOLIT incomplete");
  const names = rows[header];
  const area = kind === "C" ? "계약면적(㎡)" : "전용면적(㎡)";
  const keys = [
    "시군구",
    "전월세구분",
    area,
    "계약년월",
    "계약일",
    "보증금(만원)",
    "월세금(만원)",
    "계약기간",
    "계약구분",
  ];
  if (!keys.every((k) => names.includes(k))) throw new Error("MOLIT columns");
  const result: Contract[] = [];
  const prefix = "경기도 " + counties[county] + " ";
  for (const values of rows.slice(header + 1)) {
    if (values.length !== names.length) throw new Error("MOLIT row");
    const get = (key: string) => values[names.indexOf(key)].trim();
    const address = get("시군구");
    if (!address.startsWith(prefix)) throw new Error("MOLIT county");
    const location = district.safeParse(address.slice(prefix.length).split(" ")[0]);
    if (!location.success || districtSlug(location.data) !== counties[county]) continue;
    if (get("계약구분") !== "신규" || get("전월세구분") !== "월세") continue;
    const sqm = Number(get(area));
    if (!Number.isFinite(sqm)) throw new Error("MOLIT sqm");
    if (sqm < 10 || sqm > 33) continue;
    const ym = get("계약년월");
    const signedOn = z.iso
      .date()
      .parse(ym.slice(0, 4) + "-" + ym.slice(4) + "-" + get("계약일").padStart(2, "0"));
    if (signedOn < period.from || signedOn > period.to) throw new Error("MOLIT period");
    const rentKrw = money(get("월세금(만원)"));
    if (!rentKrw) continue;
    result.push(
      contract.parse({
        area: location.data,
        house: homes[kind],
        signedOn,
        sqm,
        depositKrw: money(get("보증금(만원)")),
        rentKrw,
        months: months(get("계약기간")),
      }),
    );
  }
  return result;
}

// Reproduce the Ministry's public CSV form, including its count check. One bounded
// snapshot replaces the entire window so corrections and withdrawals are reflected.
export async function collectMarket(now: number, read = readPublic) {
  const source = new URL(molitPage);
  const get = await publicReader(source.origin, AbortSignal.timeout(55000), read);
  const form = await get(molitPage);
  if (!["ptXlsDownDataCheck.do", "ptXlsCSVDown.do", "srhDelngSecd"].every((s) => form.includes(s)))
    throw new Error("MOLIT form changed");
  const period = marketPeriod(now);
  const deals: Contract[] = [];
  for (const county of [41281, 41285, 41630] as const) {
    for (const kind of ["C", "B", "D"] as const) {
      const params = new URLSearchParams({
        srhThingNo: kind,
        srhDelngSecd: "2",
        srhAddrGbn: "1",
        srhLfstsSecd: "1",
        sidoNm: "경기도",
        sggNm: counties[county],
        emdNm: "전체",
        loadNm: "전체",
        areaNm: "전체",
        hsmpNm: "전체",
        srhFromDt: period.from,
        srhToDt: period.to,
        srhSidoCd: "41000",
        srhSggCd: String(county),
        srhNewRonSecd: "",
        srhEmdCd: "",
        srhRoadNm: "",
        srhLoadCd: "",
        srhHsmpCd: "",
        srhArea: "",
        srhFromAmount: "",
        srhToAmount: "",
        srhLrArea: "",
        mobileAt: "",
      });
      const check = await get(new URL("ptXlsDownDataCheck.do", source).href, params, 10000);
      const { cnt } = z
        .object({ cnt: z.int().min(0).max(20000), error: z.never().optional() })
        .parse(JSON.parse(check));
      if (!cnt) continue;
      const raw = await get(new URL("ptXlsCSVDown.do", source).href, params, 6_000_000, "euc-kr");
      deals.push(...parseContracts(raw, kind, county, period, cnt));
    }
  }
  deals.sort((a, b) => b.signedOn.localeCompare(a.signedOn));
  return marketSnapshot.parse({ checkedAt: new Date(now).toISOString(), ...period, deals });
}
