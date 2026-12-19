import { integer, nonnegative, sum } from "./amounts";
import type { Financing, Funding, LeaseLedger, RentalChoice, Share } from "./types";

type Portion = "deposit" | "rent" | "bills";

function percentage(bps: number) {
  if (integer(bps, "비율") < 0 || bps > 10000)
    throw new Error("비율은 0~100% 범위에서 정해 주세요.");
  return bps;
}

// Round each person's positive charge to won, only after multiplying.
// A large safe integer in won can exceed Number.MAX_SAFE_INTEGER in basis points.
function fraction(value: number, numerator: number, denominator: number) {
  const product = BigInt(value) * BigInt(numerator);
  return integer(Number((product + BigInt(Math.floor(denominator / 2))) / BigInt(denominator)));
}

export function myPart(value: number, share: Share | undefined, key: Portion): number;
export function myPart(value: number | null, share: Share | undefined, key: Portion): number | null;
export function myPart(value: number | null, share: Share | undefined, key: Portion) {
  nonnegative(value);
  if (!share) return value;
  if (integer(share.people, "거주 인원") < 2)
    throw new Error("함께 사는 인원은 본인을 포함해 2명 이상이에요.");
  const numerator = share.bps ? percentage(share.bps[key]) : 1;
  if (!numerator) return 0;
  if (value === null) return null;
  return fraction(value, numerator, share.bps ? 10000 : share.people);
}

export function myDeposit(room: RentalChoice) {
  return myPart(room.depositKrw, room.sharing, "deposit");
}

export function heldMonths(ledger: LeaseLedger | null) {
  return ledger?.months.filter((m) => m.coverage !== "outside").map((m) => m.ym) ?? [];
}

export function simpleInterest(
  principal: number | null,
  rateBps: number | null,
  months: number | null,
) {
  nonnegative(principal, "원금");
  if (rateBps !== null) percentage(rateBps);
  if (months !== null && (integer(months) < 0 || months > 12))
    throw new Error("보증금 적용 기간은 한 학년도 안에서 선택해 주세요.");
  if (principal === 0 || months === 0) return 0;
  if (principal === null || rateBps === null || months === null) return null;
  return fraction(principal, rateBps * months, 120000);
}

export function fundingFor(
  deposit: number,
  financing: Financing,
  ledger: LeaseLedger | null,
): Funding {
  const { loan, equityRateBps, months } = financing;
  const loanKrw = loan ? nonnegative(loan.principalKrw, "대출 원금") : 0;
  nonnegative(deposit, "보증금");
  if (loanKrw !== null && loanKrw > deposit)
    throw new Error("대출 원금이 내 보증금보다 커요. 분담 금액을 확인해 주세요.");
  const equityKrw = loanKrw === null ? null : deposit - loanKrw;
  const options = heldMonths(ledger);
  if (
    months &&
    (new Set(months).size !== months.length || months.some((m) => !options.includes(m)))
  )
    throw new Error("보증금 적용 월을 다시 확인해 주세요.");
  const applied = months === undefined ? options : options.filter((m) => months.includes(m));
  const count = applied.length || null;
  return {
    months: count === null ? null : applied,
    loanKrw,
    equityKrw,
    interestKrw: loan ? simpleInterest(loanKrw, loan.rateBps, count) : 0,
    ...(equityRateBps !== undefined
      ? { opportunityKrw: simpleInterest(equityKrw, equityRateBps, count) }
      : {}),
  };
}

// Round cumulative interest, then post differences. Monthly rounding by
// itself could make the annual amount differ from the quoted estimate.
export function interestSchedule(funding: Funding, rateBps: number | null) {
  const { months, loanKrw } = funding;
  let previous = 0;
  return months?.map((ym, i) => {
    const through = simpleInterest(loanKrw, rateBps, i + 1);
    const krw = through === null ? null : through - previous;
    previous = through ?? 0;
    return { ym, krw };
  });
}

export function cashNeeded(room: RentalChoice, ledger: LeaseLedger | null, moving: number | null) {
  const depositKrw = myDeposit(room);
  const funding = room.financing && fundingFor(depositKrw, room.financing, ledger);
  if (room.entry === "existing") return { depositKrw, funding, dueKrw: 0 };
  if (!ledger) return { depositKrw, funding, dueKrw: null };
  const first = ledger.allCharges[0];
  const dueKrw = sum([
    funding ? funding.equityKrw : depositKrw,
    first.rentKrw,
    first.billsKrw,
    nonnegative(moving),
    -Number(nonnegative(room.paidAtEntryKrw ?? 0)),
  ]);
  if (dueKrw !== null && dueKrw < 0)
    throw new Error("이미 낸 입주 금액이 입주 자금보다 커요. 대출과 중복되는지 확인해 주세요.");
  return { depositKrw, funding, dueKrw };
}
