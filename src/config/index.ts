import { z } from "zod";
import type { ComparisonInput, Rules } from "@/domain/types";
import academic from "./academic-2027.json";
import demo from "./demo.json";
import { notices } from "./shuttles";

const amount = z.number().int().nonnegative();
const term = z
  .strictObject({
    start: z.iso.date(),
    end: z.iso.date(),
    closed: z.array(z.iso.date()),
    feeKrw: amount,
    scholarshipKrw: amount,
    feeBasis: z.enum(["notice", "assumed"]),
  })
  .refine((t) => t.start <= t.end && t.closed.every((d) => t.start <= d && d <= t.end));
const ruleSchema = z.strictObject({ year: amount, terms: z.tuple([term, term]) });
const academicRules = ruleSchema.parse(academic.rules);
export const rules: Rules = {
  ...academicRules,
  shuttles: notices.filter((t) => t.year === academicRules.year),
};
export const sources = academic.sources;
export const snapshotId = "rent-20261219-v1";
export const asOf = "2026-12-19";
export const firstYm = rules.year + "-03";
export const snapshotPath = "/data/" + snapshotId + ".json";

const leg = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("home") }),
  z.strictObject({ kind: z.literal("dorm") }),
  z.strictObject({ kind: z.literal("rent"), roomId: z.string() }),
]);
const trip = { dailyMin: amount.max(1440).nullable(), dailyKrw: amount.nullable() };
const dormTerm = z.strictObject({ status: z.literal("selected"), scholarship: z.boolean() });
const example = z.strictObject({
  asOf: z.literal(asOf),
  input: z.strictObject({
    schedule: z.strictObject({
      weekdays: z.array(amount.min(1).max(5)),
      add: z.array(z.iso.date()),
      remove: z.array(z.iso.date()),
    }),
    plans: z.array(z.strictObject({ id: z.string(), terms: z.tuple([leg, leg]) })),
    home: z.strictObject({ ...trip, fixedKrw: amount }),
    dorm: z.strictObject({
      terms: z.tuple([dormTerm, dormTerm]),
      visitsKrw: amount,
      dailyMin: trip.dailyMin,
    }),
    filter: z.strictObject({
      maxDepositKrw: amount,
      maxRentKrw: amount,
      term: amount,
      house: z.null(),
      minSqm: amount,
      maxSqm: amount,
    }),
    rent: z.strictObject({
      monthlyBillsKrw: amount,
      movingKrw: amount,
      visitsKrw: amount,
      choices: z.array(
        z.strictObject({
          ...trip,
          id: z.string(),
          areaCode: z.string(),
          entry: z.literal("new"),
          preWindowKrw: amount,
          depositKrw: amount,
          rentKrw: amount,
          source: z.strictObject({
            kind: z.literal("mode"),
            snapshotId: z.literal(snapshotId),
            months: amount,
          }),
          spans: z.array(
            z.strictObject({
              start: z.iso.date(),
              end: z.iso.date(),
              cycle: z.literal("calendar"),
            }),
          ),
        }),
      ),
    }),
  }),
});
export function demoInput(): ComparisonInput {
  return example.parse(demo).input;
}
