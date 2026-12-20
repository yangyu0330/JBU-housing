import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));
const parts = (value: number) => value.toLocaleString("ko-KR", { maximumFractionDigits: 4 });
export const won = (krw: number | null) => (krw === null ? "미정" : parts(krw) + "원");
export function shortWon(krw: number | null) {
  if (krw === null) return "미정";
  return Math.abs(krw) < 10000 ? won(krw) : parts(krw / 10000) + "만 원";
}
export function spokenWon(krw: number) {
  if (krw === 0) return "0원";
  const man = Math.trunc(krw / 10000);
  const rest = krw % 10000;
  const remainder = rest === 0 ? "" : rest % 1000 === 0 ? rest / 1000 + "천" : parts(rest);
  return (
    [man ? parts(man) + "만" : "", remainder].filter(Boolean).join(" ") +
    (rest % 1000 === 0 ? " 원" : "원")
  );
}
export function duration(minutes: number | null) {
  if (minutes === null) return "미확인";
  if (minutes < 60) return minutes + "분";
  return Math.floor(minutes / 60) + "시간" + (minutes % 60 ? " " + (minutes % 60) + "분" : "");
}
export function month(ym: string) {
  return Number(ym.slice(5, 7)) + "월";
}
export function dateLabel(day: string) {
  return month(day) + " " + Number(day.slice(-2)) + "일";
}
export const dayLabels = ["월", "화", "수", "목", "금", "토", "일"];
export function dayRange(days: number[]) {
  const list = [...days].sort((a, b) => a - b);
  if (!list.length) return "정기 등교 없음";
  if (list.length > 2 && list.at(-1)! - list[0] === list.length - 1)
    return dayLabels[list[0] - 1] + "~" + dayLabels[list.at(-1)! - 1];
  return list.map((n) => dayLabels[n - 1]).join("·");
}
export function particle(name: string, withFinal = "이", withoutFinal = "가") {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  const final = (code >= 0 && code <= 11171 && code % 28 !== 0) || /[013678]$/.test(name);
  return name + (final ? withFinal : withoutFinal);
}
