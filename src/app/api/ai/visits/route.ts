import { visitRequest } from "@/lib/ai";
import { handle } from "@/server/ai/gateway";
import { startVisit } from "@/server/ai/live";

export const runtime = "nodejs";
export async function POST(request: Request) {
  return handle(request, visitRequest, startVisit, true);
}
