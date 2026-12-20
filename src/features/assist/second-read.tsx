import { Button } from "@/components/ui/button";
import { timeOf } from "@/domain/student-week";
import type { WeekBlock } from "@/lib/ai";
import { dayLabels } from "@/lib/format";

export function normalTimes(blocks: WeekBlock[]) {
  return blocks.map((b) => (b.endMin === 1440 ? { ...b, endMin: 0, nextDay: true } : b));
}
function label(b: WeekBlock) {
  const kind = { unknown: "종류 미정", class: "수업", shift: "근로", other: "기타" }[b.kind];
  return [
    b.weekday ? dayLabels[b.weekday - 1] : "요일 미정",
    kind,
    (b.startMin === null ? "?" : timeOf(b.startMin)) +
      "~" +
      (b.nextDay === null ? "날짜 미정 " : b.nextDay ? "다음 날 " : "") +
      (b.endMin === null ? "?" : timeOf(b.endMin)),
  ].join(" ");
}
// Compare the actual choices, including duplicate rows. Quoted fragments may differ.
export function diffRows(rows: WeekBlock[], other: WeekBlock[]) {
  const remaining = other.map(label);
  const onlyHere = rows.map(label).filter((row) => {
    const at = remaining.indexOf(row);
    if (at < 0) return true;
    remaining.splice(at, 1);
    return false;
  });
  return { onlyHere, onlyThere: remaining };
}

export function SecondRead({
  current,
  check,
  choose,
}: {
  current: WeekBlock[];
  check: { blocks: WeekBlock[]; unclear: boolean };
  choose: (replace: boolean) => void;
}) {
  const { onlyHere, onlyThere } = diffRows(current, check.blocks);
  const matches = !onlyHere.length && !onlyThere.length;
  return (
    <section className="ai-review substack" aria-label="시간표 대조">
      <strong role="status">
        {matches ? "두 결과의 일정이 같아요" : "다르게 읽은 일정이 있어요"}
      </strong>
      {matches ? (
        <small>
          요일·종류·시작과 종료가 같아요. 빠진 수업이나 잘못 읽은 시각이 없는지 원본과 확인해
          주세요.
        </small>
      ) : (
        <>
          <small>일치한 일정은 생략했어요. 아래에서 고친 내용도 현재 일정에 들어가요.</small>
          {(
            [
              ["현재 일정에만 있어요", onlyHere],
              ["Astra에만 있어요", onlyThere],
            ] as const
          ).map(
            ([title, rows]) =>
              rows.length > 0 && (
                <div key={title}>
                  <b>{title}</b>
                  {rows.map((x, i) => (
                    <div key={i}>{x}</div>
                  ))}
                </div>
              ),
          )}
        </>
      )}
      {check.unclear && (
        <p className="warn">Astra가 읽기 어려웠던 곳이 있어요. 사진을 보고 직접 고쳐 주세요.</p>
      )}
      {!matches && (
        <div className="ai-two">
          <Button variant="outline" onClick={() => choose(false)}>
            현재 일정 유지
          </Button>
          <Button variant="outline" onClick={() => choose(true)}>
            Astra 결과로 교체
          </Button>
        </div>
      )}
    </section>
  );
}
