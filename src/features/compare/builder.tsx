import { useRef, useState } from "react";
import { CourseSetup } from "../decision/course-editor";
import { DecisionDates } from "../decision/timeline";
import {
  ArrowLeft,
  ArrowRight,
  BusFront,
  CalendarDays,
  Check,
  Copy,
  House,
  Landmark,
  MapPinned,
  PenLine,
  Route,
  Trash2,
} from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Launch } from "../assist/launch";
import { Fold, Numeric, Select, validate, reveal } from "@/components/ui/fields";
import { attendance, terms } from "@/domain/calendar";
import { dormCharges } from "@/domain/plans";
import type { Area, DormTerm } from "@/domain/types";
import { rules, sources } from "@/config";
import { dateLabel, shortWon, won } from "@/lib/format";
import { Filters, filterLabel } from "@/features/areas/filters";
import {
  type Change,
  type Snapshot,
  type Mode,
  type Screen,
  selectedInput,
  steps,
  usesHome,
  quoteNote,
  roomLabel,
  usesHomeRoute,
} from "./model";
import { Weekdays, DateExceptions } from "./schedule";
import { CustomPlans, FallbackPicker, PassConfirmations } from "./plan-fields";
import { CostOption, Extras, MoreCosts } from "./cost-fields";
import { RouteFields } from "./route-fields";
import { SharedCharges } from "./shared";
import { extraPreview } from "./extra-preview";
import type { RoomActions } from "./row-details";

type Props = RoomActions & {
  w: Snapshot;
  screen: Screen;
  editing: boolean;
  change: Change;
  areas: Area[];
  error: string;
  back: () => void;
  cancel: () => void;
  next: (screen: Screen) => void;
  commit: () => void;
  explore: () => void;
  add: () => void;
  showPublic: () => void;
  showBoard: () => void;
};
type Section = Pick<Props, "w" | "change" | "areas">;
const modes = [
  ["home", "본가 통학", BusFront],
  ["dorm", "수경재", Landmark],
  ["rent", "자취", House],
] as const;
const titles: Partial<Record<Screen, string>> = {
  schedule: "어떻게 학교에 다닐까요?",
  dorm: "수경재 입사 조건을 확인해요",
  rooms: "비교할 자취방을 골라요",
};

function HomeFields({ w, change, areas }: Section) {
  const home = w.input.home!;
  return (
    <section className="card stack">
      <h2>
        <BusFront />
        본가에서 출발
      </h2>
      <RouteFields
        label="본가"
        route={home}
        isHome
        required={w.modes.includes("home")}
        update={(route) => change((d) => (d.input.home = { ...home, ...route }))}
      />
      <MoreCosts>
        {w.modes.includes("home") && (
          <CostOption
            label="통학 연 고정비"
            value={home.fixedKrw}
            onChange={(n) => change((d) => (d.input.home!.fixedKrw = n))}
          />
        )}
        <Extras
          items={home.extras}
          scope="본가"
          onChange={(extras) => change((d) => (d.input.home!.extras = extras))}
          preview={() => extraPreview(selectedInput(w), areas, "home")}
        />
      </MoreCosts>
    </section>
  );
}
function FirstStep({
  w,
  change,
  areas,
  showBoard,
  roomFirst,
}: Section & Pick<Props, "showBoard"> & { roomFirst: boolean }) {
  const choose = (mode: Mode) =>
    change(
      (d) =>
        (d.modes = d.modes.includes(mode) ? d.modes.filter((m) => m !== mode) : [...d.modes, mode]),
    );
  const schedule = (
    <section className="card stack" key="schedule">
      <h2>
        <CalendarDays />
        시간표
      </h2>
      <p className="muted">
        정규학기만 계산해요. 공휴일은 자동으로 빼고 시험 주간에는 같은 요일로 계산해요.
      </p>
      <Launch page="week" small>
        시간표 사진·근로 일정으로 한 주 보기
      </Launch>
      <Weekdays schedule={w.input.schedule} change={change} configured={w.decisions} />
      <DateExceptions schedule={w.input.schedule} change={change} />
      <CourseSetup w={w} change={change} />
    </section>
  );
  return (
    <>
      {roomFirst && schedule}
      <section className="card stack" id="modes">
        <h2>
          <Route />
          비교할 방식 <small>여러 개 선택 가능</small>
        </h2>
        <div className="mode-buttons">
          {modes.map(([id, label, Icon]) => (
            <Toggle pressed={w.modes.includes(id)} onClick={() => choose(id)} key={id}>
              <Icon />
              {label}
              {w.modes.includes(id) && <Check className="tick" />}
            </Toggle>
          ))}
        </div>
        {w.modes.includes("rent") && (
          <div className="substack">
            {!roomFirst && w.input.rent.choices.length > 0 && (
              <div className="note">
                {w.input.rent.choices.length === 1 ? (
                  <>
                    <strong>
                      {roomLabel(w.input.rent.choices[0], areas, w.input.rent.choices)}
                    </strong>
                    {" · 월세 "}
                    {shortWon(w.input.rent.choices[0].rentKrw)}
                  </>
                ) : (
                  <strong>저장한 방 {w.input.rent.choices.length}개</strong>
                )}
              </div>
            )}
            <Button variant="secondary" onClick={showBoard} aria-haspopup="dialog">
              <House />
              최근 자취방 보기
            </Button>
          </div>
        )}
        <CustomPlans w={w} change={change} areas={areas} />
      </section>
      {!roomFirst && schedule}
      {usesHome(w) && <HomeFields w={w} change={change} areas={areas} />}
    </>
  );
}

