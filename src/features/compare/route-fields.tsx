import { useState } from "react";
import { RouteButton } from "@/features/mobility/route-button";
import { BusFarePicker } from "@/features/mobility/campus-route";
import { Footprints } from "lucide-react";
import {
  Add,
  CheckField,
  Fold,
  MonthButtons,
  Numeric,
  Remove,
  Select,
} from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { rules } from "@/config";
import { type RouteInput, type RouteOverride, type TermNo, type Trip } from "@/domain/types";
import { dateLabel, dayLabels, month } from "@/lib/format";
import { emptyTrip, yearMonths } from "./model";
import { whenKey } from "@/domain/travel";

export function MiddayNotice({ route }: { route: RouteInput }) {
  const dates = (route.overrides ?? [])
    .flatMap((o) => (o.midday && "date" in o.when ? [o.when.date] : []))
    .sort();
  if (!dates.length) return null;
  return (
    <small className="note">
      공강 왕복을 추가한 {dates.slice(0, 3).map(dateLabel).join(", ")}
      {dates.length > 3 ? " 외 " + (dates.length - 3) + "일" : ""}은 기본값을 바꿔도 기존 하루
      총액을 유지해요. ‘내 한 주’에서 해당 날짜를 다시 계산하거나 삭제할 수 있어요.
    </small>
  );
}

export function TripFields({
  trip,
  label,
  update,
  required = false,
  walk = true,
  when,
  overrides,
}: {
  trip: Trip;
  label: string;
  update: (next: Trip) => void;
  required?: boolean;
  walk?: boolean;
  when?: RouteOverride["when"];
  overrides?: RouteOverride[];
}) {
  return (
    <div className="substack">
      {!trip.journey && (
        <div className="fields">
          <Numeric
            label="하루 왕복비"
            ariaLabel={label + " 왕복비"}
            value={trip.dailyKrw}
            required={required}
            onValue={(dailyKrw) =>
              update({ ...trip, dailyKrw, walking: undefined, bus: undefined })
            }
          />
          <Numeric
            label="왕복 시간"
            ariaLabel={label + " 왕복 시간"}
            unit="min"
            value={trip.dailyMin}
            placeholder="선택"
            onValue={(dailyMin) => update({ ...trip, dailyMin })}
          />
        </div>
      )}
      {!trip.journey && <BusFarePicker trip={trip} update={update} />}
      {walk && !trip.journey && (
        <Button
          variant="secondary"
          className="self-start"
          size="sm"
          aria-pressed={!!trip.walking}
          onClick={() => update({ ...trip, dailyKrw: 0, walking: !trip.walking, bus: undefined })}
        >
          <Footprints />
          걸어서 등교 · 0원
        </Button>
      )}
      <RouteButton
        targets={[
          {
            id: label,
            label,
            route: trip,
            when,
            overrides,
            apply: (journey) => update({ ...trip, journey }),
          },
        ]}
      />
    </div>
  );
}

type Priority = "day" | "week" | "month" | "term";
const priorityOptions = [
  ["week", "학기·요일"],
  ["day", "특정 날짜"],
  ["month", "특정 월"],
  ["term", "학기 전체"],
] as const;
const initialWhen = (mode: Priority): RouteOverride["when"] =>
  mode === "day"
    ? { date: rules.terms[0].start }
    : mode === "week"
      ? { term: 1, weekday: 1 }
      : mode === "term"
        ? { term: 1 }
        : { ym: yearMonths[0] };
