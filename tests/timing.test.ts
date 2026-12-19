import { expect, it } from "vitest";
import { compareMonths, monthSample } from "@/domain/contract-timing";
import index from "@/config/rent-index-202611.json";
import { filtered } from "./support";

it("H06 덕양구 월세지수의 2~3월 변동률은 반올림 전에 계산", () => {
  const result = compareMonths(index.from, index.values["41281"], 2, 3);
  expect(result.periods).toHaveLength(5);
  expect(result.up).toBe(4);
  expect(result.down).toBe(1);
  expect(result.median).toBeCloseTo(0.09001148211709165, 10);
  expect(result.periods[0].start).toBe("2022-02");
  expect(result.periods.at(-1)?.end).toBe("2026-03");
});
it("H06 연도 경계, 불완전 기간, 누락, 동률, 같은 달 방지", () => {
  const result = compareMonths(index.from, index.values["41285"], 12, 2);
  expect(result.periods).toHaveLength(5);
  expect(result.periods[0]).toMatchObject({ start: "2021-12", end: "2022-02" });
  expect(compareMonths(index.from, index.values["41630"], 11, 12).periods).toHaveLength(4);
  expect(compareMonths("2025-01", [1, null, 3], 1, 2).median).toBeNull();
  expect(compareMonths("2025-01", [2, 2], 1, 2)).toMatchObject({ median: 0, up: 0, down: 0 });
  expect(() => compareMonths("2025-01", [2, 2], 1, 1)).toThrow();
  expect(() => compareMonths("2025-01", [2, 2], 0, 1)).toThrow();
});
it("H06 학교 앞 계약 체결월과 임대 시작월을 섞지 않는다", () => {
  const rows = filtered.deals.filter((d) => d.areaCode === "campus_front");
  expect(monthSample(rows, "signedOn", 2)).toMatchObject({ count: 8, median: 450000 });
  expect(monthSample(rows, "leaseStartYm", 2)).toMatchObject({ count: 10, median: 450000 });
  expect(monthSample([{ ...rows[0], leaseStartYm: null }], "leaseStartYm", 2).median).toBeNull();
  expect(monthSample([], "signedOn", 2).median).toBeNull();
});
