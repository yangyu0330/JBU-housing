import { integer, sum } from "./amounts";
import { terms } from "./calendar";
import { extraLine } from "./plans";
import type { Extra, Line, Rules, TermNo, Timing } from "./types";

type Part = { term?: TermNo; krw: number | null };

// Every amount is posted once. A dated charge belongs to its billing month,
// never prorated by attendance. Undated and vacation costs stay separate.
export function costBook(rules: Rules) {
  const lines: Line[] = [];
  const amounts: (number | null)[][] = [[], [], []];

  function termOf(ym: string) {
    return terms.find((t) => {
      const { start, end } = rules.terms[t - 1];
      return start.slice(0, 7) <= ym && ym <= end.slice(0, 7);
    });
  }

  function post(line: Line, term?: TermNo) {
    lines.push(line);
    amounts[term ?? 0].push(line.krw);
  }

  function split(line: Omit<Line, "krw">, parts: Part[]) {
    lines.push({ ...line, krw: sum(parts.map((p) => p.krw)) });
    for (const p of parts) amounts[p.term ?? 0].push(p.krw);
  }

  function monthly(line: Line, months: string[] | undefined, sign = 1) {
    if (!months) return post(line);
    const krw = line.unitKrw == null ? null : sign * line.unitKrw;
    split(
      line,
      [...new Set(months)].map((ym) => ({ term: termOf(ym), krw })),
    );
  }

  function extra(item: Extra, days: number[], active: readonly TermNo[], roomId?: string) {
    const line = {
      ...extraLine(item, days[0] + days[1], active.length),
      frequency: item.frequency,
      ...(roomId ? { roomId } : {}),
    };
    const sign = item.kind === "saving" ? -1 : 1;
    if (item.frequency === "month") return monthly(line, item.months, sign);
    if (item.frequency === "once" || item.frequency === "manual") return post(line);
    split(
      line,
      terms.map((term) => {
        const n = item.frequency === "schoolDay" ? days[term - 1] : Number(active.includes(term));
        return {
          term,
          krw: n === 0 ? 0 : item.unitKrw === null ? null : integer(sign * n * item.unitKrw),
        };
      }),
    );
  }

  function timing(): Timing {
    return { termsKrw: [sum(amounts[1]), sum(amounts[2])], otherKrw: sum(amounts[0]) };
  }
  return { lines, termOf, post, split, monthly, extra, timing };
}
export type CostBook = ReturnType<typeof costBook>;
