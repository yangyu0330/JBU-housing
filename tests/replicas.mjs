import { randomBytes, randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { request } from "node:http";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { readFileSync } from "node:fs";

async function port() {
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const selected = listener.address().port;
  listener.close();
  await once(listener, "close");
  return selected;
}
const host = "housing.example.invalid",
  origin = "https://" + host;
const synthetic = JSON.parse(
  readFileSync(new URL("../docs/openai/examples/01-search.json", import.meta.url), "utf8"),
).browserRequest;
function check(ok, caseName) {
  if (!ok) throw new Error(caseName);
  console.log("OK ·", caseName);
}
async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exit = once(child, "exit");
  child.kill();
  const timer = setTimeout(() => child.kill("SIGKILL"), 4500);
  try {
    await exit;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkReplicas(environment, db, url) {
  const proxy = randomBytes(32).toString("base64url");
  const env = {
    ...environment,
    POSTGRES_PASSWORD: "",
    JBU_USAGE_DB: url,
    OPENAI_API_KEY: "fixture-ai-local",
    JBU_DEPLOYMENT: "public",
    JBU_APPROVED_SOURCES: "reference,openai,kakao,odsay",
    JBU_SERVICE_ORIGIN: origin,
    JBU_OPERATOR: "테스트",
    JBU_CONTACT: "help@example.invalid",
    JBU_PRIVACY_URL: origin + "/privacy",
    JBU_PROXY_SECRET: proxy,
    JBU_SESSION_SECRET: randomBytes(32).toString("base64url"),
    JBU_AI_HOUR_MICRO_USD: "50",
    JBU_AI_DAY_MICRO_USD: "200",
    JBU_AI_DRAFT_MICRO_USD: "10",
    JBU_AI_WEEK_MICRO_USD: "20",
    JBU_AI_RECHECK_MICRO_USD: "30",
    JBU_ROOM_FEED: "off",
    JBU_PUBLIC_FEED: "off",
    JBU_ROUTE_FEED: "off",
    JBU_AI_LIVE: "off",
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    JBU_REPLICA_TEST: "1",
  };
  const workers = [];
  let count = 0;
  function call(port, path = "ai/capabilities", data, headers = {}) {
    return new Promise((resolve, reject) => {
      const q = request(
        {
          hostname: "127.0.0.1",
          port,
          path: "/api/" + path,
          method: data ? "POST" : "GET",
          headers: {
            host,
            origin,
            "x-jbu-proxy-secret": proxy,
            "x-jbu-subject": "test-account",
            "content-type": "application/json",
            ...headers,
          },
        },
        (r) => {
          let raw = "";
          r.setEncoding("utf8");
          r.on("data", (chunk) => {
            raw += chunk;
          });
          r.on("end", () => {
            try {
              resolve({ status: r.statusCode, body: JSON.parse(raw), headers: r.headers });
            } catch {
              reject(Error("expected json"));
            }
          });
          r.on("error", reject);
        },
      );
      q.on("error", reject);
      q.setTimeout(8000, () => q.destroy(Error("timeout")));
      q.end(data ? JSON.stringify(data) : undefined);
    });
  }
  async function start() {
    const p = await port();
    const child = spawn(
      process.execPath,
      [
        "--import",
        "./tests/provider-fixture.mjs",
        "./node_modules/next/dist/bin/next",
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(p),
      ],
      {
        env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    workers.push(child);
    child.stdout.on("data", (chunk) => {
      count += String(chunk).split("JBU_FIXTURE_CHARGED").length - 1;
    });
    child.stderr.resume();
    for (let i = 0; i < 120; i++) {
      if (child.exitCode !== null) break;
      try {
        if ((await call(p)).status === 200) return { child, p };
      } catch {}
      await wait(250);
    }
    throw new Error("프로덕션 서버 시작");
  }
  try {
    const runtimePassword = randomBytes(32).toString("base64url");
    const {
      rows: [ddl],
    } = await db.query(
      "SELECT format('CREATE ROLE jbu_runtime LOGIN PASSWORD %L',$1::text) AS sql",
      [runtimePassword],
    );
    await db.query(ddl.sql);
    await db.query(readFileSync(new URL("../db/runtime-grants.sql", import.meta.url), "utf8"));
    const account = new URL(url);
    account.username = "jbu_runtime";
    account.password = runtimePassword;
    env.JBU_USAGE_DB = account.href;
    const cli = (args, settings = {}) =>
      spawnSync(process.execPath, ["--experimental-strip-types", "scripts/ops.mjs", ...args], {
        env: { ...env, ...settings },
        encoding: "utf8",
        windowsHide: true,
        timeout: 12000,
      });
    check(
      cli(["check"], { JBU_OPERATOR: "" }).status === 1,
      "운영 주체가 미정일 때 공개 실행 차단",
    );
    const precheck = cli(["check"]);
    check(
      precheck.status === 0 &&
        !precheck.stdout.includes(runtimePassword) &&
        !precheck.stdout.includes(proxy),
      "최소 권한 계정으로 공개 설정과 DB 점검",
    );
    check(cli(["pause", "ai"]).status === 1, "웹 계정에서 비상 중지 설정 변경 거절");
    check(
      cli(["pause", "ai"], { JBU_USAGE_DB: url }).status === 0 &&
        cli(["resume", "ai"], { JBU_USAGE_DB: url }).status === 0,
      "운영 계정에서 중지와 재개",
    );
    await db.query("TRUNCATE jbu_ops.reservation");
    await db.query("UPDATE jbu_ops.control SET paused=false");
    const a = await start(),
      b = await start();
    const session = await call(a.p);
    check(
      session.body.text === true && session.body.liveVoice === false,
      "공개 설정과 별도 Live 동의",
    );
    const auth = {
      cookie: session.headers["set-cookie"]?.[0]?.split(";")[0] ?? "",
      "x-jbu-csrf": session.headers["x-jbu-csrf"] ?? "",
    };
    const send = (server, id, extra = {}) =>
      call(server.p, "ai/drafts", { ...synthetic, requestId: id }, { ...auth, ...extra });
    const id = randomUUID();
    check(
      (await send(b, id, { "x-jbu-proxy-secret": "incorrect" })).status === 403,
      "미인증 프록시 차단",
    );
    check(
      (await send(b, id, { "x-jbu-subject": "different" })).status === 401,
      "타 계정 쿠키 거절",
    );
    check((await send(b, id, { host: "localhost" })).status === 403, "배포 호스트 고정");
    const both = await Promise.all([send(b, id), send(a, id)]);
    check(
      both
        .map((r) => r.status)
        .sort()
        .join(",") === "200,409" && count === 1,
      "두 서버 동시 요청 시 외부 전송 1회",
    );
    check((await send(b, randomUUID())).status === 200, "A 발급 쿠키로 B에서 처리");
    await stop(a.child);
    const c = await start();
    check((await send(c, id)).status === 409 && count === 2, "A 재기동 후 기존 요청 차단");
    check((await send(c, randomUUID())).status === 200, "재시작 후 쿠키 재발급 없이 처리");
    await db.query("UPDATE jbu_ops.control SET paused=true WHERE service='ai'");
    check(
      (await send(b, randomUUID())).status === 503 &&
        (await send(c, randomUUID())).status === 503 &&
        count === 3,
      "두 서버 비상 중지",
    );
    await db.query("UPDATE jbu_ops.control SET paused=false WHERE service='ai'");
    const burst = await Promise.all([b, c, b, c].map((node) => send(node, randomUUID())));
    check(
      burst.filter((r) => r.status === 200).length === 2 &&
        burst.filter((r) => r.body.error?.code === "BUDGET_REACHED").length === 2 &&
        count === 5,
      "공유 예산 5회에서 양쪽 중지",
    );
    const place = await call(c.p, "places", { query: "테스트 정류장" });
    check(place.status === 200 && place.body.items?.length === 1, "위치 조회 별도 처리");
    await db.query("UPDATE jbu_ops.control SET paused=true WHERE service='places'");
    check((await call(b.p, "places", { query: "테스트 정류장" })).status === 503, "검색만 중지");
    const rows = await db.query("SELECT * FROM jbu_ops.reservation");
    const raw = JSON.stringify(rows.rows);
    check(
      rows.rowCount === 6 &&
        ![auth.cookie, id, proxy, "test-account", "테스트 정류장", synthetic.source.text].some(
          (v) => raw.includes(v),
        ),
      "DB의 예약 개수와 식별정보 최소화",
    );
    await db.query("ALTER TABLE jbu_ops.control RENAME TO offline_control");
    check(
      (await send(c, randomUUID())).status === 503 && count === 5,
      "운영 DB 오류 시 추가 전송 없음",
    );
  } catch (error) {
    console.error(
      "두 서버 검사 중단",
      error?.message?.match(/^[가-힣A-Za-z0-9 .·,]{1,80}$/)?.[0] ?? "응답 불일치",
    );
    process.exitCode = 1;
  } finally {
    await Promise.all(workers.map(stop));
  }
}
