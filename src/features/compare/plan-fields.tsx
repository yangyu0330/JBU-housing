import { Plus, Route } from "lucide-react";
import { CheckField, Fold, Remove, Select, MonthButtons } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { terms, attendance } from "@/domain/calendar";
import { rules } from "@/config";
import type { Area, ComparisonInput, Leg, Plan, Stay, RouteInput } from "@/domain/types";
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
  for (const room of input.rent.choices) options.push(["r:" + room.id, roomLabel(room, areas)]);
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
              days={calendar.days}
              termCount={p.terms.filter((l) => l.kind !== "inactive").length}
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
        change((w) => {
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
  const routes: [string, string, RouteInput | undefined][] = [["home", "본가", input.home]];
  for (const room of input.rent.choices) {
    routes.push([room.id, roomLabel(room, areas), room]);
    if (room.gapTrip !== "home")
      routes.push(["gap/" + room.id, roomLabel(room, areas) + " 계약 밖", room.gapTrip]);
  }
  const controls = input.plans.flatMap((p, i) =>
    routes.flatMap(([id, label, route]) => {
      if (!route?.pass) return [];
      const simple = p.terms.every((l) =>
        id === "home" ? l.kind === "home" : l.kind === "rent" && l.roomId === id,
      );
      const uses = p.terms.some((l) => {
        const leg = l.kind === "dorm" ? l.fallback : l;
        if (id === "home") {
          if (leg?.kind === "home") return true;
          if (l.kind === "dorm" && input.dorm?.overrides?.some((o) => o.use === "home"))
            return true;
          if (leg?.kind !== "rent") return false;
          const r = input.rent.choices.find((r) => r.id === leg.roomId);
          return (
            r?.gapTrip === "home" ||
            r?.overrides?.some((o) => o.use === "home") ||
            r?.gapTrip?.overrides?.some((o) => o.use === "home")
          );
        }
        return leg?.kind === "rent" && (leg.roomId === id || "gap/" + leg.roomId === id);
      });
      if (
        !uses ||
        (simple &&
          !route.overrides?.some((o) => o.use === "home") &&
          !input.rent.choices.find((r) => r.id === id)?.gapTrip)
      )
        return [];
      const actual = p.passMonths?.[id];
      function set(value: string[] | undefined) {
        change((d) => {
          const plan = d.input.plans.find((x) => x.id === p.id)!;
          plan.passMonths ??= {};
          if (value) plan.passMonths[id] = value;
          else delete plan.passMonths[id];
        });
      }
      return [
        <div className="inset substack" key={p.id + id}>
          <CheckField
            checked={actual !== undefined}
            onCheck={(checked) => set(checked ? [...route.pass!.months] : undefined)}
          >
            계획 {i + 1} · {label} 정기권 적용 월 확인
          </CheckField>
          {actual !== undefined ? (
            <MonthButtons months={actual} options={yearMonths} onChange={set} />
          ) : (
            <small>일부 기간만 이용하면 적용할 월을 확인해야 해요.</small>
          )}
        </div>,
      ];
    }),
  );
  return controls.length ? <div className="stack">{controls}</div> : null;
}
