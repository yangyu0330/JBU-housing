import { offlineEnv } from "./offline-env.mjs";
import { randomBytes } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { Client } from "pg";

// Use only the brand new loopback, in-memory container created by this command.
// Never read a production connection string or open an existing database.
const id = randomBytes(9).toString("hex");
const name = "jbu-ops-test-" + id;
const password = randomBytes(32).toString("base64url");
const env = {
  ...process.env,
  ...offlineEnv(),
  POSTGRES_PASSWORD: password,
  POSTGRES_DB: "jbu_test",
};
for (const key of Object.keys(env))
  if (/^(JBU_|PG|NEXT_PUBLIC_|OPENAI_|KAKAO_|ODSAY_|GBIS_)/.test(key)) env[key] = "";
const docker = (...args) =>
  execFileSync("docker", args, {
    env,
    encoding: "utf8",
    windowsHide: true,
    timeout: 30000,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
let running = false;
try {
  docker(
    "run",
    "--rm",
    "--name",
    name,
    "-d",
    "--tmpfs",
    "/var/lib/postgresql/data",
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD",
    "-e",
    "POSTGRES_DB",
    "postgres:16-alpine",
  );
  running = true;
  const port = docker("port", name, "5432/tcp").match(/^127\.0\.0\.1:(\d+)$/)?.[1];
  if (!port) throw Error("port");
  const url = `postgres://postgres:${password}@127.0.0.1:${port}/jbu_test`;
  for (let n = 0; n < 60; n++) {
    try {
      docker(
        "exec",
        name,
        "pg_isready",
        "-q",
        "-U",
        "postgres",
        "-h",
        "127.0.0.1",
        "-d",
        "jbu_test",
      );
      break;
    } catch {
      await wait(400);
    }
  }
  const db = new Client({ connectionString: url, connectionTimeoutMillis: 1500 });
  await db.connect();
  try {
    const sql = readFileSync(new URL("../db/operations.sql", import.meta.url), "utf8");
    await db.query(sql);
    await db.query(sql);
  } finally {
    await db.end();
  }
  const result = spawnSync(
    process.execPath,
    ["node_modules/vitest/vitest.mjs", "run", "--config", "vitest.ops.config.mts"],
    {
      env: { ...env, POSTGRES_PASSWORD: "", JBU_TEST_DB: url },
      stdio: "inherit",
      windowsHide: true,
      timeout: 120000,
    },
  );
  if (result.status !== 0) process.exitCode = 1;
  else if (process.argv.includes("--app")) {
    const { checkReplicas } = await import("../tests/replicas.mjs");
    const client = new Client({ connectionString: url, connectionTimeoutMillis: 1500 });
    await client.connect();
    try {
      await checkReplicas(env, client, url);
    } finally {
      await client.end();
    }
  }
} catch {
  console.error("격리 검사 실패. Docker 실행 상태와 postgres:16-alpine 이미지를 확인해 주세요.");
  process.exitCode = 1;
} finally {
  if (running) {
    try {
      docker("stop", "--time", "3", name);
    } catch {
      console.error("검사용 컨테이너 종료 확인 필요", name);
      process.exitCode = 1;
    }
  }
}
