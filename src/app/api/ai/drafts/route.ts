import { draftRequest } from "@/lib/ai";
import { handle } from "@/server/ai/gateway";
import { makeDraft } from "@/server/ai/drafts";

export const runtime = "nodejs";
export async function POST(request: Request) {
  return handle(request, draftRequest, makeDraft);
}
