import { useState } from "react";
import { ArrowRight, BusFront, CalendarDays, ChevronDown, House } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Select } from "@/components/ui/fields";
import { dormCharges } from "@/domain/plans";
import { rules } from "@/config";
import type { ComparisonInput, Filtered, RentalData, TermNo } from "@/domain/types";
import { won } from "@/lib/format";
import { matchesAcademic, current } from "@/domain/decision-window";
import { type Snapshot, type Change, selectedInput } from "../compare/model";
import { draftFor, editDraft, possible, TermChoice } from "./course-editor";
import { CostPanel, previewInput } from "./cost-panel";
import { FallbackPanel, type PickDeal } from "./fallback-panel";
import { BackupPanel } from "./backup-panel";
import { DecisionDates, md } from "./timeline";
import type { View, Panel } from "./navigation";

type Props = {
  w: Snapshot;
  view: View;
  setView: (next: View) => void;
  data: RentalData | null;
  filtered: Filtered | null;
  selected: TermNo[];
  scenario: (key: string) => void;
  change: Change;
  edit: () => void;
  pick: PickDeal;
  loading: boolean;
};
const tabs = [
  ["cost", "시간표별 비용", CalendarDays],
  ["history", "미선발 대안", House],
  ["ride", "첫 수업", BusFront],
] as const;
export function DecisionPanel(props: Props) {
  const { view, w, setView } = props;
  const needs = !!Object.values(w.decisions ?? {}).some((d) => d.courses.length);
  const [shown, setShown] = useState(needs);
  const open = !!view.tab || shown;
  const tab = view.tab ?? "cost";
  return (
    <section className="card decision-panel" id="decision-panel" aria-label="결정 전에 확인할 것">
      <button
        className="decision-trigger"
        type="button"
        aria-expanded={open}
        onClick={() => {
          setShown(false);
          setView({ ...view, tab: open ? undefined : tab });
        }}
      >
        <CalendarDays />
        <span>
          <strong>결정 전에 확인할 것</strong>
          <small>
            {w.example
              ? "수강신청 전 주거 선택 예시 · 백석 예상편"
              : needs
                ? "신청 예정 수업별로 다시 비교해 보세요"
                : "시간표가 바뀐다면? · 수경재 미선발 대안 · 셔틀 예비편"}
          </small>
        </span>
        {open ? <ChevronDown /> : <ArrowRight />}
      </button>
      {open && <DecisionBody key={view.term} {...props} tab={tab} />}
    </section>
  );
}
function DecisionBody({
  w,
  view,
  tab,
  setView,
  data,
  filtered,
  change,
  scenario,
  selected,
  edit,
  pick,
  loading,
}: Props & { tab: Panel }) {
  const { term } = view;
  const idx = term - 1;
  const input = selectedInput(w);
  const draft = draftFor(w, term);
  const list = possible(w, term, draft);
  const active = list.options.find((o) => o.key === draft.choice) ?? list.options[0];
  const involved = input.plans.some((p) => p.terms[idx].kind === "dorm");
  const dorm = involved ? input.dorm?.terms[idx] : undefined;
  const waiting = dorm?.status === "pending";
  const admitted = dorm?.status === "selected" || selected.includes(term);
  const price = dorm && dormCharges(dorm, rules.terms[idx]);
  const hasDates = term === 1 && matchesAcademic(rules);
  const setDorm = (yes: boolean) =>
    scenario([...selected.filter((t) => t !== term), ...(yes ? [term] : [])].sort().join("-"));
  function move(tab: Panel) {
    setView({ ...view, tab });
  }
  const choose = (choice: string) => editDraft(change, term, (d) => (d.choice = choice));
  let preview: ComparisonInput | undefined;
  let problem = "";
  try {
    if (active?.days) preview = previewInput(input, active);
    if (preview?.dorm && draft.scholarship !== undefined)
      preview.dorm.terms[idx].scholarship = draft.scholarship;
  } catch (e) {
    problem = e instanceof Error ? e.message : "경로를 확인하세요.";
  }
  return (
    <div className="decision-body stack">
      <div className="row wrap-row">
        <TermChoice term={term} set={(term) => setView({ tab, term })} />
        {waiting && (
          <div className="segmented">
            <Toggle size="sm" pressed={admitted} onClick={() => setDorm(true)}>
              {term}학기 선발 가정
            </Toggle>
            <Toggle size="sm" pressed={!admitted} onClick={() => setDorm(false)}>
              {term}학기 미선발 가정
            </Toggle>
          </div>
        )}
      </div>
      {dorm && hasDates && (
        <>
          <div className="decision-deadline">
            <b>
              {md(current.dorm.paymentBefore)} {current.dorm.paymentBefore.slice(11, 16)} 전
            </b>
            <span>
              최초 합격자 납부 · 수강신청 {md(current.registration.start)}~
              {md(current.registration.end)}
            </span>
            {admitted && price && (
              <strong>
                {waiting ? "선발 시 " : ""}남은 입사비 {won(price.due)}
              </strong>
            )}
          </div>
          <DecisionDates entry={dorm} />
        </>
      )}
      <div className="decision-tabs" role="group" aria-label="주거 결정 도구">
        {tabs.map(([id, title, Icon]) => (
          <button key={id} type="button" onClick={() => move(id)} aria-pressed={tab === id}>
            <Icon />
            {title}
          </button>
        ))}
      </div>
      {list.conflicts.map((c) => (
        <div className="warn" key={c}>
          {c}
        </div>
      ))}
      {active && (
        <div className="decision-pick">
          {list.options.length < 4 ? (
            <div className="decision-actions">
              {list.options.map((o) => (
                <Toggle
                  key={o.key}
                  size="sm"
                  pressed={o.key === active.key}
                  onClick={() => choose(o.key)}
                >
                  {o.label} · {o.days}일
                </Toggle>
              ))}
            </div>
          ) : (
            <Select
              label="미리 볼 시간표"
              options={list.options.map((o) => [o.key, o.label + " · " + o.days + "일"])}
              value={active.key}
              onValue={choose}
            />
          )}
          <small>{list.options.length}가지 · 시간표 적용 전에는 연간 결과가 유지돼요.</small>
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
      {tab === "cost" ? (
        <CostPanel
          input={input}
          filtered={filtered}
          areas={data?.areas ?? []}
          selected={selected}
          term={term}
          draft={draft}
          options={list.options}
          active={active}
          choose={(o) => choose(o.key)}
          apply={(o) =>
            change((next) => {
              next.input.schedule = o.schedule;
              next.decisions = { ...next.decisions, [term]: { ...draft, choice: o.key } };
            })
          }
          update={(fn) => editDraft(change, term, fn)}
          next={() => move("history")}
          waiting={waiting}
          selectDorm={() => setDorm(true)}
        />
      ) : !preview ? (
        <Button variant="outline" onClick={() => move("cost")}>
          등교 가능한 시간표 설정하기
        </Button>
      ) : tab === "history" ? (
        <FallbackPanel
          input={preview}
          data={data}
          filtered={filtered}
          term={term}
          selected={selected}
          change={change}
          pick={pick}
          loading={loading}
          edit={edit}
          area={view.area}
          next={(prefer) => {
            if (waiting) setDorm(false);
            setView({ ...view, prefer, tab: "ride" });
          }}
        />
      ) : (
        <BackupPanel
          input={preview}
          areas={data?.areas ?? []}
          term={term}
          selected={selected}
          filtered={filtered}
          change={change}
          prefer={view.prefer}
        />
      )}
    </div>
  );
}
