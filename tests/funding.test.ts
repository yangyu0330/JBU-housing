import { expect, it } from "vitest";
import { demoInput, firstYm } from "@/config";
import { buildLeaseLedger } from "@/domain/lease";
import { cashNeeded, fundingFor, interestSchedule, myPart, simpleInterest } from "@/domain/funding";
import { sum } from "@/domain/amounts";
import { front, row, run, split } from "./support";

it("H01 계약가는 보존하고 월세·관리비·보증금만 분담한다", () => {
  const input = demoInput();
  const room = input.rent.choices[0];
  room.sharing = { people: 2 };
  const result = run(input).base;
  const rental = result.rows.find((r) => r.id === front)!;
  expect(rental.annualKrw).toBe(3600000);
  expect(rental.refundableKrw).toBe(1000000);
  expect(rental.upfrontKrw).toBe(1465000);
  expect(room.rentKrw).toBe(450000);
  expect(result.ledgers[front].front?.standardRentKrw).toBe(225000);
  expect(result.rentCapsKrw[front]).toBe(Math.floor((2420000 - 480000 - 420000) / 12));
  room.sharing.bps = { deposit: 2500, rent: 6000, bills: 0 };
  input.rent.monthlyBillsKrw = null;
  expect(row(input, front)).toMatchObject({
    annualKrw: 3660000,
    upfrontKrw: 970000,
    refundableKrw: 500000,
  });
  expect(myPart(10, { people: 3 }, "rent")).toBe(3);
  expect(myPart(11, { people: 2 }, "rent")).toBe(6);
  expect(() => myPart(2, { people: 1 }, "rent")).toThrow();
  expect(() =>
    myPart(2, { people: 2, bps: { deposit: 0, rent: 10001, bills: 0 } }, "rent"),
  ).toThrow();
});

it("H01 청구 예외·공통 부담·잔여 회차에 내 몫을 한 번만 반영한다", () => {
  const input = demoInput(),
    room = input.rent.choices[0];
  room.sharing = { people: 2 };
  room.edits = [
    { ym: "2027-03", rent: 100000, bills: 0 },
    { ym: "2028-03", rent: 0 },
  ];
  room.spans[0].end = "2028-04-30";
  room.source = { kind: "manual" };
  input.common = [{ label: "공통 청구", roomId: "front", ym: "2027-03", krw: 50000 }];
  expect(row(input, front)).toMatchObject({
    annualKrw: 3335000,
    upfrontKrw: 1250000,
    remainingRentKrw: 225000,
    remainingBillsKrw: 80000,
  });
  input.common[0].krw = 100000;
  expect(() => run(input)).toThrow("공통 부담");
});

it("H02 자기자본과 대출을 나누고 이자만 현금에서 지출한다", () => {
  const input = demoInput(),
    room = input.rent.choices[0];
  room.sharing = { people: 2 };
  room.financing = { loan: { principalKrw: 600000, rateBps: 400 }, equityRateBps: 300 };
  const rental = row(input, front);
  expect(rental.annualKrw).toBe(3624000);
  expect(rental.upfrontKrw).toBe(865000);
  expect(rental.entries[0].funding).toMatchObject({
    loanKrw: 600000,
    equityKrw: 400000,
    interestKrw: 24000,
    opportunityKrw: 12000,
  });
  expect(rental.lines.filter((l) => l.item === "interest")).toEqual([
    { item: "interest", roomId: "front", krw: 24000 },
  ]);
  expect(sum([...rental.timing.termsKrw, rental.timing.otherKrw])).toBe(rental.annualKrw);
  room.entry = "existing";
  expect(row(input, front)).toMatchObject({
    annualKrw: 3424000,
    upfrontKrw: 0,
    refundableKrw: 1000000,
  });
});

it("H02 미정, 무이자, 초과 대출, 기납부 중복을 구별한다", () => {
  const input = demoInput(),
    room = input.rent.choices[0];
  room.financing = { loan: { principalKrw: null, rateBps: null } };
  expect(row(input, front)).toMatchObject({ annualKrw: null, upfrontKrw: null });
  expect(run(input).base.cheapestIds).toEqual(["dorm"]);
  room.financing.loan = { principalKrw: 1200000, rateBps: null };
  expect(row(input, front)).toMatchObject({ annualKrw: null, upfrontKrw: 1530000 });
  room.financing.loan.rateBps = 0;
  room.financing.equityRateBps = null;
  expect(row(input, front).annualKrw).toBe(6780000);
  expect(row(input, front).entries[0].funding?.opportunityKrw).toBeNull();
  room.sharing = { people: 2 };
  expect(() => run(input)).toThrow("대출 원금");
  room.financing.loan.principalKrw = 1000000;
  room.paidAtEntryKrw = 465001;
  expect(() => run(input)).toThrow("입주 자금");
});

it("H02 계약 공백은 빼고 면제 월은 포함한다. 누적 반올림으로 원 단위가 일치한다", () => {
  const room = split();
  const ledger = buildLeaseLedger(room, firstYm, [], null);
  const f = { loan: { principalKrw: 1000001, rateBps: 325 }, equityRateBps: 250 };
  room.financing = f;
  const { funding } = cashNeeded(room, ledger, 0);
  expect(funding?.months).toHaveLength(9);
  expect(funding?.months).toContain("2027-08");
  expect(funding?.interestKrw).toBe(24375);
  expect(funding?.opportunityKrw).toBe(18750);
  expect(sum(interestSchedule(funding!, 325)!.map((p) => p.krw))).toBe(24375);
  expect(fundingFor(room.depositKrw, { ...f, months: ["2027-04"] }, ledger).interestKrw).toBe(2708);
  expect(fundingFor(room.depositKrw, { ...f, months: [] }, ledger).interestKrw).toBeNull();
  expect(() => fundingFor(room.depositKrw, { ...f, months: ["2027-07"] }, ledger)).toThrow();
  expect(() =>
    fundingFor(room.depositKrw, { ...f, months: ["2027-04", "2027-04"] }, ledger),
  ).toThrow();
  expect(simpleInterest(Number.MAX_SAFE_INTEGER, 10000, 12)).toBe(Number.MAX_SAFE_INTEGER);
  expect(() => simpleInterest(1000000, -1, 12)).toThrow();
});
