import { placesRequest } from "@/lib/route-api";
import { lookup } from "@/server/route-api";
import { kakao } from "@/server/places";

export function POST(request: Request) {
  return lookup(request, "places", placesRequest, process.env.KAKAO_REST_API_KEY, kakao);
}