function DormStep({ w, change, areas }: Section) {
  const input = selectedInput(w);
  const dorm = input.dorm!;
  const involved = terms.filter((t) => input.plans.some((p) => p.terms[t - 1].kind === "dorm"));
  const fallbackHome = input.plans.some((p) =>
    p.terms.some(
      (l, i) =>
        l.kind === "dorm" && dorm.terms[i].status !== "selected" && l.fallback?.kind === "home",
    ),
  );
  return (
    <>
      {involved.map((t) => {
        const i = t - 1,
          term = dorm.terms[i],
          rule = rules.terms[i];
        function update(values: Partial<DormTerm>) {
          change((d) => {
            Object.assign(d.input.dorm!.terms[i], values);
            if (values.scholarship !== undefined && d.decisions?.[t])
              delete d.decisions[t].scholarship;
          });
        }
        const fee = term.feeKrw ?? rule.feeKrw;
        const invalid = (term.paidAtEntryKrw ?? 0) > fee;
        const amounts = invalid ? null : dormCharges(term, rule);
        return (
          <section className="card stack" key={t} data-dorm-term={t}>
            <div className="row wrap-row">
              <h2>
                <Landmark />
                {t}학기
              </h2>
              <span className="badge">
                {fee !== rule.feeKrw ||
                (term.scholarship &&
                  term.scholarshipKrw !== undefined &&
                  term.scholarshipKrw !== rule.scholarshipKrw)
                  ? "직접 입력"
                  : rule.feeBasis === "assumed"
                    ? "1학기 기준 추정"
                    : "학교 공지 기준"}
              </span>
            </div>
            <small>
              {dateLabel(rule.start)} ~ {dateLabel(rule.end)} · 식비와 방학 별도
            </small>
            {t === 1 && <DecisionDates entry={term} />}
            <div className="segmented">
              {(
                [
                  ["selected", "입사 확정"],
                  ["pending", "선발 대기"],
                  ["excluded", "미선발"],
                ] as const
              ).map(([value, label]) => (
                <Toggle
                  key={value}
                  aria-label={t + "학기 " + label}
                  pressed={term.status === value}
                  onClick={() => update({ status: value })}
                >
                  {label}
                </Toggle>
              ))}
            </div>
            {input.plans.map((p) => (
              <FallbackPicker
                key={p.id}
                input={input}
                areas={areas}
                p={p}
                index={i}
                change={change}
              />
            ))}
            {term.status !== "excluded" && (
              <>
                <Toggle
                  pressed={term.scholarship}
                  aria-label={t + "학기 장학금 수령"}
                  onClick={() => update({ scholarship: !term.scholarship })}
                >
                  {term.scholarship && <Check />}장학금 수령
                </Toggle>
                <small>만기 퇴사 등 지급 조건을 충족한 경우에만 선택해 주세요.</small>
                <div className="fields">
                  <Numeric
                    label="학기 입사비"
                    ariaLabel={t + "학기 입사비"}
                    value={fee}
                    required
                    onValue={(v) => update({ feeKrw: v ?? undefined })}
                  />
                  <Numeric
                    label="이미 낸 금액"
                    ariaLabel={t + "학기 이미 낸 금액"}
                    max={fee}
                    value={term.paidAtEntryKrw ?? 0}
                    onValue={(v) => update({ paidAtEntryKrw: v ?? 0 })}
                  />
                  {term.scholarship && (
                    <Numeric
                      label="장학금"
                      ariaLabel={t + "학기 장학금 금액"}
                      required
                      value={term.scholarshipKrw ?? rule.scholarshipKrw}
                      onValue={(v) => update({ scholarshipKrw: v ?? undefined })}
                    />
                  )}
                </div>
                {amounts ? (
                  <div className="note">
                    {term.status === "pending" && "선발 시 "}더 낼 금액 {won(amounts.due)} · 장학금
                    반영 후 {won(amounts.net)}
                  </div>
                ) : (
                  <p className="error" data-invalid="true" tabIndex={-1}>
                    이미 낸 금액이 입사비보다 커요.
                  </p>
                )}
              </>
            )}
          </section>
        );
      })}
      {involved.some((t) => dorm.terms[t - 1].status !== "excluded") && (
        <section className="card stack">
          <h2>
            <Route />
            입사 후 이동과 생활비
          </h2>
          <RouteFields
            label="수경재"
            route={{ dailyKrw: 0, dailyMin: dorm.dailyMin, overrides: dorm.overrides }}
            dorm
            update={(route) =>
              change((d) => {
                d.input.dorm!.dailyMin = route.dailyMin;
                d.input.dorm!.overrides = route.overrides;
              })
            }
          />
          <MoreCosts>
            <CostOption
              label="수경재 본가 방문 교통비"
              value={dorm.visitsKrw}
              onChange={(v) => change((d) => (d.input.dorm!.visitsKrw = v))}
            />
            <Extras
              scope="수경재"
              items={dorm.extras}
              preview={() => extraPreview(input, areas, "dorm")}
              onChange={(extras) => change((d) => (d.input.dorm!.extras = extras))}
            />
          </MoreCosts>
          <a href={sources.dorm} target="_blank" rel="noreferrer">
            수경재 모집 공지 보기
          </a>
        </section>
      )}
      {(fallbackHome || usesHomeRoute(dorm)) && <HomeFields w={w} change={change} areas={areas} />}
    </>
  );
}

