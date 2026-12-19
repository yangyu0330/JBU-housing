import { z } from "zod";
import { asOf, snapshotId } from "@/config";
import type { RentalData } from "@/domain/types";

const ym = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .nullable();
const area = z.strictObject({
  areaCode: z.string().min(1),
  name: z.string().min(1),
  anchor: z
    .strictObject({
      label: z.string().min(1),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      sourceUrl: z.url({ protocol: /^https$/ }),
    })
    .nullable(),
});
const deal = z.strictObject({
  id: z.string().min(1),
  areaCode: z.string(),
  contract: z.enum(["신규", "갱신", "미상"]),
  signedOn: z.iso.date(),
  house: z.enum(["단독다가구", "연립다세대", "오피스텔"]),
  sqm: z.number().min(10).max(33),
  basis: z.enum(["계약면적", "전용면적"]),
  months: z.number().int().positive().nullable(),
  leaseStartYm: ym,
  leaseEndYm: ym,
  depositKrw: z.number().int().nonnegative(),
  rentKrw: z.number().int().positive(),
});
const data = z.strictObject({
  version: z.literal(1),
  snapshotId: z.literal(snapshotId),
  asOf: z.literal(asOf),
  from: z.literal("2025-12-19"),
  to: z.literal("2026-12-18"),
  areas: z.array(area).length(15),
  deals: z.array(deal).length(1721),
});
export class DataVersionError extends Error {}
export function parseRentalData(payload: unknown): RentalData {
  if (
    payload &&
    typeof payload === "object" &&
    (("version" in payload && payload.version !== 1) ||
      ("snapshotId" in payload && payload.snapshotId !== snapshotId))
  )
    throw new DataVersionError("서로 다른 버전의 월세 자료예요.");
  const checked = data.parse(payload);
  const areas = new Set(checked.areas.map((a) => a.areaCode));
  const ids = new Set<string>();
  if (areas.size !== checked.areas.length) throw new Error("권역 중복");
  for (const d of checked.deals) {
    const index = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5));
    if (
      ids.has(d.id) ||
      !areas.has(d.areaCode) ||
      d.signedOn < checked.from ||
      d.signedOn > checked.to ||
      (d.house === "단독다가구") !== (d.basis === "계약면적") ||
      (d.months === null
        ? d.leaseStartYm !== null || d.leaseEndYm !== null
        : !d.leaseStartYm ||
          !d.leaseEndYm ||
          index(d.leaseEndYm) - index(d.leaseStartYm) !== d.months)
    )
      throw new Error("거래 자료 오류");
    ids.add(d.id);
  }
  return checked;
}
