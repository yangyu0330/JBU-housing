import { useRef, useState } from "react";
import { BusFront, ChevronRight } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Confirmation } from "@/components/ui/dialog";
import { Select, validate } from "@/components/ui/fields";
import { practiceExample } from "@/config/journey-example";
import { campusPoint } from "@/config/shuttles";
import { directions } from "@/domain/shuttle";
import { rules } from "@/config";
import { classOn, emptyJourney, type Journey, validateJourney, journeyDay } from "@/domain/journey";
import { duration, won } from "@/lib/format";
import type { Target } from "./route-button";
import { useCapabilities, type Providers } from "./use-lookup";
import { AccountLink } from "../account";
import { OriginPicker } from "./origin";
import { withoutEstimate } from "./segment-editor";
import { ClassEditor } from "./class-times";
import { LegEditor, legLabels } from "./shuttle-editor";
import { EndTime, Preview, usePreviewDates } from "./preview";

type Props = { targets: Target[]; close: () => void };

function Settings({
  target,
  close,
  dirty,
  providers,
}: {
  providers: Providers;
  target: Target;
  close: () => void;
  dirty: () => void;
}) {
  const { route, apply } = target;
  const range = usePreviewDates(target);
  const [journey, setJourney] = useState<Journey>(() =>
    structuredClone(route.journey ?? emptyJourney()),
  );
  const [example, setExample] = useState<Journey>();
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const fields = useRef<HTMLDivElement>(null);
  function update(value: Journey) {
    dirty();
    setError("");
    setJourney(value);
  }
  function resetExample() {
    setExample(example ? undefined : journey);
    setVersion((v) => v + 1);
    update(example ?? practiceExample());
  }
  function save() {
    if (!validate(fields.current)) return;
    try {
      validateJourney(journey);
      for (const d of directions) {
        const { direct, shuttle } = journey[d];
        if (direct.fareKrw === null && direct.durationMin === null && !shuttle) {
          throw new Error(
            legLabels[d] +
              " 요금 또는 시간을 입력해 주세요. 한 방향만으로는 왕복을 계산할 수 없어요.",
          );
        }
      }
      for (const { date, term } of range.dates) {
        if (journey.fromSchool.shuttle && journey.preferRouteEnd) {
          const { firstClassMin, lastClassMin } = classOn(journey, date, term, range.schedule);
          if (firstClassMin !== null && lastClassMin !== null && firstClassMin > lastClassMin)
            throw new Error(
              date + "의 경로 종료 시각이 첫 수업보다 빨라요. 하교 시각 기준을 확인해 주세요.",
            );
        }
        const hasPass = route.pass?.months.includes(date.slice(0, 7));
        const trip = journeyDay(journey, date, term, rules.shuttles, hasPass, range.schedule);
        if (trip.durationMin !== null && trip.durationMin > 1440)
          throw new Error(
            "왕복 시간은 하루를 넘을 수 없어요. " + date + "의 편도 시간을 확인해 주세요.",
          );
      }
      apply(journey);
      close();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "경로를 다시 확인해 주세요.");
    }
  }

  const byShuttle = journey.toSchool.shuttle || journey.fromSchool.shuttle;
  return (
    <>
      <div className={example ? "journey-layout with-example" : "journey-layout"}>
        <div className="stack journey-fields" ref={fields}>
          <div className="substack practice">
            <div className="row wrap-row">
              <strong className="icon-text">
                <BusFront />
                야간 실습 예시
              </strong>
              <Button size="sm" variant="outline" onClick={resetExample}>
                {example ? "예시 전으로" : "예시 불러오기"}
                <ChevronRight />
              </Button>
            </div>
            {example ? (
              <>
                <p>
                  수업 종료를 바꿔 하교편을 비교해 보세요. 두 학기 평일에 운행한다고 가정한 가상
                  시간표예요.
                </p>
                <div className="segmented">
                  {[1020, 1140].map((time) => (
                    <Toggle
                      key={time}
                      pressed={journey.classes.lastClassMin === time}
                      onClick={() =>
                        update({ ...journey, classes: { ...journey.classes, lastClassMin: time } })
                      }
                    >
                      {time === 1020 ? "17시 종료" : "19시 야간 실습"}
                    </Toggle>
                  ))}
                </div>
              </>
            ) : (
              <small>수업이 늦게 끝나는 날의 대체 교통비를 가상 시간표로 확인해 보세요.</small>
            )}
          </div>
          <div className="stack" key={version}>
            <OriginPicker
              origin={journey.origin}
              providers={providers}
              choose={(origin) => {
                const next = structuredClone(journey);
                next.origin = origin;
                for (const d of directions) {
                  next[d].direct = withoutEstimate(next[d].direct);
                  const s = next[d].shuttle;
                  if (s) s.link = withoutEstimate(s.link);
                }
                update(next);
              }}
            />
            <div className="substack">
              <h3>방향별 이동 조건</h3>
              <small>
                일반 경로는 출발지부터 강의실까지의 편도 전체를 입력하세요. 실제 환급 후 운임을 쓸
                수 있어요. 무료는 0원, 모르면 빈칸으로 두세요.
              </small>
              {providers.enabled.transit && (
                <small>
                  학교 기준점은{" "}
                  <a
                    className="text-link"
                    target="_blank"
                    rel="noreferrer"
                    href={campusPoint.sourceUrl}
                  >
                    {campusPoint.label}
                  </a>
                  입니다. 도보·환승을 포함한 조회값에 빠진 교내 이동시간만 보정하세요. 실제 배차와
                  좌석은 보장되지 않아요.
                </small>
              )}
              {route.pass && (
                <small>
                  정기권 이용 월에는 각 구간의 추가 운임을 사용해요. 별도 운임이 없으면 0원을
                  입력하세요.
                </small>
              )}
            </div>
            {byShuttle && <ClassEditor value={journey} update={update} />}
            {directions.map((d) => (
              <LegEditor
                key={d + "-" + (journey.origin?.lat ?? "") + "-" + (journey.origin?.lng ?? "")}
                direction={d}
                value={journey[d]}
                origin={journey.origin}
                providers={providers}
                pass={!!route.pass}
                update={(leg) => update({ ...journey, [d]: leg })}
              />
            ))}
          </div>
          {byShuttle && (
            <small>
              예상편은 공지로 확인된 운행이나 좌석을 보장하지 않아요. 강의실 이동과 수업 전 여유를
              더해 첫 수업에 맞는 가장 늦은 등교편과 수업 후 첫 하교편을 찾아요.
            </small>
          )}
          {route.journey && (
            <Button
              variant="outline"
              onClick={() => {
                apply(undefined);
                close();
              }}
            >
              기존 왕복값 사용 · {won(route.dailyKrw)} · {duration(route.dailyMin)}
            </Button>
          )}
        </div>
        <Preview journey={journey} target={target} range={range} update={update} />
      </div>
      <div className="planner-actions substack">
        <EndTime journey={journey} range={range} compact />
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <Button variant="outline" onClick={close}>
            취소
          </Button>
          <Button
            className="preview-jump"
            variant="secondary"
            onClick={(event) => {
              const box = event.currentTarget
                .closest(".planner")
                ?.querySelector<HTMLElement>(".journey-preview");
              box?.querySelector("select")?.focus({ preventScroll: true });
              box?.scrollIntoView({ block: "start" });
            }}
          >
            미리보기
          </Button>
          <Button onClick={save}>이 경로 적용</Button>
        </div>
      </div>
    </>
  );
}

