import { z } from "zod";
import type { BusPick } from "./campus-buses";
import {
  listingLink,
  privateListing,
  type ListingFields,
  type PrivateListing,
} from "./listing-import";

import { listingsKey } from "./device-data";
export { listingsKey };
const collection = privateListing
  .array()
  .max(30)
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length);

// Older records can have map centres and tracking parameters. Never expose them
// through the source link. A corrupt collection must not be overwritten as [].
export function decodeListings(raw: string | null) {
  if (raw === null) return [];
  const stored = z
    .array(z.looseObject({ url: z.string().nullable() }))
    .max(30)
    .parse(JSON.parse(raw));
  return collection.parse(
    stored.map((row) => ({
      ...row,
      url: row.url ? (listingLink(row.url)?.url ?? null) : null,
    })),
  );
}

export function findListing(rows: PrivateListing[], fields: ListingFields, id?: string) {
  if (id) return rows.find((row) => row.id === id);
  const identity = fields.url && listingLink(fields.url)?.identity;
  return identity
    ? rows.find((row) => row.url && listingLink(row.url)?.identity === identity)
    : undefined;
}

type Conditions = ListingFields & { bus?: BusPick };
// A stop only makes sense in its own area. Keep related fields together.
const groups: (keyof Conditions)[][] = [
  ["area", "areaNeedsReview", "bus"],
  ["minimumMonths", "months"],
  ["url"],
  ["type"],
  ["depositKrw"],
  ["rentKrw"],
  ["feeKrw"],
  ["sqm"],
  ["listedUse", "registrationWarning"],
];

export function combineEdits(
  base: PrivateListing | undefined,
  mine: Conditions,
  current: PrivateListing | undefined,
): { fields: Conditions; updated: boolean; conflict?: string } {
  const unchanged = { fields: mine, updated: false };
  if (!base && !current) return unchanged;
  if (!current)
    return { ...unchanged, conflict: "다른 탭에서 이 방을 삭제했어요. 목록으로 돌아가 주세요." };
  if (!base || current.id !== base.id)
    return {
      ...unchanged,
      conflict: "다른 탭에서 이 링크를 이미 보관했어요. 최신 조건을 열어 확인하세요.",
    };
  const fields = { ...mine };
  let updated = false;
  for (const group of groups) {
    const same = (a: Conditions, b: Conditions) =>
      group.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
    if (same(base, current) || same(mine, current)) continue;
    if (!same(base, mine)) {
      return {
        ...unchanged,
        conflict: "다른 탭에서 같은 항목을 변경했어요. 최신 조건을 열어 확인한 뒤 다시 수정하세요.",
      };
    }
    updated = true;
    for (const key of group) Object.assign(fields, { [key]: current[key] });
  }
  return { fields, updated };
}

export function resolveListing(
  rows: PrivateListing[],
  base: PrivateListing | undefined,
  mine: Conditions,
) {
  const current = findListing(rows, mine, base?.id);
  const { fields, ...state } = combineEdits(base, mine, current);
  const { bus, ...draft } = fields;
  return { ...state, draft, bus, current };
}

// Serialize read/merge/write across same-origin tabs. All mutations re-read the
// current collection in the critical section, including delete and migration.
export async function changeListings(
  update: (rows: PrivateListing[]) => PrivateListing[] | string,
) {
  function transaction() {
    const raw = localStorage.getItem(listingsKey);
    const current = decodeListings(raw);
    const result = update(current);
    if (typeof result === "string") return { rows: current, error: result };
    const rows = collection.parse(result);
    const json = JSON.stringify(rows);
    if (rows.length === 0) {
      if (raw !== null) localStorage.removeItem(listingsKey);
    } else if (raw !== json) localStorage.setItem(listingsKey, json);
    return { rows, error: undefined };
  }
  if (navigator.locks?.request) return navigator.locks.request(listingsKey, transaction);
  return transaction();
}
