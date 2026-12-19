import { useState, useEffect } from "react";
import { CalendarDays, ExternalLink } from "lucide-react";
import { Fold, Select } from "@/components/ui/fields";
import { rules } from "@/config";
import { matchesAcademic, notices, current, timeline } from "@/domain/decision-window";
import { dormCharges } from "@/domain/plans";
import type { DormTerm } from "@/domain/types";
import { won } from "@/lib/format";

const { dorm, registration, calendar } = current;
export const md = (s: string) => Number(s.slice(5, 7)) + "/" + Number(s.slice(8, 10));
const stamp = (s: string) => md(s) + " " + s.slice(11, 16);
export function SourceLink({ id }: { id: keyof typeof notices.sources }) {
  const s = notices.sources[id];
  return (
    <a className="text-link" target="_blank" rel="noreferrer" href={s.url}>
      {s.title} <ExternalLink aria-hidden="true" />
    </a>
  );
}
export function DecisionDates({ entry }: { entry: DormTerm }) {
  const [now, setNow] = useState<number>();
  const [kind, setKind] = useState("unknown");
  useEffect(() => {
    let next: ReturnType<typeof setTimeout>;
    function sync() {
      const time = Date.now();
      setNow(time);
      clearTimeout(next);
      // Notice deadlines and Korean midnight fall on the minute boundary.
      next = setTimeout(sync, 60000 - (time % 60000));
    }
    next = setTimeout(sync, 0);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearTimeout(next);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  if (!matchesAcademic(rules))
    return <p className="warn">학사일정과 모집 공지를 다시 확인해 주세요.</p>;
  const point = now ? timeline(now) : null;
  const due =
    (entry.paidAtEntryKrw ?? 0) > (entry.feeKrw ?? dorm.feeKrw)
      ? null
      : dormCharges(entry, rules.terms[0]).due;
  const submitted = entry.status === "selected";
  const phase = point?.phase;
  const action =
    entry.status === "excluded"
      ? "미선발 대안을 확인하세요."
      : submitted
        ? kind === "extra"
          ? "추가 합격자는 개별 납부 기한을 확인하세요."
          : due === 0
            ? "입사비 납부 완료"
            : kind === "unknown"
              ? "최초·추가 합격에 따라 기한이 달라요."
              : phase === "pay"
                ? "최초 합격자 납부 기간이에요."
                : phase === "before" || phase === "apply" || phase === "result"
                  ? "최초 발표 후 납부 일정을 확인하세요."
                  : "최초 납부 마감 후예요. 실제 납부 내역을 확인하세요."
        : phase === "before"
          ? "신청 시작 전이에요."
          : phase === "apply"
            ? "신청 마감 전이에요."
            : phase === "result"
              ? "최초 발표를 기다리는 기간이에요."
              : phase === "pay"
                ? "최초 선발 결과를 확인하세요."
                : "추가 선발은 공석이 있을 때만 진행돼요.";
  return (
    <Fold
      title={
        <>
          <CalendarDays />
          2027년 1학기 수경재 · 재학생 일정
        </>
      }
      subtitle={
        point
          ? point.days > 0
            ? "개강까지 " + point.days + "일"
            : point.days === 0
              ? "오늘 개강"
              : "개강 후"
          : undefined
      }
    >
      <div className="decision-dates">
        {[
          [md(dorm.applyFrom) + "~" + stamp(dorm.applyBefore) + " 전", "신청"],
          [stamp(dorm.resultsFrom) + " 이후", "최초 발표"],
          [stamp(dorm.paymentBefore) + " 전", "최초 합격자 납부 · 미납 시 자동 탈락"],
          [md(registration.start) + "~" + md(registration.end), "수강신청 · 학년별 시각 별도 확인"],
          [md(dorm.vacancyReviewFrom) + " 이후", "공석 발생 시 추가 선발"],
          [dorm.moveIn.map(md).join("~"), "입사"],
          [calendar.correction.map(md).join("~"), md(calendar.classStart) + " 개강 · 수강 정정"],
        ].map(([d, text]) => (
          <div key={text}>
            <strong>{d}</strong>
            <span>{text}</span>
          </div>
        ))}
      </div>
      {submitted && (
        <Select
          label="합격 구분"
          value={kind}
          onValue={setKind}
          options={[
            ["unknown", "미확인"],
            ["first", "최초 합격"],
            ["extra", "추가 합격"],
          ]}
        />
      )}
      {point && (
        <p className="note">
          {point.today} 한국 기준 · {action} {submitted && due !== 0 && "남은 입사비 " + won(due)}
        </p>
      )}
      <small>
        공지는 입사비 {won(dorm.feeKrw)} 기준입니다. 만기 퇴사 및 결격사유가 없을 때 장학금{" "}
        {won(dorm.conditionalAwardKrw)}을 가정할 수 있어요. 식비·방학 별도, 이번 학기 환불액 미확인.
      </small>
      <small>자료 확인 {notices.checkedOn} · 한국 시각</small>
      <SourceLink id="dorm27" />
      <SourceLink id="winter26" />
      <SourceLink id="spring27" />
    </Fold>
  );
}
