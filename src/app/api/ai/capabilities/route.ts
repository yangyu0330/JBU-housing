import { capabilities } from "@/server/ai/gateway";
export const runtime = "nodejs";
export function GET(request: Request) {
  return capabilities(request);
}
