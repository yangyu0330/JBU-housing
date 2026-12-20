import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Fold, Select } from "@/components/ui/fields";
import { firstYm, rules } from "@/config";
import { contractWindow, history, milestones, type Milestone } from "@/domain/decision-window";
import { compare } from "@/domain/compare";
import { plusDays } from "@/domain/calendar";
import { resultFor } from "@/domain/decision-cost";
import { sourceIssue } from "@/domain/deals";
import type {
  ComparisonInput,
  Deal,
  Filtered,
  Filter,
  RentalChoice,
  RentalData,
  TermNo,
} from "@/domain/types";
import { shortWon, won } from "@/lib/format";
import { Filters, filterLabel } from "../areas/filters";
import { FallbackPicker } from "../compare/plan-fields";
import {
  type Change,
  newRoom,
  manualSource,
  presetSpan,
  roomLabel,
  rowName,
  uniqueId,
} from "../compare/model";
import { md, SourceLink } from "./timeline";

export type PickDeal = (room: RentalChoice, target?: string, updateFilter?: Filter) => void;
type Props = {
  input: ComparisonInput;
  data: RentalData | null;
  filtered: Filtered | null;
  term: TermNo;
  selected: TermNo[];
  change: Change;
  pick: PickDeal;
  next: (prefer?: string) => void;
  area?: string;
  edit: () => void;
  loading: boolean;
};
export function FallbackPanel({
  input,
  data,
  filtered,
  term,
  selected,
  change,
  pick,
  next,
  area,
  edit,
  loading,
}: Props) {
  const i = term - 1;
  const [target, setTarget] = useState("");
  const candidates = input.plans.filter((p) => p.terms[i].kind === "dorm");
  const plan = candidates.find((p) => p.id === target) ?? candidates[0];
  const dorm = input.dorm?.terms[i];
  const fixed = dorm?.status === "selected";
  const areas = data?.areas ?? [];
  const leg = plan?.terms[i];
  const alternate = leg?.kind === "dorm" ? leg.fallback : undefined;
  const room =
    alternate?.kind === "rent"
      ? input.rent.choices.find((r) => r.id === alternate.roomId)
      : undefined;
  const key = plan && !fixed ? plan.id + "@" + i : undefined;
  const variants = () => {
    if (!plan) return null;
    try {
      const result = compare(input, rules, filtered);
      const rest = selected.filter((t) => t !== term);
      return (dorm?.status === "pending" ? [true, false] : [fixed]).map((yes) => {
        const c = resultFor(
          result,
          yes && dorm?.status === "pending" ? [...rest, term].sort() : rest,
        );
        const omitted = c?.omitted.find((o) => o.id === plan.id);
        const row = c?.rows.find((r) => r.id === (omitted?.equivalentId ?? plan.id));
        const entry = row?.entries.find(
          (e) =>
            e.placeId === (yes ? "dorm" : room?.id) &&
            (yes ? e.start === rules.terms[i].start : true),
        );
        return (
          <div className="decision-quote" key={String(yes)}>
            <strong>
              {term}학기 {yes ? "선발" : "미선발"}
              {dorm?.status === "pending" ? " 가정" : ""}
            </strong>
            {row ? (
              <>
                <span>{rowName(row, input, areas)}</span>
                <b>연 {won(row.annualKrw)}</b>
                <small>
                  첫 입주 자금 {won(row.upfrontKrw)} · 반환 보증금 {won(row.refundableKrw)}
                </small>
                {entry && (
                  <small>
                    {entry.start} 입주 시 {won(entry.dueKrw)}
                  </small>
                )}
                {!!row.skipped.length && (
                  <small>제외 항목이 있어요. 연간 상세 내역을 확인하세요.</small>
                )}
              </>
            ) : (
              <small>
                {omitted?.reason === "outOfFilter"
                  ? "기존 필터 밖의 거래예요."
                  : "계획과 방의 조건을 확인하세요."}
              </small>
            )}
          </div>
        );
      });
    } catch (e) {
      return <p className="warn">{e instanceof Error ? e.message : "조건을 확인하세요."}</p>;
    }
  };
  return (
    <div className="decision-layout">
      <div className="stack">
        <h3>미선발 시 어디서 다닐까요?</h3>
        {candidates.length > 1 && (
          <Select
            label="대안을 연결할 계획"
            value={plan.id}
            options={candidates.map((p) => [p.id, rowName(p, input, areas)])}
            onValue={setTarget}
          />
        )}
        {plan && dorm ? (
          <>
            {fixed ? (
              <div className="substack">
                <p>입사 확정 상태예요. 대안을 연결하려면 실제 선발 상태를 확인하세요.</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => change((d) => (d.input.dorm!.terms[i].status = "pending"))}
                >
                  {term}학기 선발 대기로 변경
                </Button>
              </div>
            ) : (
              <FallbackPicker
                input={input}
                p={plan}
                index={i}
                change={change}
                areas={areas}
                onNewRoom={() => pick(newRoom(uniqueId("room")), key)}
              />
            )}
            {alternate?.kind === "home" && !input.home?.journey && input.home?.dailyKrw == null && (
              <Button variant="outline" onClick={edit}>
                본가 운임 입력하기
              </Button>
            )}
            {!fixed && (
              <Button variant="outline" onClick={() => pick(newRoom(uniqueId("room")), key)}>
                미선발 대안 직접 입력
              </Button>
            )}
            <div className="decision-quotes">{variants()}</div>
            {room && (
              <p className="note">
                {roomLabel(room, areas, input.rent.choices)} ·{" "}
                {room.spans.map((s) => s.start + "~" + s.end).join(", ")}. 다음 학기에 이사해도 계약
                기간 전체의 부담이 남아요.
              </p>
            )}
            <small>
              미선발 시에만 새로 계약하는 가정이에요. 이미 내야 하는 금액은 상세 수정에서 공통
              부담으로 남겨 주세요.
            </small>
            <Button size="sm" variant="outline" onClick={edit}>
              계약·공통 부담 상세 수정
            </Button>
          </>
        ) : (
          <>
            <small>수경재 계획을 추가하면 선발 결과에 따라 본가나 방을 연결할 수 있어요.</small>
            <Button variant="outline" onClick={edit}>
              거주 계획 수정
            </Button>
          </>
        )}
        {plan && dorm?.status === "pending" && (
          <small>다음 단계에서 이 계획의 미선발 가정을 확인해요.</small>
        )}
        <Button onClick={() => next(plan?.id)}>
          첫 수업과 예비편 확인 <ArrowRight />
        </Button>
      </div>
      {term === 2 ? (
        <p className="note">
          2학기 발표 전후를 비교할 자료는 미확인이에요. 1학기에서 작년 봄 계약을 볼 수 있어요.
        </p>
      ) : data ? (
        <History
          key={area ?? "all"}
          data={data}
          base={input.filter}
          filtered={filtered}
          target={key}
          pick={pick}
          area={area}
        />
      ) : (
        <p className="note">
          {loading
            ? "거래 자료를 읽고 있어요."
            : "계약 자료를 읽지 못했어요. 본가와 직접 입력한 방은 계속 사용할 수 있어요."}
        </p>
      )}
    </div>
  );
}

