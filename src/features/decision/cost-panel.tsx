import { useMemo, useState } from "react";
import { ArrowRight, CalendarCheck } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { CheckField, Fold, Numeric } from "@/components/ui/fields";
import { resolvePlan } from "@/domain/plans";
import { rules } from "@/config";
import { compare } from "@/domain/compare";
import {
  annualPrices,
  termPrices,
  resultFor,
  summarizeCosts,
  type CostCase,
} from "@/domain/decision-cost";
import type { CourseDraft, Timetable } from "@/domain/schedule-options";
import type { Area, ComparisonInput, Filtered, TermNo } from "@/domain/types";
import { dayRange, shortWon, won } from "@/lib/format";
import { rowName } from "../compare/model";
import { checkPassScope } from "../compare/pass-review";
import { CourseEditor } from "./course-editor";

export function previewInput(input: ComparisonInput, option: Timetable) {
  const copy = structuredClone(input);
  copy.schedule = option.schedule;
  checkPassScope(input, copy);
  return copy;
}
type Props = {
  input: ComparisonInput;
  filtered: Filtered | null;
  areas: Area[];
  selected: TermNo[];
  term: TermNo;
  draft: CourseDraft;
  options: Timetable[];
  active?: Timetable;
  choose: (o: Timetable) => void;
  apply: (o: Timetable) => void;
  update: (fn: (d: CourseDraft) => void) => void;
  next: () => void;
  waiting: boolean;
  selectDorm: () => void;
};
export function CostPanel({
  input,
  filtered,
  areas,
  selected,
  term,
  draft,
  options,
  active,
  choose,
  apply,
  update,
  next,
  waiting,
  selectDorm,
}: Props) {
  const [annual, setAnnual] = useState(
    !input.plans.some((p) => p.terms[term - 1].kind === "dorm") ||
      !input.plans.some((p) => p.terms[term - 1].kind === "home"),
  );
  const dorm = input.dorm?.terms[term - 1];
  const award = draft.scholarship ?? dorm?.scholarship ?? false;
  const [confirm, setConfirm] = useState<string>();
  const canUseDorm =
    dorm &&
    (dorm.status === "selected" || selected.includes(term)) &&
    input.plans.some((p) => p.terms[term - 1].kind === "dorm");
  const cases = useMemo(() => {
    const cache = new Map<string, Omit<CostCase, "option">>();
    return options.map((option) => {
      const key = JSON.stringify(option.schedule);
      const hit = cache.get(key);
      if (hit) return { option, ...hit };
      let quote: Omit<CostCase, "option">;
      try {
        if (!option.days) throw new Error("이번 학기에 등교하는 날이 없어요.");
        const copy = previewInput(input, option);
        if (copy.dorm) copy.dorm.terms[term - 1].scholarship = award;
        if (annual) {
          const result = resultFor(compare(copy, rules, filtered), selected);
          if (!result) throw new Error("선발 가정을 다시 선택해 주세요.");
          quote = annualPrices(result);
        } else {
          quote = { prices: termPrices(copy, rules, term, draft, selected, award) };
        }
        if (
          option.incomplete &&
          (annual || Object.values(quote.prices).includes(null)) &&
          [copy.home, ...copy.rent.choices].some(
            (r) => r?.journey?.toSchool.shuttle || r?.journey?.fromSchool.shuttle,
          )
        )
          quote.problem = "수업 시각을 채워야 셔틀 운임을 확인할 수 있어요.";
      } catch (e) {
        quote = { prices: {}, problem: e instanceof Error ? e.message : "비교 조건을 확인하세요." };
      }
      cache.set(key, quote);
      return { option, ...quote };
    });
  }, [annual, input, term, options, filtered, draft, award, selected]);
  const report = summarizeCosts(cases);
  const name = (id: string) => {
    if (!annual) return id === "home" ? "통학" : "수경재";
    const plan = input.plans.find((p) => p.id === id);
    if (!plan) return id;
    return rowName({ terms: resolvePlan(input, plan, selected) }, input, areas);
  };
  const problems = [...new Set(cases.flatMap((c) => (c.problem ? [c.problem] : [])))];
  const flip = report?.changes.find((c) => !c.tie);
  const first = cases.find((c) => c.option.key === active?.key);
  const home = first?.prices.home,
    fee = first?.prices.dorm;
  const same = active && JSON.stringify(active.schedule) === JSON.stringify(input.schedule);
  return (
    <div className="decision-layout">
      <div className="stack">
        <div className="segmented">
          <Toggle size="sm" pressed={!annual} onClick={() => setAnnual(false)}>
            {term}학기 통학·수경재
          </Toggle>
          <Toggle size="sm" pressed={annual} onClick={() => setAnnual(true)}>
            연간 전체 계획
          </Toggle>
        </div>
        {!annual && (
          <div className="fields">
            <Numeric
              label="학기 통학 고정비"
              value={draft.fixedCost}
              onValue={(v) => update((d) => (d.fixedCost = v))}
            />
            <Numeric
              label="학기 수경재 귀가비"
              value={draft.visits}
              onValue={(v) => update((d) => (d.visits = v))}
            />
          </div>
        )}
        {canUseDorm && (
          <CheckField checked={award} onCheck={(v) => update((d) => (d.scholarship = v))}>
            {term}학기 장학금 수령 가정 · 미리보기만
          </CheckField>
        )}
        {waiting && !canUseDorm && (
          <Button variant="secondary" onClick={selectDorm}>
            선발을 가정해 수경재 비용 보기
          </Button>
        )}
        <small>
          {annual
            ? "저장된 연간 고정비·귀가비와 계약 전체를 사용합니다. 2학기 기본 입사비는 추정값이에요."
            : "학기 운임·정기권·입사비와 위 두 항목만 포함해요. 없는 비용은 0을 입력하세요. 식비·방학·연간 추가 비용은 제외해요."}
        </small>
        <Fold title="확정 수업·분반 편집" open={!draft.courses.length}>
          <CourseEditor draft={draft} update={update} />
        </Fold>
      </div>
      <div className="stack">
        {first && !annual && home != null && fee != null && !first.problem && (
          <div className="decision-highlight" aria-live="polite">
            <small>
              {term}학기 · {first.option.days}일 등교 · {term === 2 ? "입사비 추정" : "입력 기준"}
            </small>
            <h3>
              {home === fee
                ? "통학과 수경재 비용이 같아요"
                : (home < fee ? "통학이 " : "수경재가 ") + won(Math.abs(home - fee)) + " 저렴해요"}
            </h3>
            {flip && (
              <p>{draft.courses[flip.index]?.label} 신청 결과에 따라 더 저렴한 쪽이 바뀌어요.</p>
            )}
          </div>
        )}
        {cases.map(({ option, prices, problem }, i) => (
          <button
            key={option.key}
            type="button"
            className="decision-option"
            aria-pressed={active?.key === option.key}
            onClick={() => choose(option)}
          >
            <span>
              <strong>
                {option.label} · {option.days}일
              </strong>
              {option.incomplete && <small>수업 시각 미확인</small>}
            </span>
            <span>
              {Object.entries(prices).map(([id, price]) => (
                <span className={report?.winners[i].includes(id) ? "accent" : ""} key={id}>
                  {name(id)} {won(price)} {report?.winners[i].includes(id) && "✓"}
                </span>
              ))}
              {!Object.keys(prices).length && <small>{problem || "비교할 계획 없음"}</small>}
            </span>
          </button>
        ))}
        {problems.map((x) => (
          <small key={x} className="warn">
            {x}
          </small>
        ))}
        {!report && (
          <small>
            같은 조건의 계획 두 개 이상과 모든 금액이 확인되면 최대 추가 지출을 계산해요. 미선발
            대안과 정기권 월도 확인하세요.
          </small>
        )}
        {report && cases.length > 1 && (
          <>
            {report.common.length > 0 && (
              <strong className="accent">
                모든 시간표에서 최저 · {report.common.map(name).join(", ")}
              </strong>
            )}
            <div className="inset substack">
              <strong>지금 결정하면 더 낼 수 있는 최대 금액</strong>
              {!report.common.length && (
                <small className="accent">
                  최대 추가 지출이 가장 적은 선택 ·{" "}
                  {report.leastRisk.map((r) => name(r.id)).join(", ")}
                </small>
              )}
              {report.worst.map((r) => (
                <div key={r.id}>
                  <div className="row wrap-row">
                    <span>{name(r.id)}</span>
                    <strong>{won(r.amount)}</strong>
                  </div>
                  {r.amount > 0 && <small>{r.example}일 때</small>}
                </div>
              ))}
              <small>각 시간표의 최저액과 비교해요. 신청 확률은 가정하지 않아요.</small>
            </div>
            {report.changes.map((c) => (
              <div key={c.index} className="substack">
                <strong>
                  {draft.courses[c.index].label} · {c.tie ? "동률 변화" : "선택 역전"}
                </strong>
                <small>
                  {c.from} ↔ {c.to} · 비용 차이 변동 {shortWon(c.impact)}
                </small>
              </div>
            ))}
          </>
        )}
        {active && active.days > 0 && (
          <>
            {confirm === active.key && !same ? (
              <div className="note substack">
                <strong>
                  {term}학기{" "}
                  {dayRange(
                    term === 1 ? active.schedule.weekdays : active.schedule.secondWeekdays!,
                  )}{" "}
                  · {active.days}일 등교
                </strong>
                <small>
                  이 학기의 요일과 수업 시각을 반영하고 다른 학기와 연간 비용 입력은 유지해요.
                  경로와 정기권을 다시 확인하세요.
                </small>
                <div className="decision-actions">
                  <Button
                    size="sm"
                    onClick={() => {
                      apply(active);
                      setConfirm(undefined);
                    }}
                  >
                    변경 적용
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setConfirm(undefined)}>
                    돌아가기
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="outline" disabled={same} onClick={() => setConfirm(active.key)}>
                <CalendarCheck />
                {same ? "적용된 시간표" : "이 시간표 적용"}
              </Button>
            )}
          </>
        )}
        <Button onClick={next}>
          미선발 대안 보기 <ArrowRight />
        </Button>
      </div>
    </div>
  );
}
