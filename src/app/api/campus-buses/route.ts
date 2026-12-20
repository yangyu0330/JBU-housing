import { busAreas, busAsOf, busInfo, busQuery, campusRoute, linesFor } from "@/lib/campus-buses";
import { actorFor } from "@/server/access";
import { reserveLookup } from "@/server/usage";
import { checkBus } from "@/server/campus-buses";
import { reply } from "@/server/route-api";

export const runtime = "nodejs";
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (!params.size)
    return reply({
      asOf: busAsOf,
      lines: busInfo,
      areas: busAreas.map((area) => ({ area, lines: linesFor(area) })),
    });
  const query = busQuery.safeParse(Object.fromEntries(params));
  if (!query.success || Object.keys(query.data).length !== params.size)
    return reply({ error: "INVALID_ROUTE" }, 400);
  const { line, area, seq, bound } = query.data;
  const route = campusRoute({ line, area, [bound]: seq ? Number(seq) : undefined }, bound);
  const actor = actorFor(request);
  const check = actor
    ? await checkBus(route, async () => !(await reserveLookup("bus", actor)))
    : { state: "reference", checkedAt: new Date().toISOString(), arrivals: null };
  return reply({ asOf: busAsOf, route, check });
}
