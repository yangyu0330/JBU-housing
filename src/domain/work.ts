import { integer, nonnegative } from "./amounts";
import type { CostRow } from "./types";

export type WorkInput = {
  wageKrw: number | null;
  weeks: number | null;
  weeklyHundredths: number | null;
};

type Basis = Pick<CostRow, "annualKrw" | "annualMin">;
export function workBudget(from: Basis, to: Basis, input: WorkInput) {
  const { wageKrw, weeks, weeklyHundredths } = input;
  if (wageKrw !== null && integer(wageKrw) <= 0)
    throw new Error("실수령 시급은 1원 이상이어야 해요.");
  if (weeks !== null && (integer(weeks) < 1 || weeks > 52))
    throw new Error("일할 주 수를 확인해 주세요.");
  if (weeklyHundredths !== null && (integer(weeklyHundredths) < 0 || weeklyHundredths > 16800))
    throw new Error("가능한 근무 시간을 확인해 주세요.");
  const delta =
    to.annualKrw === null || from.annualKrw === null
      ? null
      : integer(to.annualKrw - from.annualKrw);
  const savedMin =
    from.annualMin === null || to.annualMin === null
      ? null
      : integer(from.annualMin - to.annualMin);
  const gap = delta === null ? null : Math.max(0, delta);
  const hours = gap === 0 ? 0 : gap === null || wageKrw === null ? null : gap / wageKrw;
  const minRequired =
    gap === 0
      ? 0
      : gap === null || wageKrw === null
        ? null
        : integer(Number((BigInt(gap) * 60n + BigInt(wageKrw) - 1n) / BigInt(wageKrw)));
  const income =
    wageKrw === null || weeks === null || weeklyHundredths === null
      ? null
      : integer(Number((BigInt(wageKrw) * BigInt(weeks) * BigInt(weeklyHundredths)) / 100n));
  return {
    delta,
    savedMin,
    hours,
    minRequired,
    weeklyHours: hours === null || weeks === null ? null : hours / weeks,
    extraMin:
      minRequired === null || savedMin === null
        ? null
        : integer(Math.max(0, minRequired - Math.max(0, savedMin))),
    incomeKrw: income,
    uncoveredKrw:
      gap === 0
        ? 0
        : gap === null || income === null
          ? null
          : nonnegative(Math.max(0, gap - income)),
  };
}
