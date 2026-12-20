import { transitRequest } from "@/lib/route-api";
import { lookup } from "@/server/route-api";
import { odsay } from "@/server/transit";

export function POST(request: Request) {
  return lookup(request, "transit", transitRequest, process.env.ODSAY_API_KEY, odsay);
}
