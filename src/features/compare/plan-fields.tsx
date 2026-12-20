import { Plus, Route } from "lucide-react";
import { CheckField, Fold, Remove, Select, MonthButtons } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { terms, attendance } from "@/domain/calendar";
import { rules } from "@/config";
import type { Area, ComparisonInput, Leg, Plan, Stay } from "@/domain/types";
import {
  type Snapshot,
  type Change,
  blankLeg,
  selectedInput,
  uniqueId,
  roomLabel,
  yearMonths,
} from "./model";
import { Extras } from "./cost-fields";
import { extraPreview } from "./extra-preview";
import { passReviews, setPassMonths } from "./pass-review";
import { month } from "@/lib/format";

type LegValue = "home" | "dorm" | "unknown" | "inactive" | string;
export function LegSelect({
  leg,
  label,
  onChange,
  input,
  areas,
  inactive = false,
  fallback = false,
}: {
  leg: Leg;
  label: string;
  onChange: (leg: Leg) => void;
  input: ComparisonInput;
  areas: Area[];
  inactive?: boolean;
  fallback?: boolean;
}) {
  const options: [LegValue, string][] = [
    ["unknown", "미정"],
    ["home", "본가 통학"],
  ];
  if (!fallback) options.push(["dorm", "수경재"]);
  for (const room of input.rent.choices)
    options.push(["r:" + room.id, roomLabel(room, areas, input.rent.choices)]);
  options.push(["r:", "자취방 추가 예정"]);
  if (inactive || leg.kind === "inactive") options.push(["inactive", "거주 계획 없음"]);
  return (
    <Select
      label={label}
      value={leg.kind === "rent" ? "r:" + leg.roomId : leg.kind}
      options={options}
      onValue={(key) =>
        onChange(
          key.startsWith("r:")
            ? { kind: "rent", roomId: key.slice(2) }
            : { kind: key as Exclude<Leg["kind"], "rent"> },
        )
      }
    />
  );
}

export function CustomPlans({ w, change, areas }: { w: Snapshot; change: Change; areas: Area[] }) {
  const { input } = w;
  const active = input.plans.filter((p) => p.id.startsWith("mix/"));
  const calendar = attendance(input.schedule, rules);
  const add = () => {
    const id = uniqueId("mix");
    change((d) => d.input.plans.push({ id, terms: [blankLeg(), blankLeg()] }));
  };
  return (
    <Fold
      title={
        <>
          <Route />
          학기별로 다르게 살아요
        </>
      }
      subtitle={active.length ? active.length + "개" : undefined}
      open={!!active.length}
    >
      <p className="muted">
        두 학기에 살 곳을 따로 고를 수 있어요. 새 자취방은 다음 단계에서 추가해 주세요.
      </p>
      {active.map((p, i) => (
        <div className="inset stack" key={p.id}>
          <div className="row">
            <strong>학기별 계획 {i + 1}</strong>
            <Remove
              label={"계획 " + (i + 1) + " 삭제"}
              onClick={() =>
                change((d) => (d.input.plans = d.input.plans.filter((x) => x.id !== p.id)))
              }
            />
          </div>
          <div className="fields">
            {terms.map((t) => (
              <LegSelect
                key={t}
                input={input}
                areas={areas}
                inactive={!calendar.termDays[t - 1]}
                leg={p.terms[t - 1]}
                label={t + "학기 거주지"}
                onChange={(leg) =>
                  change((d) => {
                    const plan = d.input.plans.find((x) => x.id === p.id)!;
                    plan.terms[t - 1] = leg;
                    delete plan.passMonths;
                  })
                }
              />
            ))}
          </div>
          {p.terms.some((l, i) => l.kind === "inactive" && calendar.termDays[i] > 0) && (
            <p className="error">등교일이 있는 학기에는 거주지를 선택해 주세요.</p>
          )}
          <Fold title="이 계획에 비용 더하기">
            <Extras
              scope={"계획 " + (i + 1)}
              items={p.extras}
              preview={() => extraPreview({ ...input, plans: [p] }, areas)}
              onChange={(v) =>
                change((d) => (d.input.plans.find((x) => x.id === p.id)!.extras = v))
              }
            />
          </Fold>
        </div>
      ))}
      <Button variant="secondary" onClick={add}>
        <Plus />
        계획 추가
      </Button>
    </Fold>
  );
}

export function FallbackPicker({
  onNewRoom,
  input,
  areas,
  p,
  index,
  change,
}: {
  input: ComparisonInput;
  areas: Area[];
  p: Plan;
  index: number;
  change: Change;
  onNewRoom?: () => void;
}) {
  const leg = p.terms[index];
  if (leg.kind !== "dorm" || input.dorm?.terms[index].status === "selected") return null;
  const mix = input.plans.filter((x) => x.id.startsWith("mix/"));
  return (
    <LegSelect
      label={
        (p.id === "dorm" ? "" : "계획 " + (mix.findIndex((x) => x.id === p.id) + 1) + " · ") +
        (index + 1) +
        "학기 미선발 시 대안"
      }
      input={input}
      areas={areas}
      fallback
      inactive={attendance(input.schedule, rules).termDays[index] === 0}
      leg={leg.fallback ?? blankLeg()}
      onChange={(next) =>
        next.kind === "rent" && !next.roomId && onNewRoom
          ? onNewRoom()
          : change((w) => {
              const plan = w.input.plans.find((x) => x.id === p.id)!;
              plan.terms[index] = { kind: "dorm", fallback: next as Stay };
              delete plan.passMonths;
            })
      }
    />
  );
}

export function PassConfirmations({
  w,
  change,
  areas,
}: {
  w: Snapshot;
  change: Change;
  areas: Area[];
}) {
  const input = selectedInput(w);
  const controls = input.plans.flatMap((p, i) =>
    passReviews(input, p).map(({ key, id, actual, suggested, activeMonths, pending }) => {
      const gap = id.startsWith("gap/");
      const room = input.rent.choices.find((r) => r.id === (gap ? id.slice(4) : id));
      const label =
        id === "home"
          ? "본가"
          : roomLabel(room, areas, input.rent.choices) + (gap ? " 계약 밖" : "");
      const scenario = !pending
        ? ""
        : key
          ? key.split("-").join("·") + "학기 선발 시 · "
          : "미선발 시 · ";
      const name = "계획 " + (i + 1) + " · " + scenario + label;
      function set(value?: string[]) {
        change((d) => {
          const plan = d.input.plans.find((x) => x.id === p.id)!;
          setPassMonths(plan, key, id, value);
        });
      }
      return (
        <div className="inset substack" key={p.id + "/" + key + "/" + id}>
          <CheckField
            checked={actual !== undefined}
            onCheck={(checked) => set(checked ? suggested : undefined)}
          >
            {name} 정기권 적용 월 확인
          </CheckField>
          <small>기본 경로로 등교하는 달 · {activeMonths.map(month).join(", ") || "없음"}</small>
          {actual !== undefined ? (
            <>
              <MonthButtons
                label={name + " 정기권 이용 월"}
                months={actual}
                options={yearMonths}
                onChange={set}
              />
              {!actual.length && <small>정기권 없이 일반 운임을 적용해요.</small>}
            </>
          ) : (
            <small>일부 기간만 이용하면 적용할 월을 확인해야 해요.</small>
          )}
        </div>
      );
    }),
  );
  return controls.length ? <div className="stack">{controls}</div> : null;
}
