import { useRef } from "react";
import { ExternalLink } from "lucide-react";
import { Toggle } from "@/components/ui/button";
import { Add, CheckField, Fold, Numeric, Remove, Select } from "@/components/ui/fields";
import { rules } from "@/config";
import { notices, schoolUrl, stopPoints } from "@/config/shuttles";
import { weekdays } from "@/domain/calendar";
import { stops, type Direction, type ShuttleTrip, type Stop } from "@/domain/shuttle";
import { emptySegment, type Departure, type JourneyLeg, type Shuttle } from "@/domain/journey";
import type { Place } from "@/lib/route-api";
import { dayLabels, dayRange, won } from "@/lib/format";
import { TimeInput, clockTime } from "./class-times";
import { SegmentEditor } from "./segment-editor";
import type { Providers } from "./use-lookup";

export const legLabels: Record<Direction, string> = { toSchool: "등교", fromSchool: "하교" };

function ServiceRow({
  value,
  stop,
  direction,
  index,
  update,
  remove,
}: {
  value: Departure;
  stop: Stop;
  direction: Direction;
  index: number;
  update: (next: Departure) => void;
  remove: () => void;
}) {
  const label = legLabels[direction] + " 예상 " + (index + 1) + "편";
  return (
    <div className="substack service-row">
      <div className="row">
        <strong>{label}</strong>
        <Remove label={label + " 삭제"} onClick={remove} />
      </div>
      <div className="fields">
        <TimeInput
          label={direction === "toSchool" ? stop + "역 출발" : "학교 출발"}
          ariaLabel={label + " 출발"}
          value={value.departMin}
          update={(departMin) => update({ ...value, departMin })}
        />
        <Numeric
          label="셔틀 승차시간"
          ariaLabel={label + " 승차시간"}
          unit="min"
          min={1}
          value={value.durationMin}
          onValue={(durationMin) => update({ ...value, durationMin })}
        />
        <Numeric
          label="셔틀 요금"
          ariaLabel={label + " 요금"}
          value={value.fareKrw}
          onValue={(fareKrw) => update({ ...value, fareKrw })}
        />
        <Select
          label="적용 학기"
          ariaLabel={label + " 학기"}
          options={[
            ["both", "두 학기"],
            ["1", "1학기"],
            ["2", "2학기"],
          ]}
          value={String(value.term)}
          onValue={(v) => update({ ...value, term: v === "both" ? v : v === "1" ? 1 : 2 })}
        />
      </div>
      <fieldset className="substack">
        <legend>예상 운행 요일</legend>
        <div className="weekday-picks">
          {dayLabels.map((day, i) => (
            <Toggle
              key={day}
              size="sm"
              aria-label={label + " " + day + "요일"}
              pressed={value.weekdays.includes(i + 1)}
              onClick={() =>
                update({
                  ...value,
                  weekdays: value.weekdays.includes(i + 1)
                    ? value.weekdays.filter((w) => w !== i + 1)
                    : [...value.weekdays, i + 1],
                })
              }
            >
              {day}
            </Toggle>
          ))}
        </div>
      </fieldset>
      {stop === "원흥" && (
        <CheckField checked={!!value.via} onCheck={(via) => update({ ...value, via })}>
          원흥역 경유편으로 가정
        </CheckField>
      )}
      {value.durationMin === null && (
        <small>도착 시각 미확인 · 승차시간이 있어야 셔틀을 계산해요.</small>
      )}
      {value.fareKrw === null && <small>무료라면 0원을 입력하세요. 빈칸은 운임 미정이에요.</small>}
    </div>
  );
}
function ScheduleList({ items }: { items: ShuttleTrip[] }) {
  return (
    <ul className="service-list">
      {items.map((trip, i) => (
        <li key={i}>
          <span>
            {clockTime(trip.departMin)} →{" "}
            {clockTime(
              trip.arriveMin ??
                (trip.durationMin === null ? null : trip.departMin + trip.durationMin),
            ) || "도착 미확인"}
          </span>
          <span>
            {dayRange(trip.weekdays)} · {won(trip.fareKrw)}
          </span>
        </li>
      ))}
    </ul>
  );
}
function Timetable({
  direction,
  shuttle,
  update,
}: {
  direction: Direction;
  shuttle: Shuttle;
  update: (s: Shuttle) => void;
}) {
  const { stop, services } = shuttle;
  const matching = notices.filter((t) => t.direction === direction && t.stop === stop);
  const current = matching.filter((t) => t.year === rules.year);
  const reference = matching.filter((t) => t.year === 2026 && t.term === 2);
  return (
    <div className="substack">
      {!current.length ? (
        <small>
          {rules.year}년 이 구간의 등록 공지가 없어요. 직접 넣은 편만 예상으로 계산하고, 편이 없으면
          대체 경로를 써요.
        </small>
      ) : (
        [1, 2].map((n) => {
          const list = current.filter((t) => t.term === n);
          return (
            <div className="substack" key={n}>
              <strong>
                {rules.year}년 {n}학기
              </strong>
              {list.length ? (
                <>
                  <small>
                    {list[0].start} ~ {list[0].end}
                  </small>
                  <ScheduleList items={list} />
                </>
              ) : (
                <small>등록한 공지가 없어요.</small>
              )}
            </div>
          );
        })
      )}
      {current.some((t) => t.basis === "unknown") && (
        <Numeric
          label="도착 미확인 편의 예상 승차시간"
          unit="min"
          min={1}
          value={shuttle.estimatedRideMin}
          onValue={(estimatedRideMin) => update({ ...shuttle, estimatedRideMin })}
        />
      )}
      {reference.length > 0 && (
        <Fold title="2026년 2학기 운행표" subtitle="참고 전용">
          <small>
            운행 종료 · {reference[0].start} ~ {reference[0].end} · 올해 계산에는 포함하지 않아요.{" "}
            {direction === "toSchool" ? stop + "역" : "학교"} 출발 기준입니다.
          </small>
          <ScheduleList items={reference} />
        </Fold>
      )}
      <a
        className="text-link icon-text"
        href={current[0]?.sourceUrl ?? schoolUrl}
        target="_blank"
        rel="noreferrer"
      >
        학교 통학버스 안내
        <ExternalLink />
      </a>
      {services.map((entry, i) => (
        <ServiceRow
          key={i}
          direction={direction}
          value={entry}
          index={i}
          stop={stop}
          update={(next) =>
            update({ ...shuttle, services: services.map((s, j) => (i === j ? next : s)) })
          }
          remove={() => update({ ...shuttle, services: services.filter((_, j) => i !== j) })}
        />
      ))}
      <Add
        onClick={() =>
          update({
            ...shuttle,
            services: [
              ...services,
              {
                term: "both",
                year: rules.year,
                weekdays: [...weekdays],
                departMin: null,
                durationMin: null,
                fareKrw: null,
              },
            ],
          })
        }
      >
        {legLabels[direction]} 예상편 추가
      </Add>
    </div>
  );
}