function RoomsStep({
  w,
  areas,
  change,
  add,
  explore,
  openRoom,
  removeRoom,
  showPublic,
  showBoard,
}: Props) {
  const { input } = w;
  const { rent } = input;
  return (
    <>
      <section className="card stack">
        <h2>
          <House />
          자취방 공통 조건
        </h2>
        <Numeric
          label="월 관리비·공과금 공통값"
          value={rent.monthlyBillsKrw}
          onValue={(v) => change((d) => (d.input.rent.monthlyBillsKrw = v))}
          hint="방별로 다른 조건은 계약 수정에서 바꿀 수 있어요."
        />
        <MoreCosts>
          <CostOption
            label="자취 본가 방문 교통비"
            value={rent.visitsKrw}
            onChange={(v) => change((d) => (d.input.rent.visitsKrw = v))}
          />
          <CostOption
            label="첫 이사·중개비"
            value={rent.movingKrw}
            onChange={(v) => change((d) => (d.input.rent.movingKrw = v))}
          />
          <small>
            한 계획에 두 방을 쓰면 공통 방문비는 연간 한 번만, 이사비는 신규 입주마다 적용해요. 방별
            방문비를 쓰면 각 방에서 금액이나 제외 여부를 선택하세요.
          </small>
        </MoreCosts>
        <Fold title="과거 거래 검색 조건" open={input.filter.minSqm > input.filter.maxSqm}>
          <Filters
            filter={input.filter}
            update={(filter) => change((d) => (d.input.filter = filter))}
          />
        </Fold>
        <small>{filterLabel(input.filter)}</small>
        <div className="actions wrap-row">
          <Button onClick={showBoard} aria-haspopup="dialog">
            <House />
            최근 자취방 보기
          </Button>
          <Button variant="outline" onClick={explore}>
            <MapPinned />
            과거 거래에서 찾기
          </Button>
          <Button variant="outline" onClick={add}>
            <PenLine />
            자취방 직접 입력
          </Button>
          <Button variant="secondary" onClick={showPublic} aria-haspopup="dialog">
            공공임대 공고
          </Button>
        </div>
      </section>
      {rent.choices.length > 0 && (
        <section className="card stack">
          <h2>저장한 방 {rent.choices.length}개</h2>
          {rent.choices.map((room) => (
            <div key={room.id} className="inset substack">
              <div className="row wrap-row">
                <strong>{roomLabel(room, areas, w.input.rent.choices)}</strong>
                <small>
                  {room.post
                    ? "학교 게시글 참고"
                    : room.notice
                      ? "공공임대 가정"
                      : room.source.kind === "manual"
                        ? "직접 설정"
                        : "과거 거래 참고"}
                </small>
              </div>
              {quoteNote(room) && <small>{quoteNote(room)}</small>}
              <p>
                {room.sharing && room.sharing.people + "인 공동 자취 · 방 전체 "}보증금{" "}
                {shortWon(room.depositKrw)} · 월세 {shortWon(room.rentKrw)}
              </p>
              <div className="actions wrap-row">
                <Button variant="outline" onClick={() => openRoom(room)}>
                  <PenLine />
                  계약 수정
                </Button>
                <Button variant="outline" onClick={() => openRoom(room, true)}>
                  <Copy />
                  조건 복사
                </Button>
                <Button variant="ghost" className="text-danger" onClick={() => removeRoom(room)}>
                  <Trash2 />
                  삭제
                </Button>
              </div>
            </div>
          ))}
          {selectedInput(w).plans.map((p, i) =>
            p.id.startsWith("mix/") ||
            p.terms.some((l) => l.kind === "dorm" && l.fallback?.kind === "rent") ? (
              <div className="fields" key={p.id}>
                {p.terms.map((l, n) => {
                  const leg = l.kind === "dorm" ? l.fallback : l;
                  if (leg?.kind !== "rent") return null;
                  return (
                    <Select
                      key={n}
                      label={"계획 " + (i + 1) + " · " + (n + 1) + "학기 방"}
                      value={leg.roomId}
                      options={[
                        ["", "선택해 주세요"],
                        ...rent.choices.map(
                          (r) => [r.id, roomLabel(r, areas, w.input.rent.choices)] as const,
                        ),
                      ]}
                      onValue={(id) =>
                        change((d) => {
                          const term = d.input.plans.find((x) => x.id === p.id)!.terms[n];
                          const target = term.kind === "dorm" ? term.fallback : term;
                          if (target?.kind === "rent") {
                            target.roomId = id;
                            delete d.input.plans.find((x) => x.id === p.id)!.passMonths;
                          }
                        })
                      }
                    />
                  );
                })}
              </div>
            ) : null,
          )}
        </section>
      )}
    </>
  );
}
export function Builder(props: Props) {
  const { w, screen, editing, change, areas, back, cancel, commit, next, error } = props;
  const form = useRef<HTMLFormElement>(null);
  const [failure, setFailure] = useState<{ message: string; at: Snapshot }>();
  const issue = failure?.at === w ? failure.message : "";
  const order = steps(w);
  const index = order.indexOf(screen);
  const last = index === order.length - 1;
  const roomFirst = !editing && screen === "schedule" && w.input.rent.choices.length > 0;
  const readyToCompare =
    !editing &&
    screen === "schedule" &&
    order[index + 1] === "rooms" &&
    w.modes.includes("rent") &&
    w.input.rent.choices.length > 0 &&
    selectedInput(w).plans.every((p) =>
      p.terms.every((leg) => leg.kind !== "rent" || !!leg.roomId),
    );
  function submit(skipRooms = false) {
    setFailure(undefined);
    const fail = (message: string, selector: string) => {
      setFailure({ message, at: w });
      reveal(form.current?.querySelector<HTMLElement>(selector) ?? null);
    };
    if (!validate(form.current)) return;
    if (screen === "schedule") {
      if (!w.modes.length && !selectedInput(w).plans.length)
        return fail("비교할 방식을 하나 이상 골라 주세요.", "#modes button");
      if (!attendance(w.input.schedule, rules).days)
        return fail("등교일을 하루 이상 선택해 주세요.", "#days button");
      for (const day of w.input.schedule.add) {
        const times = w.input.schedule.classWindows?.[day <= rules.terms[0].end ? 1 : 2]?.[day];
        if (
          times &&
          times.firstClassMin !== null &&
          times.lastClassMin !== null &&
          times.firstClassMin >= times.lastClassMin
        )
          return fail(
            day + " 보강 종료는 시작보다 늦어야 해요.",
            'input[aria-label="' + day + ' 보강일 마지막 종료"]',
          );
      }
    }
    if (screen === "rooms" && w.input.filter.minSqm > w.input.filter.maxSqm)
      return fail("최소 면적이 최대 면적보다 커요.", 'input[aria-label="최소 면적"]');
    if (last || (skipRooms && readyToCompare)) commit();
    else next(order[index + 1]);
  }
  return (
    <main className="wrap builder workspace">
      <div className="row">
        <Button variant="ghost" onClick={back}>
          <ArrowLeft />
          이전
        </Button>
        {editing && (
          <Button variant="ghost" onClick={cancel}>
            수정 취소
          </Button>
        )}
      </div>
      <div className="step-title">
        <div className="step-bar" aria-hidden="true">
          {order.map((step, i) => (
            <span key={step} className={readyToCompare || i <= index ? "active" : ""} />
          ))}
        </div>
        <small>
          {readyToCompare ? "자취방 선택 완료" : "조건 입력 " + (index + 1) + " / " + order.length}
        </small>
        <h1>{roomFirst ? "등교 요일을 골라요" : titles[screen]}</h1>
        {roomFirst && w.modes.includes("rent") && (
          <small>
            {w.input.rent.choices.length === 1
              ? roomLabel(w.input.rent.choices[0], areas, w.input.rent.choices) +
                " · 월세 " +
                shortWon(w.input.rent.choices[0].rentKrw)
              : "저장한 방 " + w.input.rent.choices.length + "개"}
          </small>
        )}
      </div>
      <form
        ref={form}
        className="stack builder-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {screen === "schedule" ? (
          <FirstStep
            w={w}
            change={change}
            areas={areas}
            showBoard={props.showBoard}
            roomFirst={roomFirst}
          />
        ) : screen === "dorm" ? (
          <DormStep w={w} change={change} areas={areas} />
        ) : (
          <RoomsStep {...props} />
        )}
        {last && (
          <section className="card optional-card">
            <PassConfirmations w={w} change={change} areas={areas} />
            <SharedCharges w={w} change={change} areas={areas} />
          </section>
        )}
        {(issue || error) && (
          <p role="alert" className="warn">
            {issue || error}
          </p>
        )}
        <div className="form-end actions">
          {editing && (
            <Button variant="outline" onClick={cancel}>
              취소
            </Button>
          )}
          <Button size="lg" type="submit" variant={readyToCompare ? "outline" : "primary"}>
            {readyToCompare
              ? "방 조건 수정"
              : last
                ? screen === "rooms" &&
                  !w.input.rent.choices.length &&
                  selectedInput(w).plans.length
                  ? "먼저 결과 보기"
                  : editing
                    ? "변경 적용"
                    : "비교 결과 보기"
                : "다음"}
            {!readyToCompare && <ArrowRight />}
          </Button>
          {readyToCompare && (
            <Button size="lg" onClick={() => submit(true)}>
              바로 비교 <ArrowRight />
            </Button>
          )}
        </div>
      </form>
    </main>
  );
}