function OverrideEditor({
  item,
  overrides,
  index,
  update,
  remove,
  isHome,
  duplicate,
}: {
  item: RouteOverride;
  overrides: RouteOverride[];
  index: number;
  update: (v: RouteOverride) => void;
  remove: () => void;
  isHome: boolean;
  duplicate: boolean;
}) {
  const { when, use } = item;
  const mode = "date" in when ? "day" : "ym" in when ? "month" : when.weekday ? "week" : "term";
  const dayTerm = "date" in when && when.date >= rules.terms[1].start ? 1 : 0;
  return (
    <div className="inset stack">
      <div className="row">
        <strong>경로 예외 {index + 1}</strong>
        <Remove label={"예외 " + (index + 1) + " 삭제"} onClick={remove} />
      </div>
      {item.midday && (
        <small>
          공강 왕복을 포함한 하루 총액이에요. 여기서 직접 수정하면 공강과의 연결이 해제돼요.
        </small>
      )}
      <div className="fields">
        <Select
          label="적용 기준"
          value={mode}
          options={priorityOptions}
          onValue={(next) => update({ ...item, when: initialWhen(next) })}
        />
        {"term" in when && (
          <>
            <Select
              label="적용 학기"
              value={String(when.term)}
              options={[
                ["1", "1학기"],
                ["2", "2학기"],
              ]}
              onValue={(n) => update({ ...item, when: { ...when, term: Number(n) as TermNo } })}
            />
            {when.weekday !== undefined && (
              <Select
                label="적용 요일"
                value={String(when.weekday)}
                options={dayLabels.map((d, i) => [String(i + 1), d + "요일"])}
                onValue={(n) => update({ ...item, when: { ...when, weekday: Number(n) } })}
              />
            )}
          </>
        )}
        {"ym" in when && (
          <Select
            label="적용 월"
            value={when.ym}
            options={yearMonths.map((m) => [m, month(m)])}
            onValue={(ym) => update({ ...item, when: { ym } })}
          />
        )}
        {"date" in when && (
          <>
            <Select
              label="적용 학기"
              value={String(dayTerm)}
              options={[
                ["0", "1학기"],
                ["1", "2학기"],
              ]}
              onValue={(v) => update({ ...item, when: { date: rules.terms[Number(v)].start } })}
            />
            <label className="field">
              예외 적용일
              <input
                type="date"
                required
                aria-label="예외 적용일"
                value={when.date}
                min={rules.terms[dayTerm].start}
                max={rules.terms[dayTerm].end}
                onChange={(e) => update({ ...item, when: { date: e.target.value } })}
              />
            </label>
          </>
        )}
        {!isHome && (
          <Select
            label="출발지"
            value={use === "home" ? "home" : "direct"}
            options={[
              ["direct", "왕복비·시간 직접 입력"],
              ["home", "본가에서 출발"],
            ]}
            onValue={(kind) => update({ ...item, use: kind === "home" ? "home" : emptyTrip() })}
          />
        )}
      </div>
      {duplicate && (
        <p className="error" tabIndex={-1} data-invalid="true">
          같은 조건의 예외가 있어요. 조건을 바꾸거나 한 줄을 지워 주세요.
        </p>
      )}
      {use !== "home" && (
        <TripFields
          trip={use}
          when={when}
          overrides={overrides}
          label="예외"
          update={(use) => update({ ...item, use })}
        />
      )}
    </div>
  );
}
export function RouteFields({
  route,
  update,
  label,
  isHome = false,
  dorm = false,
  required = false,
}: {
  route: RouteInput;
  update: (route: RouteInput) => void;
  label: string;
  isHome?: boolean;
  dorm?: boolean;
  required?: boolean;
}) {
  const overrides = route.overrides ?? [];
  const [previous, setPrevious] = useState<RouteInput["pass"]>();
  const addOverride = () =>
    update({
      ...route,
      overrides: [...overrides, { when: initialWhen("week"), use: emptyTrip() }],
    });
  const keys = overrides.map((o) => ("date" in o.when ? o.when.date : whenKey(o.when)));
  return (
    <div className="stack">
      {dorm ? (
        <Numeric
          label="수경재 도보 왕복 시간"
          value={route.dailyMin}
          unit="min"
          onValue={(dailyMin) => update({ ...route, dailyMin })}
          placeholder="선택"
        />
      ) : (
        <TripFields
          trip={route}
          label={label}
          required={required && (!route.pass || route.pass.months.length > 0)}
          update={(trip) => update({ ...route, ...trip })}
        />
      )}
      {!dorm && (
        <div className="substack">
          <MiddayNotice route={route} />
          <CheckField
            checked={!!route.pass}
            onCheck={(checked) => {
              if (!checked) setPrevious(route.pass);
              update({
                ...route,
                dailyKrw: null,
                walking: undefined,
                bus: undefined,
                pass: checked
                  ? (previous ?? { months: [], monthlyKrw: null, regularKrw: route.dailyKrw })
                  : undefined,
              });
            }}
          >
            정기권을 써요
          </CheckField>
          {route.pass && (
            <div className="inset substack">
              <Numeric
                label="정기권 월 단가"
                value={route.pass.monthlyKrw}
                onValue={(monthlyKrw) => update({ ...route, pass: { ...route.pass!, monthlyKrw } })}
              />
              <MonthButtons
                options={yearMonths}
                months={route.pass.months}
                label="정기권 이용 월"
                onChange={(months) =>
                  update({
                    ...route,
                    dailyKrw: months.length ? route.dailyKrw : null,
                    pass: { ...route.pass!, months },
                  })
                }
              />
              {route.journey ? (
                <small>
                  정기권 이용 월에는 경로 편집창의 구간별 추가 운임을 써요. 경로 예외는 해당 예외에
                  넣은 실지출액을 사용합니다.
                </small>
              ) : (
                <Numeric
                  label="정기권 없는 달의 일반 왕복비"
                  value={route.pass.regularKrw}
                  onValue={(regularKrw) =>
                    update({ ...route, pass: { ...route.pass!, regularKrw } })
                  }
                  hint="위의 하루 왕복비에는 정기권을 제외한 추가 운임만 입력해 주세요. 월별 운임 차이는 경로 예외로 수정할 수 있어요."
                />
              )}
              {!route.pass.months.length && (
                <small>이용 월을 선택하지 않으면 일반 왕복비를 사용해요.</small>
              )}
            </div>
          )}
        </div>
      )}
      <Fold
        title="요일·학기별로 다름"
        subtitle={overrides.length ? overrides.length + "개 예외" : undefined}
      >
        <small>날짜, 학기·요일, 월, 학기 순으로 한 가지 조건만 적용해요.</small>
        {overrides.map((item, i) => (
          <OverrideEditor
            key={i}
            item={item}
            overrides={overrides}
            index={i}
            isHome={isHome}
            duplicate={keys.indexOf(keys[i]) !== i}
            update={(next) =>
              update({
                ...route,
                overrides: overrides.map((o, j) =>
                  j === i ? { when: next.when, use: next.use } : o,
                ),
              })
            }
            remove={() => update({ ...route, overrides: overrides.filter((_, j) => j !== i) })}
          />
        ))}
        <Add onClick={addOverride}>경로 예외 추가</Add>
      </Fold>
    </div>
  );
}
