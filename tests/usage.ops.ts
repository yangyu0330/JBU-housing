import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, afterEach, afterAll, describe, it, expect, vi } from "vitest";
import { usagePool } from "@/server/usage-db";
import { rememberVisit, bringForward, claimDue, confirmVisit } from "@/server/ai/live-guard";
import { reserveShared } from "@/server/usage";
const user = "pseudonymous-actor";
const reserve = (id: string = randomUUID(), who = user) => reserveShared("ai", who, "draft", id);
const sql = (statement: string) => usagePool().query(statement);
beforeAll(() => {
  const db = process.env.JBU_TEST_DB ?? "";
  if (!/^postgres:\/\/postgres:[\w-]{43}@127\.0\.0\.1:\d+\/jbu_test$/.test(db))
    throw Error("test:operations 전용");
  process.env.JBU_USAGE_DB = db;
});
beforeEach(async () => {
  for (const [key, value] of Object.entries({
    HOUR: 1000,
    DAY: 1500,
    DRAFT: 10,
    WEEK: 20,
    RECHECK: 50,
    LIVE: 100,
  })) {
    vi.stubEnv("JBU_AI_" + key + "_MICRO_USD", String(value));
  }
  vi.stubEnv("JBU_AI_LIVE", "on");
  await sql("UPDATE jbu_ops.control SET paused=false,last_notice=NULL,last_blocked=NULL");
  await sql("TRUNCATE jbu_ops.reservation");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await usagePool().end();
});
describe("운영 데이터베이스", () => {
  it("접속이 경합해도 같은 계정의 같은 ID는 한 번만 선점하고, 다른 계정은 독립이다", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => reserve("repeat_example")));
    expect(results.filter((r) => !r)).toHaveLength(1);
    expect(results.filter((r) => r === "DUPLICATE_REQUEST")).toHaveLength(11);
    expect(await reserve("repeat_example", "another")).toBeNull();
    const { rows } = await sql("SELECT * FROM jbu_ops.reservation");
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain("repeat_example");
  });
  it("고비용 판독과 Live는 별도 한도를 적용한다", async () => {
    const call = (kind: "live" | "recheck") => reserveShared("ai", user, kind, randomUUID());
    for (let i = 0; i < 3; i++) expect(await call("live")).toBeNull();
    expect(await call("live")).toBe("RATE_LIMITED");
    for (let i = 0; i < 4; i++) expect(await call("recheck")).toBeNull();
    expect(await call("recheck")).toBe("RATE_LIMITED");
    const {
      rows: [{ total }],
    } = await sql("SELECT sum(micro_usd) total FROM jbu_ops.reservation");
    expect(Number(total)).toBe(500);
  });
  it("사용자 제한은 세션 갱신과 재접속으로 초기화되지 않는다", async () => {
    for (let i = 0; i < 12; i++) expect(await reserve()).toBeNull();
    expect(await reserve()).toBe("RATE_LIMITED");
    expect(await reserve(undefined, "new")).toBeNull();
    await sql("UPDATE jbu_ops.reservation SET created_at=created_at-interval '61 seconds'");
    expect(await reserve()).toBeNull();
  });
  it("예약 한도에 맞춰 동시 호출을 제한하고 1시간, 24시간과 경보를 구분한다", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("JBU_AI_DRAFT_MICRO_USD", "200");
    const calls = await Promise.all(
      Array.from({ length: 8 }, (_, i) => reserve(undefined, "user" + i)),
    );
    expect(calls.filter((x) => x === null)).toHaveLength(5);
    expect(calls.filter((x) => x === "BUDGET_REACHED")).toHaveLength(3);
    expect(warning.mock.calls.map(([msg]) => JSON.parse(msg).blocked)).toEqual([false, true]);
    await sql("UPDATE jbu_ops.reservation SET created_at=created_at-interval '61 minutes'");
    expect(await reserve()).toBeNull();
    expect(await reserve()).toBeNull();
    expect(await reserve()).toBe("BUDGET_REACHED");
    await sql("UPDATE jbu_ops.reservation SET created_at=created_at-interval '25 hours'");
    expect(await reserve()).toBeNull();
    expect((await sql("SELECT * FROM jbu_ops.reservation")).rowCount).toBe(1);
  });
  it("비상 중지와 재개는 제공자별로 적용되며 예산 설정 오류도 차단한다", async () => {
    await sql("UPDATE jbu_ops.control SET paused=true WHERE service='ai'");
    expect(await reserve()).toBe("UNAVAILABLE");
    expect(await reserveShared("places", user, "lookup", randomUUID())).toBeNull();
    await sql("UPDATE jbu_ops.control SET paused=false WHERE service='ai'");
    expect(await reserve()).toBeNull();
    vi.stubEnv("JBU_AI_DAY_MICRO_USD", "0");
    expect(await reserve()).toBe("NOT_CONFIGURED");
  });
  it("서버가 사라져도 종료 대기열은 남고 두 작업자 중 한 곳에서만 처리한다", async () => {
    const row = { provider_id: "mock_provider", subject: user, request_id: "hash_of_request" };
    await rememberVisit(row, 180000);
    expect(await claimDue()).toEqual([]);
    await bringForward("other", row.request_id, false);
    expect(await claimDue()).toEqual([]);
    await bringForward(user, row.request_id, false);
    expect((await Promise.all([claimDue(), claimDue()])).flat()).toEqual([row]);
    expect(await claimDue()).toEqual([]);
    await sql("UPDATE jbu_ops.live_guard SET retry_at=statement_timestamp()-interval '1 second'");
    expect(await claimDue()).toEqual([row]);
    await confirmVisit(row);
    expect((await sql("SELECT * FROM jbu_ops.live_guard")).rowCount).toBe(0);
    await rememberVisit(row, 0);
    await sql("UPDATE jbu_ops.live_guard SET deadline=statement_timestamp()-interval '7 minutes'");
    const alert = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await claimDue()).toEqual([]);
    expect(alert).toHaveBeenCalledExactlyOnceWith(
      '{"event":"jbu.live.unconfirmed_expired","count":1}',
    );
  });
  it("저장 실패 후에는 선점을 허용하지 않고 롤백한다", async () => {
    const fault = vi.spyOn(console, "error").mockImplementation(() => {});
    await sql("ALTER TABLE jbu_ops.reservation RENAME TO offline_reservation");
    try {
      expect(await reserve()).toBe("UNAVAILABLE");
    } finally {
      await sql("ALTER TABLE jbu_ops.offline_reservation RENAME TO reservation");
    }
    expect(fault).toHaveBeenCalledExactlyOnceWith('{"event":"jbu.usage.unavailable"}');
    expect(await reserve()).toBeNull();
  });
});