export function LegEditor({
  direction,
  value,
  update,
  origin,
  providers,
  pass,
}: {
  direction: Direction;
  value: JourneyLeg;
  update: (next: JourneyLeg) => void;
  origin?: Place;
  providers: Providers;
  pass: boolean;
}) {
  const { direct, shuttle } = value;
  const label = legLabels[direction];
  const inbound = direction === "toSchool";
  const location = origin ? [origin.lat, origin.lng].join("/") : "manual";
  const drafts = useRef<Partial<Record<Stop, Shuttle>>>({});
  const last = useRef<Stop>("삼송");
  function switchStop(next?: Stop) {
    if (shuttle) {
      last.current = shuttle.stop;
      drafts.current[shuttle.stop] = shuttle;
    }
    update({
      ...value,
      shuttle: next
        ? (drafts.current[next] ?? { stop: next, link: emptySegment(), services: [] })
        : undefined,
    });
  }
  const props = { direction, origin, providers, pass };
  return (
    <section className="leg-editor stack">
      <div className="row wrap-row">
        <h3>
          {label} {inbound ? "· 학교로" : "· 집으로"}
        </h3>
        <CheckField
          checked={!!shuttle}
          onCheck={(checked) => switchStop(checked ? last.current : undefined)}
        >
          {label} 셔틀 이용
        </CheckField>
      </div>
      <div className="substack">
        {shuttle && <strong>셔틀을 못 탈 때 쓸 대체 경로</strong>}
        <SegmentEditor
          key={location}
          {...props}
          label={label}
          segment={direct}
          update={(direct) => update({ ...value, direct })}
        />
      </div>
      {shuttle && (
        <div className="shuttle-fields stack" key={shuttle.stop}>
          <div className="rule-line" />
          <div className="substack">
            <Select<Stop>
              label={label + " 셔틀 정류장"}
              value={shuttle.stop}
              onValue={switchStop}
              options={stops
                .filter((s) => !inbound || s !== "대곡")
                .map((s) => [
                  s,
                  s + "역" + (s === "원흥" ? " · 경유편만" : s === "대곡" ? " · 하교만" : ""),
                ])}
            />
            <small>
              {stopPoints[shuttle.stop].label} ·{" "}
              {inbound ? "대곡은 하교만 가능해요." : "학교 출발 시각으로 계산해요."}
            </small>
          </div>
          <div className="substack">
            <strong>{inbound ? "집에서 승차장까지" : "하차 후 집까지"}</strong>
            <SegmentEditor
              key={location}
              {...props}
              label={label + " 연결"}
              stop={shuttle.stop}
              segment={shuttle.link}
              update={(link) => update({ ...value, shuttle: { ...shuttle, link } })}
            />
          </div>
          <Timetable
            direction={direction}
            shuttle={shuttle}
            update={(shuttle) => update({ ...value, shuttle })}
          />
        </div>
      )}
    </section>
  );
}
