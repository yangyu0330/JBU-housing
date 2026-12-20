import { usagePool } from "../usage-db";
import { usageFault } from "../usage";

export type Recovery = { subject: string; request_id: string; provider_id: string };
export async function rememberVisit(record: Recovery, remainingMs: number) {
  await usagePool().query(
    `
    INSERT INTO jbu_ops.live_guard (subject,request_id,provider_id,deadline,retry_at)
    VALUES($1,$2,$3,statement_timestamp()+$4::int*interval '1 millisecond',
      statement_timestamp()+$4::int*interval '1 millisecond'+interval '3 seconds')`,
    [record.subject, record.request_id, record.provider_id, Math.max(0, Math.round(remainingMs))],
  );
}
export async function confirmVisit(record: Recovery) {
  await usagePool().query(
    "DELETE FROM jbu_ops.live_guard WHERE subject=$1 AND request_id=$2 AND provider_id=$3",
    [record.subject, record.request_id, record.provider_id],
  );
}
export async function bringForward(subject: string, id: string, local: boolean) {
  await usagePool().query(
    `
    UPDATE jbu_ops.live_guard SET retry_at=least(retry_at,statement_timestamp()+$3::int*interval '1 second')
    WHERE subject=$1 AND request_id=$2 AND attempts=0`,
    [subject, id, local ? 4 : 0],
  );
}
export async function claimDue() {
  const db = usagePool();
  const removed = await db.query(
    `DELETE FROM jbu_ops.live_guard WHERE deadline < statement_timestamp()-interval '6 minutes'`,
  );
  if (removed.rowCount)
    console.error(
      JSON.stringify({ event: "jbu.live.unconfirmed_expired", count: removed.rowCount }),
    );
  const { rows } = await db.query<Recovery>(`
    WITH due AS (
      SELECT subject,request_id FROM jbu_ops.live_guard
      WHERE retry_at<=statement_timestamp() AND attempts<5 ORDER BY retry_at
      LIMIT 4 FOR UPDATE SKIP LOCKED
    )
    UPDATE jbu_ops.live_guard AS g
    SET retry_at=statement_timestamp()+interval '20 seconds',attempts=g.attempts+1
    FROM due WHERE g.subject=due.subject AND g.request_id=due.request_id
    RETURNING g.subject,g.request_id,g.provider_id`);
  return rows;
}
export function recoveryWorker(rescue: (r: Recovery) => void) {
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      for (const item of await claimDue()) rescue(item);
    } catch {
      usageFault();
    } finally {
      busy = false;
    }
  }
  void tick();
  const timer = setInterval(tick, 2500);
  timer.unref();
  return timer;
}
