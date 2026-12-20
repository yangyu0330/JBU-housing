import { readFileSync, existsSync } from "node:fs";
import nextEnv from "@next/env";
import { Client } from "pg";
import {
  services,
  dbSettings,
  releaseIssues,
  enabledProviders,
  feedMode,
} from "../src/server/deployment.ts";

process.env.NODE_ENV = "production";
nextEnv.loadEnvConfig(process.cwd(), false, {
  info: () => {},
  error: () => {
    throw Error("dotenv");
  },
});
const [command, service] = process.argv.slice(2);
const flags = enabledProviders();
const managed =
  Object.values(flags).some(Boolean) ||
  ["room", "public", "route"].some((name) => feedMode(name) !== "off");
const config = dbSettings();
const check = command === "check";
async function run() {
  if (check) {
    const bad = releaseIssues();
    if (!existsSync(".next/BUILD_ID")) bad.push("npm run build");
    if (!existsSync("public/third-party-notices.txt")) bad.push("npm run notices");
    for (const key of Object.keys(process.env)) {
      if (
        /^NEXT_PUBLIC_.*(?:OPENAI|PROXY_SECRET|SESSION_SECRET|CLIENT_SECRET|USAGE_DB|REST_API_KEY|SERVICE_KEY|ODSAY)/.test(
          key,
        ) &&
        process.env[key]
      )
        bad.push("공개 환경변수에 서버 전용 설정이 있습니다");
    }
    if (bad.length) {
      console.error(
        "공개 운영 설정 확인 필요\n" + [...new Set(bad)].map((x) => "  - " + x).join("\n"),
      );
      process.exitCode = 1;
      return;
    }
    if (!managed) {
      console.log("공개 설정 확인 완료 · 외부 연동 미사용");
      return;
    }
  }
  if (!config) throw Error("db");
  const db = new Client({
    ...config,
    connectionTimeoutMillis: 3000,
    statement_timeout: 4500,
    query_timeout: 5000,
    application_name: "jbu-admin",
  });
  await db.connect();
  try {
    if (command === "migrate") {
      const migration = readFileSync(new URL("../db/operations.sql", import.meta.url), "utf8");
      await db.query(migration);
      console.log("운영 테이블 준비 완료");
    } else if (["pause", "resume"].includes(command)) {
      if (!services.includes(service)) throw Error("service");
      const res = await db.query(
        "UPDATE jbu_ops.control SET paused=$1 WHERE service=$2 RETURNING service, paused",
        [command === "pause", service],
      );
      if (res.rowCount !== 1) throw Error("missing");
      console.log(JSON.stringify(res.rows[0]));
    } else if (check || command === "status") {
      const { rows } = await db.query(`
        SELECT c.service,c.paused,
          count(r.request_id) FILTER (WHERE r.created_at>statement_timestamp()-interval '1 hour')::int AS calls_hour,
          count(r.request_id)::int AS calls_day,
          coalesce(sum(r.micro_usd) FILTER (WHERE r.created_at>statement_timestamp()-interval '1 hour'),0)::text AS reserved_hour_micro_usd,
          coalesce(sum(r.micro_usd),0)::text AS reserved_day_micro_usd
        FROM jbu_ops.control c LEFT JOIN jbu_ops.reservation r ON
          c.service=r.service AND r.created_at>statement_timestamp()-interval '1 day'
        GROUP BY c.service,c.paused ORDER BY c.service`);
      if (!services.every((s) => rows.some((r) => r.service === s))) throw Error("missing");
      const {
        rows: [live],
      } = await db.query(`
        SELECT count(*)::int AS pending,count(*) FILTER (WHERE deadline<clock_timestamp())::int AS overdue
        FROM jbu_ops.live_guard`);
      const { rows: feeds } =
        await db.query(`SELECT name,attempted_at,succeeded_at,failed_at,failures,retry_at,lease_until,
        coalesce(snapshot->>'partial','false')='true' AS partial,
        coalesce(snapshot->>'rotating','false')='true' AS rotating,
        jsonb_array_length(coalesce(snapshot->'deals',snapshot->'posts',snapshot->'items','[]'::jsonb)) AS items
        FROM jbu_ops.feed ORDER BY name`);
      const { rows: privileges } = await db.query(`SELECT table_name AS name,
        bool_and(has_table_privilege(current_user,format('jbu_ops.%I',table_name),privilege)) AS allowed
        FROM (VALUES ('control','SELECT'),('reservation','SELECT'),('reservation','INSERT'),('reservation','DELETE'),
          ('feed','SELECT'),('feed','INSERT'),('feed','UPDATE'),
          ('live_guard','SELECT'),('live_guard','UPDATE'),('live_guard','INSERT'),('live_guard','DELETE')) AS p(table_name,privilege)
        GROUP BY table_name`);
      const {
        rows: [control],
      } = await db.query(`SELECT
        has_column_privilege('jbu_ops.control','last_notice','UPDATE') AND
        has_column_privilege('jbu_ops.control','last_blocked','UPDATE') AS allowed`);
      if (check && (!control.allowed || privileges.some((p) => !p.allowed))) throw Error("access");
      console.log(JSON.stringify({ services: rows, live, feeds }));
      if (check) console.log("공개 설정과 운영 테이블 확인 완료");
    } else throw Error("command");
  } finally {
    await db.end();
  }
}
try {
  await run();
} catch {
  console.error(
    "운영 명령 실패. check, migrate, status, pause 또는 resume과 DB 연결·스키마·권한을 확인하세요.",
  );
  process.exitCode = 1;
}
