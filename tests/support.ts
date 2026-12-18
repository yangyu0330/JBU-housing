import { demoInput, rules, snapshotId } from "@/config";
import { compare } from "@/domain/compare";
import { filterDeals } from "@/domain/deals";
import type { ComparisonInput } from "@/domain/types";
import { parseRentalData } from "@/lib/rental-data";
import fixtures from "./fixtures";
import { readFileSync } from "node:fs";
const file = JSON.parse(readFileSync("public/data/rent-20261219-v1.json", "utf8"));

export const data = parseRentalData(file);
export const filtered = { snapshotId, deals: filterDeals(data.deals, demoInput().filter) };
export const run = (input: ComparisonInput) => compare(input, rules, filtered);
export const split = () => structuredClone(fixtures.split);
export const pending = () => structuredClone(fixtures.pending);
export const front = "rent/campus_front",
  gy = "rent/goyang";
export const row = (input: ComparisonInput, id: string) =>
  run(input).base.rows.find((r) => r.id === id)!;