function History({
  data,
  base,
  filtered,
  target,
  pick,
  area,
}: {
  data: RentalData;
  base: Filter;
  filtered: Filtered | null;
  target?: string;
  pick: PickDeal;
  area?: string;
}) {
  const [filter, setFilter] = useState(base);
  const [mark, setMark] = useState<Milestone>("extra");
  const [scope, setScope] = useState("both");
  const [region, setRegion] = useState(area ?? "all");
  const [bucket, setBucket] = useState("2");
  const [limit, setLimit] = useState(6);
  const [pending, setPending] = useState<Deal>();
  const [revision, setRevision] = useState(0);
  const window = () => {
    try {
      return contractWindow(data, filter, mark, scope === "both" ? history.months : [scope]);
    } catch (e) {
      return e instanceof Error ? e.message : "기간을 확인하세요.";
    }
  };
  const records = window();
  function sync(f: Filter) {
    setFilter(f);
    setPending(undefined);
    setLimit(6);
  }
  function chooseDeal(d: Deal, mode?: "copy" | "update") {
    const room = {
      ...newRoom(uniqueId("room")),
      source: { kind: "deal" as const, snapshotId: data.snapshotId, dealId: d.id },
      areaCode: d.areaCode,
      depositKrw: d.depositKrw,
      rentKrw: d.rentKrw,
      spans: d.months ? [presetSpan(firstYm + "-01", d.months)] : [],
    };
    if (!mode && sourceIssue(room, filtered)) {
      setPending(d);
      return;
    }
    setPending(undefined);
    pick(
      mode === "copy" ? { ...room, source: manualSource(room) } : room,
      target,
      mode === "update" ? filter : undefined,
    );
  }
  function list(r: Exclude<typeof records, string>) {
    const counts = r.areas.find((a) => a.areaCode === region)?.counts ?? r.all;
    const rows = (bucket === "all" ? counts.flat() : [...counts[Number(bucket)]]).sort(
      (a, b) => a.signedOn.localeCompare(b.signedOn) || a.id.localeCompare(b.id),
    );
    const total = counts.reduce((s, c) => s + c.length, 0);
    const names = ["기준일 전", "당일", "다음 날~개강 전", "개강일부터"];
    return (
      <>
        <div className="decision-highlight" aria-live="polite">
          <small>
            2026년 {md(plusDays(r.date, 1))}~{md(plusDays(history.start, -1))} 체결
          </small>
          <h3>
            전체 {total}건 중 개강 전 {counts[2].length}건
          </h3>
          <small>현재 빈방이나 추가 합격 가능성을 보여주는 수치는 아니에요.</small>
        </div>
        <div className="decision-buckets">
          {counts.map((items, i) => (
            <Toggle
              key={i}
              size="sm"
              pressed={bucket === String(i)}
              onClick={() => {
                setBucket(String(i));
                setLimit(6);
                setPending(undefined);
              }}
            >
              {names[i]}
              <strong>{items.length}건</strong>
            </Toggle>
          ))}
        </div>
        <Select
          label="권역별 개강 전 기록 / 전체"
          value={region}
          onValue={(v) => {
            setRegion(v);
            setPending(undefined);
            setLimit(6);
          }}
          options={[
            ["all", "전체 권역"],
            ...r.areas.map(
              (a) =>
                [
                  a.areaCode,
                  a.name + " · " + a.counts[2].length + "/" + a.counts.flat().length + "건",
                ] as const,
            ),
          ]}
        />
        <div className="decision-actions">
          {r.areas
            .filter((a) => a.counts[2].length > 0)
            .map((a) => (
              <Button
                size="sm"
                key={a.areaCode}
                variant="secondary"
                onClick={() => {
                  setPending(undefined);
                  setRegion(a.areaCode);
                  setBucket("2");
                  setLimit(6);
                }}
              >
                {a.name} {a.counts[2].length}건
              </Button>
            ))}
        </div>
        {!rows.length && (
          <p>{total ? "해당 구간의 기록이 없어요." : "이 권역과 예산에 맞는 표본이 없어요."}</p>
        )}
        <div className="row wrap-row">
          <strong>
            {bucket === "all" ? "전체 기간" : names[Number(bucket)]} · {rows.length}건
          </strong>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setBucket("all");
              setPending(undefined);
            }}
          >
            전체 기간 보기
          </Button>
        </div>
        {rows.slice(0, limit).map((d) => (
          <div className="decision-deal" key={d.id}>
            <div>
              <strong>
                {data.areas.find((a) => a.areaCode === d.areaCode)?.name} · {shortWon(d.depositKrw)}{" "}
                / {shortWon(d.rentKrw)}
              </strong>
              <small>
                {d.signedOn} 체결 · {d.house} · {d.basis} {d.sqm}㎡ · {d.leaseStartYm} 시작{" "}
                {d.months ? d.months + "개월" : "기간 미상"}
              </small>
            </div>
            <Button size="sm" variant="outline" onClick={() => chooseDeal(d)}>
              {target ? "이 조건으로 대안 만들기" : "이 조건으로 방 추가"}
            </Button>
            {pending?.id === d.id && (
              <div className="substack note">
                <span>
                  원래 월세 필터 밖의 거래예요. 필터를 바꾸면 다른 저장 방이 제외될 수 있어요.
                </span>
                <Button size="sm" onClick={() => chooseDeal(d, "copy")}>
                  출처를 남기고 직접 견적으로 복사
                </Button>
                <Button size="sm" variant="outline" onClick={() => chooseDeal(d, "update")}>
                  방 저장 시 필터도 변경
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPending(undefined)}>
                  취소
                </Button>
              </div>
            )}
          </div>
        ))}
        {rows.length > limit && (
          <Button size="sm" variant="ghost" onClick={() => setLimit(limit + 10)}>
            계약 더 보기
          </Button>
        )}
        <small>
          체결일 수록 {r.from}~{r.to} · 임대 시작월 미상 {r.missing}건 제외. 발표 당일은 체결 시각이
          없어 따로 세요.
        </small>
        <SourceLink id="dorm26" />
        <SourceLink id="spring26" />
        <SourceLink id="rent" />
      </>
    );
  }
  return (
    <div className="stack">
      <h3>2026년 1학기 계약 기록</h3>
      <div className="decision-actions">
        {(Object.keys(milestones) as Milestone[]).map((m) => (
          <Toggle
            key={m}
            size="sm"
            pressed={m === mark}
            onClick={() => {
              setMark(m);
              setBucket("2");
              setPending(undefined);
              setLimit(6);
            }}
          >
            {milestones[m]} {md(history[m])}
          </Toggle>
        ))}
      </div>
      <small>{filterLabel(filter)} · 신규 계약</small>
      <div className="decision-actions">
        <strong>월세 상한</strong>
        {[40, 45, 50].map((cap) => (
          <Toggle
            key={cap}
            size="sm"
            pressed={filter.maxRentKrw === cap * 10000}
            onClick={() => {
              sync({ ...filter, maxRentKrw: cap * 10000 });
              setRevision(revision + 1);
            }}
          >
            {cap}만 원
          </Toggle>
        ))}
      </div>
      <Fold title="예산·주택·계약기간 수정">
        <Filters key={revision} filter={filter} update={sync} />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            sync(base);
            setRevision(revision + 1);
          }}
        >
          내 비교 조건으로 복원
        </Button>
      </Fold>
      <Select
        label="임대 시작월"
        value={scope}
        onValue={(v) => {
          setScope(v);
          setPending(undefined);
        }}
        options={[["both", "2026년 2~3월"], ...history.months.map((v) => [v, v] as const)]}
      />
      {typeof records === "string" ? (
        <p role="alert" className="warn">
          {records}
        </p>
      ) : (
        list(records)
      )}
    </div>
  );
}
