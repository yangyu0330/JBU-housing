import { actorFor } from "./access";
import { hosted, providerAllowed } from "./deployment";
import { reserveLookup } from "./usage";
import { BodyFailure, discard, jsonMedia, readJson } from "./limited-json";
import { z } from "zod";
import { errorCodes, type ErrorCode } from "@/lib/route-api";

export function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
function failure(code: ErrorCode) {
  return reply(
    {
      error: {
        code,
        retryable: ["UPSTREAM_TIMEOUT", "UPSTREAM_INVALID", "REQUEST_TIMEOUT"].includes(code),
      },
    },
    errorCodes[code],
  );
}

type Provider<T> = {
  url: URL;
  headers?: HeadersInit;
  read: (raw: unknown) => T[] | ErrorCode;
};

export async function lookup<I, O>(
  request: Request,
  service: "places" | "transit",
  schema: z.ZodType<I>,
  key: string | undefined,
  provider: (input: I, key: string) => Provider<O>,
) {
  const actor = actorFor(request, hosted());
  if (!actor) return failure("FORBIDDEN");
  if (!jsonMedia(request)) return failure("INVALID_INPUT");
  let raw: unknown;
  try {
    raw = await readJson(request, 4096, request.signal, 3000);
  } catch (error) {
    return failure(error instanceof BodyFailure ? error.code : "INVALID_INPUT");
  }
  const input = schema.safeParse(raw);
  if (!input.success) return failure("INVALID_INPUT");
  if (!key?.trim() || !providerAllowed(service)) return failure("NOT_CONFIGURED");

  const denial = await reserveLookup(service, actor);
  if (denial)
    return failure(
      denial === "RATE_LIMITED" || denial === "BUDGET_REACHED" ? "RATE_LIMITED" : "NOT_CONFIGURED",
    );
  if (request.signal.aborted) return failure("REQUEST_TIMEOUT");

  const controller = new AbortController();
  const signal = AbortSignal.any([request.signal, controller.signal]);
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const { url, headers, read } = provider(input.data, key.trim());
    const response = await fetch(url, { headers, cache: "no-store", redirect: "error", signal });
    if (!response.ok) {
      discard(response);
      return failure(response.status === 429 ? "RATE_LIMITED" : "UPSTREAM_INVALID");
    }
    const items = read(await readJson(response, 2_000_000, signal));
    return Array.isArray(items) ? reply({ items }) : failure(items);
  } catch {
    // Provider errors and fetch exceptions can include the full URL, query or key.
    return failure(signal.aborted ? "UPSTREAM_TIMEOUT" : "UPSTREAM_INVALID");
  } finally {
    clearTimeout(timer);
  }
}
