import { importInput, listingBlocks } from "@/lib/listing-import";
import { BodyFailure, jsonMedia, readJson } from "@/server/limited-json";
import { reply } from "@/server/route-api";

export const runtime = "nodejs";

// For explicit JSON integrations. The first-party UI uses the same parser locally.
// No remote URL lookup, storage, request-body logging or model calls.
export async function POST(request: Request) {
  if (!jsonMedia(request)) return reply({ error: "JSON_REQUIRED" }, 415);
  try {
    const input = importInput.parse(await readJson(request, 56_000, request.signal));
    const result = listingBlocks(input);
    if (result.error) return reply({ error: result.error }, 400);
    if (result.results.some((r) => r.invalidLink)) return reply({ error: "UNSUPPORTED_LINK" }, 400);
    const payload = result.results.length === 1 ? result.results[0] : { items: result.results };
    return reply({ ...payload, needsReview: true, remoteLookup: false });
  } catch (error) {
    if (error instanceof BodyFailure && error.code !== "INVALID_INPUT")
      return reply({ error: error.code }, error.code === "REQUEST_TIMEOUT" ? 408 : 413);
    return reply({ error: "INVALID_INPUT" }, 400);
  }
}
