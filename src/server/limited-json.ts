// Apply one byte cap to both fixed and chunked bodies. A peer can declare a
// smaller length, withhold EOF, split UTF-8, or refuse to finish cancellation.
type BodyErrorCode = "TOO_LARGE" | "INVALID_INPUT" | "REQUEST_TIMEOUT";
export class BodyFailure extends Error {
  constructor(readonly code: BodyErrorCode) {
    super(code);
  }
}
export function jsonMedia(request: Request) {
  return (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ===
      "application/json" &&
    (request.headers.get("content-encoding") ?? "identity").trim().toLowerCase() === "identity"
  );
}
export function discard(response: Request | Response) {
  if (!response.body?.locked) void response.body?.cancel().catch(() => {});
}
export async function readJson(
  source: Request | Response,
  maxBytes: number,
  signal: AbortSignal,
  timeoutMs = 5000,
): Promise<unknown> {
  const length = source.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
    discard(source);
    throw new BodyFailure(/^\d+$/.test(length) ? "TOO_LARGE" : "INVALID_INPUT");
  }
  const stream = source.body;
  if (!stream || stream.locked) throw new BodyFailure("INVALID_INPUT");
  const reader = stream.getReader();
  let timedOut = false;
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  const timer = setTimeout(() => {
    timedOut = true;
    cancel();
  }, timeoutMs);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    let bytes = new Uint8Array(Math.min(maxBytes, 4096));
    let used = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (timedOut || signal.aborted) throw new BodyFailure("REQUEST_TIMEOUT");
      if (done) break;
      const needed = used + value.byteLength;
      if (needed > maxBytes) throw new BodyFailure("TOO_LARGE");
      if (needed > bytes.length) {
        const larger = new Uint8Array(Math.min(maxBytes, Math.max(needed, bytes.length * 2)));
        larger.set(bytes);
        bytes = larger;
      }
      bytes.set(value, used);
      used = needed;
    }
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, used)),
    ) as unknown;
  } catch (error) {
    cancel();
    if (signal.aborted || timedOut) throw new BodyFailure("REQUEST_TIMEOUT");
    throw error instanceof BodyFailure ? error : new BodyFailure("INVALID_INPUT");
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}
