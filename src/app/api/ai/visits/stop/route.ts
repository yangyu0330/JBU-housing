import { visitStop } from "@/lib/ai";
import { stopRequest } from "@/server/ai/gateway";
import { stopVisit } from "@/server/ai/visits";

export const runtime = "nodejs";
export function POST(request: Request) {
  return stopRequest(request, visitStop, stopVisit);
}
