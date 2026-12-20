import { createHash, randomUUID } from "node:crypto";
import type { Actor } from "./access";
import { transaction } from "./usage-db";
import { aiBudget, type Service, type Usage } from "./deployment";

export type Refusal =
  "DUPLICATE_REQUEST" | "RATE_LIMITED" | "BUDGET_REACHED" | "UNAVAILABLE" | "NOT_CONFIGURED";
type Counts = {
  seen: boolean;
  recent: number;
  hourly: number;
  global_hour: number;
  global_day: number;
  visit_recent: number;
  visit_hour: number;
  extra_hour: number;
  extra_user: number;
  hour_cost: string;
  day_cost: string;
};
const defaultCap = {
  ai: { minute: 12, hour: 80, total: 240, day: 2400 },
  places: { minute: 30, hour: 180, total: 1200, day: 8000 },
  transit: { minute: 30, hour: 180, total: 1200, day: 8000 },
  bus: { minute: 30, hour: 120, total: 300, day: 3000 },
};
// Per-service tuple lock, then a fresh READ COMMITTED snapshot. All servers
// consult the same clock, duplicate set, pause switch and rolling windows.
const counters = `
  WITH t AS (SELECT statement_timestamp() AS now)
  SELECT
    coalesce(bool_or(subject=$2 AND request_id=$3),false) AS seen,
    count(*) FILTER (WHERE subject=$2 AND created_at>now-interval '1 minute')::int AS recent,
    count(*) FILTER (WHERE subject=$2 AND created_at>now-interval '1 hour')::int AS hourly,
    count(*) FILTER (WHERE created_at>now-interval '1 hour')::int AS global_hour,
    count(*)::int AS global_day,
    count(*) FILTER (WHERE kind='live' AND subject=$2 AND created_at>now-interval '10 minutes')::int AS visit_recent,
    count(*) FILTER (WHERE kind='live' AND created_at>now-interval '1 hour')::int AS visit_hour,
    count(*) FILTER (WHERE kind='recheck' AND created_at>now-interval '1 hour')::int AS extra_hour,
    count(*) FILTER (WHERE kind='recheck' AND subject=$2 AND created_at>now-interval '1 hour')::int AS extra_user,
    coalesce(sum(micro_usd) FILTER (WHERE created_at>now-interval '1 hour'),0)::text AS hour_cost,
    coalesce(sum(micro_usd),0)::text AS day_cost
  FROM jbu_ops.reservation,t
  WHERE service=$1 AND created_at>now-interval '1 day'`;

let nextDbAlert = 0;
export function usageFault() {
  if (Date.now() >= nextDbAlert) {
    nextDbAlert = Date.now() + 60000;
    console.error(JSON.stringify({ event: "jbu.usage.unavailable" }));
  }
}
export const requestDigest = (id: string) => createHash("sha256").update(id).digest("hex");
export async function reserveShared(
  service: Service,
  subject: string,
  kind: Usage,
  requestId: string,
): Promise<Refusal | null> {
  requestId = requestDigest(requestId);
  const cap = defaultCap[service];
  const budget = service === "ai" ? aiBudget().budget : null;
  const cost = budget?.reserve[kind] ?? 0;
  if (service === "ai" && (!budget || !cost)) return "NOT_CONFIGURED";
  try {
    return await transaction(async (db) => {
      const {
        rows: [gate],
      } = await db.query<{ paused: boolean }>(
        `
        SELECT paused FROM jbu_ops.control WHERE service=$1 FOR UPDATE`,
        [service],
      );
      if (!gate || gate.paused) return "UNAVAILABLE";
      // Remove expired request IDs before a caller reuses one after 24 hours.
      await db.query(
        `DELETE FROM jbu_ops.reservation WHERE service=$1 AND
        created_at<=statement_timestamp()-interval '1 day'`,
        [service],
      );
      const {
        rows: [c],
      } = await db.query<Counts>(counters, [service, subject, requestId]);
      if (c.seen) return "DUPLICATE_REQUEST";
      if (
        c.recent >= cap.minute ||
        c.hourly >= cap.hour ||
        (kind === "live" && c.visit_recent >= 3) ||
        (kind === "recheck" && c.extra_user >= 4)
      )
        return "RATE_LIMITED";
      const hour = Number(c.hour_cost) + cost,
        day = Number(c.day_cost) + cost;
      const ratio = Math.max(
        (c.global_hour + 1) / cap.total,
        (c.global_day + 1) / cap.day,
        kind === "live" ? (c.visit_hour + 1) / 12 : 0,
        kind === "recheck" ? (c.extra_hour + 1) / 24 : 0,
        budget ? hour / budget.hour : 0,
        budget ? day / budget.day : 0,
      );
      if (ratio >= 0.8) {
        const field = ratio > 1 ? "last_blocked" : "last_notice";
        const notice = await db.query(
          `UPDATE jbu_ops.control SET ${field}=statement_timestamp()
          WHERE service=$1 AND (${field} IS NULL OR ${field}<statement_timestamp()-interval '5 minutes')`,
          [service],
        );
        if (notice.rowCount)
          console.warn(
            JSON.stringify({
              event: "jbu.usage.threshold",
              service,
              blocked: ratio > 1,
              percent: Math.ceil(ratio * 100),
            }),
          );
      }
      if (ratio > 1) return "BUDGET_REACHED";
      await db.query(
        `INSERT INTO jbu_ops.reservation (service,subject,kind,request_id,micro_usd)
        VALUES ($1,$2,$3,$4,$5)`,
        [service, subject, kind, requestId, cost],
      );
      return null;
    });
  } catch {
    usageFault();
    return "UNAVAILABLE";
  }
}

type LookupService = Exclude<Service, "ai">;
const local = globalThis as typeof globalThis & { __jbuLookups?: Map<LookupService, number[]> };
export async function reserveLookup(service: LookupService, actor: Actor) {
  if (!actor.local) return reserveShared(service, actor.subject, "lookup", randomUUID());
  const pool = (local.__jbuLookups ??= new Map<LookupService, number[]>());
  const now = Date.now(),
    cap = defaultCap[service];
  const recent = (pool.get(service) ?? []).filter((n) => now - n < 3600000);
  if (recent.length >= cap.hour || recent.filter((n) => now - n < 60000).length >= cap.minute)
    return "RATE_LIMITED";
  pool.set(service, [...recent, now]);
  return null;
}
