import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { transaction, usagePool } from "./usage-db";
import { usageFault } from "./usage";
import { PublicResponseError } from "./public-source";

type Snapshot = { checkedAt: string };
type Row = {
  snapshot: unknown;
  now: Date;
  retry_at: Date | null;
  lease_until: Date | null;
  failures: number;
};

export type SourcePolicy<T> = {
  collect: (now: number) => Promise<T>;
  refresh?: (now: number, previous: T) => Promise<T>;
  interval: number;
  maxAge: number;
  retry?: number;
};
export type SharedSource<T> = { name: string; schema: z.ZodType<T> };

// No network waits while holding a database lock. A lease exceeds the
// longest collector timeout (55s). A late result cannot overwrite a new owner.
export async function sharedFeed<T extends Snapshot>(
  { name, schema }: SharedSource<T>,
  { collect, refresh, interval, maxAge, retry = 900000 }: SourcePolicy<T>,
) {
  try {
    const lease = randomUUID();
    const ticket = await transaction(async (db) => {
      await db.query("INSERT INTO jbu_ops.feed(name) VALUES ($1) ON CONFLICT DO NOTHING", [name]);
      const {
        rows: [row],
      } = await db.query<Row>(
        `SELECT snapshot,clock_timestamp() AS now,retry_at,lease_until,failures
         FROM jbu_ops.feed WHERE name=$1 FOR UPDATE`,
        [name],
      );
      const now = row.now.getTime();
      const parsed = schema.safeParse(row.snapshot);
      const checked = parsed.success ? Date.parse(parsed.data.checkedAt) : NaN;
      const current =
        parsed.success && checked <= now && now - checked < maxAge ? parsed.data : null;
      const due = !current || now - checked >= interval;
      const leased = row.lease_until && row.lease_until.getTime() > now;
      const paused = row.retry_at && row.retry_at.getTime() > now;
      const update = due && !leased && !paused;
      if (update)
        await db.query(
          `UPDATE jbu_ops.feed SET attempted_at=clock_timestamp(),
        lease_id=$2,lease_until=clock_timestamp()+interval '2 minutes' WHERE name=$1`,
          [name, lease],
        );
      return { now, current, update, stale: row.failures > 0 || due };
    });
    const { now, current, update, stale } = ticket;
    if (!update) return current ? { ...current, stale } : null;
    try {
      const value = schema.parse(
        current && refresh ? await refresh(now, current) : await collect(now),
      );
      const checked = Date.parse(value.checkedAt);
      if (!(checked <= now && now - checked < maxAge)) throw new Error("stale snapshot");
      const saved = await usagePool().query(
        `
        UPDATE jbu_ops.feed SET snapshot=$3::jsonb,succeeded_at=clock_timestamp(),failures=0,retry_at=NULL,
        lease_id=NULL,lease_until=NULL WHERE name=$1 AND lease_id=$2 AND lease_until>clock_timestamp()`,
        [name, lease, JSON.stringify(value)],
      );
      if (!saved.rowCount) return null;
      return { ...value, stale: false };
    } catch (error) {
      const retryAt = Math.max(
        now + retry,
        error instanceof PublicResponseError ? error.retryAt : 0,
      );
      const failed = await usagePool().query(
        `
        UPDATE jbu_ops.feed SET failed_at=clock_timestamp(),failures=failures+1,
        retry_at=to_timestamp($3::double precision/1000),lease_id=NULL,lease_until=NULL
        WHERE name=$1 AND lease_id=$2 RETURNING failures`,
        [name, lease, retryAt],
      );
      if (!failed.rowCount) return null;
      console.warn(
        JSON.stringify({
          event: "jbu.feed.refresh_failed",
          source: name,
          failures: failed.rows[0].failures,
        }),
      );
      return current && Date.now() - Date.parse(current.checkedAt) < maxAge
        ? { ...current, stale: true }
        : null;
    }
  } catch {
    usageFault();
    return null;
  }
}
