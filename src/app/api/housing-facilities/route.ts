import { z } from "zod";
import {
  facilities,
  facilitySource,
  facilityDate,
  facilityProfile,
  stopRadius,
} from "@/lib/facilities";
import { district } from "@/lib/housing-market";
import { reply } from "@/server/route-api";

const filters = z.strictObject({
  area: district.optional(),
  line: z.enum(["033", "85"]).optional(),
});

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = filters.safeParse(Object.fromEntries(params));
  if (!query.success || Object.keys(query.data).length !== params.size)
    return reply({ error: "INVALID_FILTER" }, 400);
  return reply({
    asOf: facilityDate,
    source: facilitySource,
    availability: "unknown",
    category: "고시원",
    maxStraightLineMeters: stopRadius,
    parcels: facilities(query.data.area, query.data.line).map((p) => ({
      ...p,
      profile: facilityProfile(p),
    })),
  });
}
