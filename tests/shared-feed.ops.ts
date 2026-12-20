import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { sharedFeed } from "@/server/shared-feed";
import { usagePool } from "@/server/usage-db";
import { PublicResponseError } from "@/server/public-source";

const source = {
  name: "school-fixture",
  schema: z.object({ checkedAt: z.iso.datetime(), count: z.int().nonnegative() }),
};
const sample = (now: number, count = 4) => ({ checkedAt: new Date(now).toISOString(), count });
const policy = { interval: 60000, maxAge: 300000, retry: 3600000 };
const sql = (text: string) => usagePool().query(text);
beforeAll(() => {
  const db = process.env.JBU_TEST_DB ?? "";
  if (!/^postgres:\/\/postgres:[\w-]{43}@127\.0\.0\.1:\d+\/jbu_test$/.test(db))
    throw Error("test:operations 전용");
  process.env.JBU_USAGE_DB = db;
});
beforeEach(async () => {
  await sql("TRUNCATE jbu_ops.feed");
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await usagePool().end();
});
describe("공용 자료 수집과 장애 복구", () => {
  it("한 서버만 자료를 갱신하고 검증된 필드만 저장한다", async () => {
    const collect = vi.fn(async (now: number) => ({ ...sample(now), notAllowed: "not-persisted" }));
    const read = () => sharedFeed(source, { ...policy, collect });
    const result = await Promise.all(Array.from({ length: 6 }, read));
    expect(collect).toHaveBeenCalledOnce();
    expect(result.some((x) => x?.count === 4 && !x.stale)).toBe(true);
    expect(await read()).toMatchObject({ count: 4, stale: false });
    const {
      rows: [record],
    } = await sql("SELECT * FROM jbu_ops.feed");
    expect(record.lease_id).toBeNull();
    expect(record.succeeded_at).toBeInstanceOf(Date);
    expect(record.snapshot).not.toHaveProperty("notAllowed");
  });
  it("수집 지연은 다른 서버를 막지 않고 임차 시간이 지난 응답은 새 자료를 덮지 않는다", async () => {
    const started = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    const pending = sharedFeed(source, {
      ...policy,
      collect: async (now) => {
        started.resolve();
        await gate.promise;
        return sample(now, 1);
      },
    });
    await started.promise;
    const other = vi.fn(async (now: number) => sample(now, 9));
    expect(await sharedFeed(source, { ...policy, collect: other })).toBeNull();
    expect(other).not.toHaveBeenCalled();
    await sql("UPDATE jbu_ops.feed SET lease_until=clock_timestamp()-interval '1 second'");
    const next = await sharedFeed(source, { ...policy, collect: other });
    expect(next?.count).toBe(9);
    gate.resolve();
    expect(await pending).toBeNull();
    expect(await sharedFeed(source, { ...policy, collect: other })).toEqual(next);
    expect(other).toHaveBeenCalledOnce();
  });
  it("마지막 성공·실패와 서버의 재시도 지시를 공유하고 만료 후에는 숨긴다", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const read = () =>
      sharedFeed(source, { ...policy, collect: async (now) => sample(now - 90000) });
    await read();
    const fail = vi.fn(async () => {
      throw new PublicResponseError(429, "7200");
    });
    const stale = await sharedFeed(source, { ...policy, collect: fail });
    expect(stale).toMatchObject({ stale: true, count: 4 });
    expect(await read()).toEqual(stale);
    expect(fail).toHaveBeenCalledOnce();
    const {
      rows: [record],
    } = await sql("SELECT * FROM jbu_ops.feed");
    expect(record.succeeded_at).toBeInstanceOf(Date);
    expect(record.failed_at).toBeInstanceOf(Date);
    expect(record.retry_at.getTime() - Date.now()).toBeGreaterThan(7100000);
    expect(warn).toHaveBeenCalledOnce();
    await sql(
      `UPDATE jbu_ops.feed SET snapshot=jsonb_set(snapshot,'{checkedAt}','"2020-01-01T00:00:00.000Z"')`,
    );
    expect(await read()).toBeNull();
  });
});
