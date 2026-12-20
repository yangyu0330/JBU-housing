import { Pool, type PoolClient } from "pg";
import { dbSettings } from "./deployment";
const globalDb = globalThis as typeof globalThis & { __jbuUsageDb?: Pool };
export function usagePool() {
  if (globalDb.__jbuUsageDb) return globalDb.__jbuUsageDb;
  const settings = dbSettings();
  if (!settings) throw new Error("usage database unavailable");
  const pool = new Pool({
    ...settings,
    max: 4,
    allowExitOnIdle: true,
    connectionTimeoutMillis: 1800,
    idleTimeoutMillis: 30000,
    statement_timeout: 1600,
    lock_timeout: 1200,
    idle_in_transaction_session_timeout: 5000,
    query_timeout: 2200,
    application_name: "jbu-usage",
  });
  pool.on("error", () => console.error(JSON.stringify({ event: "jbu.usage.disconnected" })));
  return (globalDb.__jbuUsageDb = pool);
}
export async function transaction<T>(run: (client: PoolClient) => Promise<T>) {
  const db = await usagePool().connect();
  let drop = false;
  try {
    await db.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const result = await run(db);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await db.query("ROLLBACK");
    } catch {
      drop = true;
    }
    throw error;
  } finally {
    db.release(drop);
  }
}
