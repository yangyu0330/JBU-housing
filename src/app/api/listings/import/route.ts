import { importInput, listingBlocks } from "@/lib/listing-import";
import { reply } from "@/server/route-api";

export const runtime = "nodejs";

// For explicit JSON integrations. The first-party UI uses the same parser locally.
// No remote URL lookup, storage, request-body logging or model calls.
export async function POST(request: Request) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  )
    return reply({ error: "JSON_REQUIRED" }, 415);
  const max = 56000;
  if (Number(request.headers.get("content-length")) > max)
    return reply({ error: "TOO_LARGE" }, 413);
  if (!request.body) return reply({ error: "INVALID_INPUT" }, 400);
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0,
      text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        return reply({ error: "TOO_LARGE" }, 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    const input = importInput.parse(JSON.parse(text + decoder.decode()));
    const result = listingBlocks(input);
    if (result.error) return reply({ error: result.error }, 400);
    if (result.results.some((r) => r.invalidLink)) return reply({ error: "UNSUPPORTED_LINK" }, 400);
    const payload = result.results.length === 1 ? result.results[0] : { items: result.results };
    return reply({ ...payload, needsReview: true, remoteLookup: false });
  } catch {
    return reply({ error: "INVALID_INPUT" }, 400);
  }
}