export default function Planner({ targets, close }: Props) {
  const [selected, setSelected] = useState(targets[0].id);
  const [pending, setPending] = useState<string>();
  const changed = useRef(false);
  const providers = useCapabilities();
  const target = targets.find((t) => t.id === selected) ?? targets[0];
  return (
    <>
      <div className="planner">
        <AccountLink hint="로그인하면 장소와 대중교통 경로를 검색할 수 있어요." />
        {targets.length > 1 ? (
          <Select
            label="경로를 적용할 곳"
            value={target.id}
            options={targets.map((t) => [t.id, t.label])}
            onValue={(id) => {
              if (changed.current) setPending(id);
              else setSelected(id);
            }}
          />
        ) : (
          <p className="muted">{target.label} · 적용 전까지 기존 입력이 유지돼요.</p>
        )}
        <Settings
          providers={providers}
          target={target}
          key={target.id}
          close={close}
          dirty={() => {
            changed.current = true;
          }}
        />
      </div>
      {pending && (
        <Confirmation
          title="출발지를 바꿀까요?"
          description="지금 편집 중인 변경은 저장되지 않아요."
          action="다른 출발지로"
          onClose={() => setPending(undefined)}
          onConfirm={() => {
            changed.current = false;
            setSelected(pending);
            setPending(undefined);
          }}
        />
      )}
    </>
  );
}
