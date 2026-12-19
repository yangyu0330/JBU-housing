import { z } from "zod";
import { type ErrorCode, type RouteOption, routeOption, transitRequest } from "@/lib/route-api";

const error = z.object({
  error: z.array(z.object({ code: z.union([z.number(), z.string()]) })).min(1),
});
const result = z.object({
  result: z.object({ searchType: z.int().nonnegative(), path: z.unknown().optional() }),
});
const paths = z.array(
  z.object({
    info: z.object({ payment: z.int().nonnegative(), totalTime: z.int().nonnegative() }),
    subPath: z.unknown().optional(),
  }),
);
const legs = z
  .array(
    z.object({
      trafficType: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      sectionTime: z.int().nonnegative(),
    }),
  )
  .min(1);

function read(raw: unknown): RouteOption[] | ErrorCode {
  const problem = error.safeParse(raw);
  if (problem.success) {
    const code = String(problem.data.error[0].code);
    if (["3", "4", "5", "-99"].includes(code)) return [];
    if (["6", "-98"].includes(code)) return "UNSUPPORTED_ROUTE";
    if (code === "429") return "RATE_LIMITED";
    return "UPSTREAM_INVALID";
  }
  const data = result.parse(raw).result;
  if (data.searchType !== 0) return "UNSUPPORTED_ROUTE";
  return paths.parse(data.path).map(({ info, subPath }) => {
    const item = routeOption.parse({
      fareKrw: info.payment,
      durationMin: info.totalTime,
      source: "odsay",
    });
    const detail = legs.safeParse(subPath);
    if (detail.success) {
      const walk = detail.data.filter((s) => s.trafficType === 3);
      const minutes = walk.reduce((total, s) => total + s.sectionTime, 0);
      if (minutes <= item.durationMin) item.walkMin = minutes;
      item.transfers = Math.max(0, detail.data.length - walk.length - 1);
    }
    return item;
  });
}

export function odsay({ from, to }: z.infer<typeof transitRequest>, key: string) {
  const url = new URL("https://api.odsay.com/v1/api/searchPubTransPathT");
  url.search = new URLSearchParams({
    SX: String(from.lng),
    SY: String(from.lat),
    EX: String(to.lng),
    EY: String(to.lat),
    output: "json",
    apiKey: key,
  }).toString();
  return { url, read };
}
