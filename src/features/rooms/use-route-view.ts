import { useEffect, useState } from "react";
import { z } from "zod";
import { defaultRouteView, type RouteView } from "@/lib/route-offers";

const cacheKey = "jbu:route-budget:v1";
const budget = z.object({
  path: z.string(),
  deposit: z.int().min(0).max(1_000_000_000).nullable(),
  rent: z.int().min(1).max(10_000_000).nullable(),
});

function updateAddress(view: RouteView | null) {
  const url = new URL(window.location.href);
  // Opening the board for school posts, alerts or imports should leave home at /.
  if (
    url.pathname !== "/rooms" &&
    (!view ||
      (!view.line && !view.wide && !view.area && view.deposit === null && view.rent === null))
  )
    return;
  url.pathname = view ? "/rooms" : "/";
  for (const key of ["line", "stopMeters", "area"]) url.searchParams.delete(key);
  if (view?.line) url.searchParams.set("line", view.line);
  if (view?.wide) url.searchParams.set("stopMeters", "1000");
  if (view?.area) url.searchParams.set("area", view.area);
  if (url.href !== window.location.href) window.history.replaceState(null, "", url.href);
  // Share the route, not the student's budget. Only restore it in this tab.
  try {
    if (view && (view.deposit !== null || view.rent !== null)) {
      sessionStorage.setItem(
        cacheKey,
        JSON.stringify({ path: url.pathname + url.search, deposit: view.deposit, rent: view.rent }),
      );
    } else sessionStorage.removeItem(cacheKey);
  } catch {
    /* Storage may be disabled. The in-memory filters still work. */
  }
}

export function useRouteView(initial: RouteView | undefined, open: boolean) {
  const [view, setView] = useState<RouteView | null>(null);
  const first = initial ?? defaultRouteView;
  useEffect(() => {
    if (view) {
      updateAddress(open ? view : null);
      return;
    }
    let restored = first;
    if (initial) {
      try {
        const parsed = budget.safeParse(JSON.parse(sessionStorage.getItem(cacheKey) ?? "null"));
        if (
          parsed.success &&
          parsed.data.path === window.location.pathname + window.location.search
        ) {
          restored = { ...initial, deposit: parsed.data.deposit, rent: parsed.data.rent };
        }
      } catch {
        /* Ignore unavailable or malformed tab data. */
      }
    }
    queueMicrotask(() => setView((current) => current ?? restored));
  }, [initial, open, view, first]);
  return { view: view ?? first, setView };
}
