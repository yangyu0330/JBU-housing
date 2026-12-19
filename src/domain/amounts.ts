export function integer(value: number, label = "금액") {
  if (!Number.isSafeInteger(value)) throw new Error(label + "의 범위를 확인해 주세요.");
  return value;
}
export function nonnegative(value: number | null, label = "금액") {
  if (value !== null && integer(value, label) < 0)
    throw new Error(label + "에 음수를 넣을 수 없어요.");
  return value;
}
export function sum(items: (number | null)[]) {
  let total = 0;
  for (const value of items) {
    if (value === null) return null;
    total = integer(total + integer(value));
  }
  return total;
}
export function parseNumber(
  text: string,
  unit:
    "won" | "man" | "min" | "sqm" | "count" | "months" | "percent" | "hours" | "weeks" | "people",
) {
  const raw = text.trim();
  if (!raw) return null;
  if (unit === "percent" || unit === "hours") {
    if (!/^\d+(\.\d{1,2})?$/.test(raw))
      throw new Error("0 이상, 소수 둘째 자리까지 입력해 주세요.");
    const [whole, fraction = ""] = raw.split(".");
    const scaled = integer(Number(whole + fraction.padEnd(2, "0")));
    if (unit === "percent" && scaled > 10000) throw new Error("0~100%로 입력해 주세요.");
    if (unit === "hours" && scaled > 16800) throw new Error("한 주는 168시간이에요.");
    return scaled;
  }
  if (unit === "sqm") {
    if (!/^\d+(\.\d+)?$/.test(raw) || !Number.isFinite(Number(raw)))
      throw new Error("면적을 확인해 주세요.");
    return Number(raw);
  }
  if (unit === "man") {
    if (!/^\d+(\.\d{1,4})?$/.test(raw))
      throw new Error("0 이상, 소수 넷째 자리까지 입력해 주세요.");
    const [whole, fraction = ""] = raw.split(".");
    return integer(Number(whole + fraction.padEnd(4, "0")));
  }
  if (!/^\d+$/.test(raw)) throw new Error("0 이상의 정수를 입력해 주세요.");
  const n = integer(Number(raw));
  if (unit === "weeks" && (n < 1 || n > 52)) throw new Error("1~52주로 입력해 주세요.");
  if (unit === "min" && n > 1440) throw new Error("0~1,440분으로 입력해 주세요.");
  if ((unit === "count" || unit === "months") && n < 1)
    throw new Error("1 이상으로 입력해 주세요.");
  return n;
}
