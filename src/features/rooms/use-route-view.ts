import { useEffect, useState } from "react";
import { z } from "zod";
import { busAreas, linesFor } from "@/lib/campus-buses";
import { defaultRouteView, type RouteView } from "@/lib/route-offers";
import { homeTitle, roomAddress, routeTitle, type Neighborhood } from "@/lib/room-address";
import type { BoardTab } from "./room-board";

const cacheKey = "jbu:route-budget:v1";
const cached = z.object({
  path: z.string(),
  deposit: z.int().min(0).max(1_000_000_000).nullable(),
  rent: z.int().min(1).max(10_000_000).nullable(),
  previous: z
    .object({
      line: z.enum(["033", "85"]).nullable(),
      area: z.enum(busAreas).nullable(),
      wide: z.boolean(),
    })
    .refine((v) => !v.area || !v.line || linesFor(v.area).includes(v.line))
    .optional(),
});

function updateAddress(view: RouteView | null, nearby?: Neighborhood) {
  const url = roomAddress(new URL(window.location.href), view, nearby);
  if (url.href !== window.location.href) window.history.replaceState(null, "", url.href);
  document.title = nearby ? nearby.area + " 동네별로 찾기 · 집부대" : view ? routeTitle : homeTitle;
  // Only the current tab remembers budgets and the search that led to this neighborhood.
  try {
    if (view && (nearby || view.deposit !== null || view.rent !== null)) {
      const { line, area, wide, deposit, rent } = view;
      sessionStorage.setItem(
        cacheKey,
        JSON.stringify({
          path: url.pathname + url.search,
          deposit,
          rent,
          previous: nearby ? { line, area, wide } : undefined,
        }),
      );
    } else sessionStorage.removeItem(cacheKey);
  } catch {
    /* Storage may be disabled. The in-memory filters still work. */
  }
}

export function useRouteView(
  initial: RouteView | undefined,
  tab: BoardTab | false,
  nearby: Neighborhood,
) {
  const [view, setView] = useState<RouteView | null>(null);
  const first = initial ?? defaultRouteView;
  useEffect(() => {
    if (view) {
      // Leave a home visit to posts, alerts or imports at /.
      const filtered =
        view.line || view.wide || view.area || view.deposit !== null || view.rent !== null;
      const showRoute =
        tab &&
        (initial ||
          filtered ||
          tab === "nearby" ||
          (tab === "route" && window.location.pathname === "/rooms"));
      if (showRoute || window.location.pathname === "/rooms")
        updateAddress(showRoute ? view : null, tab === "nearby" ? nearby : undefined);
      return;
    }
    let restored = first;
    if (initial) {
      try {
        const parsed = cached.safeParse(JSON.parse(sessionStorage.getItem(cacheKey) ?? "null"));
        if (
          parsed.success &&
          parsed.data.path === window.location.pathname + window.location.search
        ) {
          const { deposit, rent, previous } = parsed.data;
          restored = { ...initial, ...(tab === "nearby" ? previous : undefined), deposit, rent };
        }
      } catch {
        /* Ignore unavailable or malformed tab data. */
      }
    }
    queueMicrotask(() => setView((current) => current ?? restored));
  }, [initial, tab, nearby, view, first]);
  return { view: view ?? first, setView };
}
