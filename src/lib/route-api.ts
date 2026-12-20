import { z } from "zod";

export const point = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export const placesRequest = z.strictObject({
  query: z.string().trim().min(1).max(80),
  kind: z.enum(["keyword", "address"]).optional(),
});
export const transitRequest = z.strictObject({ from: point, to: point });
export const place = point.extend({ label: z.string().trim().min(1) });
export const routeOption = z.strictObject({
  fareKrw: z.int().nonnegative(),
  durationMin: z.int().min(0).max(1440),
  source: z.literal("odsay"),
  walkMin: z.int().nonnegative().optional(),
  transfers: z.int().nonnegative().optional(),
});
export const capabilities = z.strictObject({ places: z.boolean(), transit: z.boolean() });
export type Place = z.infer<typeof place>;
export type RouteOption = z.infer<typeof routeOption>;
export type Capabilities = z.infer<typeof capabilities>;
export const errorCodes = {
  INVALID_INPUT: 400,
  FORBIDDEN: 403,
  REQUEST_TIMEOUT: 408,
  TOO_LARGE: 413,
  UNSUPPORTED_ROUTE: 422,
  RATE_LIMITED: 429,
  UPSTREAM_INVALID: 502,
  NOT_CONFIGURED: 503,
  UPSTREAM_TIMEOUT: 504,
} as const;
export type ErrorCode = keyof typeof errorCodes;
