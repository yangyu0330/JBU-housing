import { useState, useMemo, useCallback, useRef } from "react";
import { ArrowRight, ChevronRight, MapPinned, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CheckField, Fold, Numeric, validate } from "@/components/ui/fields";
import type { MarkerGroup } from "@/domain/deals";
import { type SearchFields, hasPrivateText, errorMessages } from "@/lib/ai";
import { canUseMap } from "@/lib/kakao";
import { dayLabels, shortWon } from "@/lib/format";
import { MapView } from "../areas/map";
import { AreaDetail } from "../areas/detail";
import { filterLabel } from "../areas/filters";
import { AreaOverview, campusDistance } from "./area-overview";
import { recommendAreas } from "./areas";
import { noPreference, incompatible, type Preference } from "./state";
import { useDraft } from "./use-ai";
import { Prompt, type Tools } from "./shared";

type AreaResults = ReturnType<typeof recommendAreas>;
type Row = AreaResults["rows"][number];
const sample = "보증금 500만 원, 월세만 50만 원까지. 수업 사이에 집에서 30분 쉬면 좋겠어.";
function AreaMap({ results, select }: { results: AreaResults; select: (row: Row) => void }) {
  const [failed, fail] = useState(false),
    [kakao, enable] = useState(false);
  const [marker, choose] = useState<MarkerGroup>();
  const pick = useCallback((m: MarkerGroup) => choose(m), []);
  const unavailable = useCallback(() => fail(true), []);
  const all = results.markers;
  const current = all.find((m) => m.anchor.label === marker?.anchor.label);
  const covered = results.mapped;
  return (
    <div className="ai-map substack">
      <div className="row wrap-row">
        <strong className="icon-text">
          <MapPinned />
          셔틀 기준점 {covered}건 · 목록 전용 {results.count - covered}건
        </strong>
        {canUseMap && !failed && !!all.length && (
          <Button size="sm" variant="outline" onClick={() => enable(!kakao)}>
            {kakao ? "위치 개요" : "카카오 지도"}
          </Button>
        )}
      </div>
      {failed && <small>지도 연결이 어려워 기준점 개요를 표시해요.</small>}
      {!all.length ? (
        <small>이 조건에 맞는 계약은 기준점이 없는 권역에만 있어요.</small>
      ) : kakao && !failed ? (
        <MapView groups={all} select={pick} onFailure={unavailable} />
      ) : (
        <AreaOverview groups={all} current={current} pick={pick} />
      )}
      {current && (
        <div className="substack">
          <strong>{current.anchor.label}</strong>
          <small role="status">
            중부대 정류장까지 직선 약 {campusDistance(current.anchor)}km · 실제 이동 거리와 시간은
            경로를 확인하세요.
          </small>
          {results.rows
            .filter((r) => r.area.anchor?.label === current.anchor.label)
            .map((row) => (
              <Button variant="outline" key={row.area.areaCode} onClick={() => select(row)}>
                {row.area.name} {row.group.count}건<ChevronRight />
              </Button>
            ))}
        </div>
      )}
      <small>
        기준점은 실제 방 위치나 운행 보장이 아니에요.{" "}
        {kakao && !failed ? "" : "위치 개요는 좌표를 단순화했어요. "}
        <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap 기여자
        </a>
      </small>
    </div>
  );
}
function reason(row: Row) {
  const r = row.match ?? row.rooms[0];
  if (!r) return "저장한 통학 경로 없음";
  return [
    r.name,
    r.window === undefined ? "" : r.window ? "외부 창문 확인" : "열 수 있는 외부 창문 없음",
    r.toSchool !== null ? "등교 " + r.toSchool + "분" : "등교 미확인",
    r.best !== null ? "최장 공강 중 집에서 " + r.best + "분" : "공강 미확인",
    r.conflict
      ? "필수 조건 벗어남"
      : r.rest === false || r.commute === false
        ? "일부 희망과 다름"
        : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function Town({ tools: t }: { tools: Tools }) {
  const { w, data, access } = t;
  const [filter, set] = useState(w.input.filter);
  const [prefs, prefer] = useState<Preference>(w.study?.preferences ?? noPreference);
  const [term, setTerm] = useState("");
  const [source, preview] = useState<SearchFields>();
  const [problem, problemAt] = useState("");
  const [focus, open] = useState("");
  const budget = useRef<HTMLDivElement>(null);
  const [invalid, setInvalid] = useState(false);
  const ai = useDraft(access);
  const result = useMemo(
    () => (data ? recommendAreas(w, data, filter, prefs) : null),
    [w, data, prefs, filter],
  );
  const existing = incompatible(w, data, filter);
  const next = { ...w, input: { ...w.input, filter }, study: { ...w.study, preferences: prefs } };
  function change(text: string) {
    ai.cancel();
    setTerm(text);
    preview(undefined);
    problemAt("");
  }
  async function read() {
    if (hasPrivateText(term)) return problemAt(errorMessages.INVALID_INPUT);
    preview(undefined);
    const res = await ai.request({ task: "search", source: { kind: "text", text: term } });
    if (res?.task === "search") preview(res.draft);
  }
  function previewConditions(d: SearchFields) {
    if (!validate(budget.current)) return;
    set({
      ...filter,
      maxDepositKrw: d.depositKrw ?? filter.maxDepositKrw,
      maxRentKrw: d.basis === "rentOnly" ? (d.rentKrw ?? filter.maxRentKrw) : filter.maxRentKrw,
    });
    prefer({
      ...prefs,
      ...(d.doorMinutes !== null && { doorMinutes: d.doorMinutes, doorPriority: d.doorPriority }),
      ...(d.restMinutes !== null && { restMinutes: d.restMinutes, restPriority: d.restPriority }),
      window: d.window === "unknown" ? prefs.window : d.window,
    });
    change("");
  }
  if (!result || !data)
    return (
      <p className="note">
        과거 계약 자료를 불러오면 동네별로 찾아볼 수 있어요. 시간표와 현장 확인은 계속 사용할 수
        있어요.
      </p>
    );
  const cap = result.commuteLimit;
  const current = result.rows.find((r) => r.area.areaCode === focus);
  const detail = (row: Row) => {
    if (validate(budget.current)) open(row.area.areaCode);
  };
  const rank = (r: Row, why?: string) => (
    <button
      className="ai-area-row"
      key={r.area.areaCode}
      type="button"
      onClick={() => detail(r)}
      aria-haspopup="dialog"
    >
      <span>
        {why && <small className="ai-kicker">{why}</small>}
        <strong>{r.area.name}</strong>
        <small>
          상한 전 중앙값 {shortWon(r.median)} · {r.area.anchor ? "기준점 있음" : "목록 전용"}
        </small>
        {(!!why || !!r.rooms.length) && <small>{reason(r)}</small>}
      </span>
      <span>
        <b>
          {r.group.count} / {r.base}건
        </b>
        <small>
          {r.group.count < 10 ? "소수 사례" : r.group.count < 20 ? "참고용" : "비교 가능"}
        </small>
      </span>
      <ChevronRight />
    </button>
  );
  return (
    <div className="ai-stack">
      <div>
        <h3>어느 동네부터 볼까요?</h3>
        <p className="muted">희망 조건을 적거나 금액을 직접 입력하세요.</p>
      </div>
      {access.flags.text && (
        <>
          <Prompt
            label="방을 고를 때 중요한 조건"
            value={term}
            change={change}
            submit={read}
            busy={ai.busy}
            error={ai.error || problem}
            placeholder={sample}
            action="조건 읽기"
          />
          {!term && (
            <Button size="sm" variant="outline" onClick={() => change(sample)}>
              예문 넣기 · 보증금 500만 원, 월세 50만 원
            </Button>
          )}
        </>
      )}
      {source && (
        <section className="ai-review">
          <strong>AI가 읽은 조건 · 아직 적용 전</strong>
          <p>{source.evidence.map((e) => e.excerpt).join(" / ") || "명확한 조건이 없어요."}</p>
          {source.rentKrw !== null && source.basis !== "rentOnly" ? (
            <p className="warn">
              {shortWon(source.rentKrw)}이 월세만인가요? 과거 거래에는 관리비가 없어 월세 상한을
              따로 입력해야 해요.
            </p>
          ) : (
            <p>
              보증금 {source.depositKrw === null ? "유지" : shortWon(source.depositKrw)} · 월세{" "}
              {source.rentKrw === null ? "유지" : shortWon(source.rentKrw)}
            </p>
          )}
          {source.doorMinutes !== null && (
            <p>
              편도 {source.doorMinutes}분 이내 ·{" "}
              {source.doorPriority === "required" ? "필수" : "희망"}
            </p>
          )}
          {source.restMinutes !== null && (
            <p>
              공강 휴식 {source.restMinutes}분 ·{" "}
              {source.restPriority === "required" ? "필수" : "희망"}
            </p>
          )}
          {(source.window === "required" || source.window === "preferred") && (
            <p>외부 창문 {source.window === "required" ? "필수" : "희망"}</p>
          )}
          {source.issue !== "none" && <small>모호한 조건은 금액과 단위를 다시 확인하세요.</small>}
          <div className="actions">
            <Button variant="outline" onClick={() => preview(undefined)}>
              취소
            </Button>
            {source.rentKrw !== null && source.basis !== "rentOnly" && (
              <Button
                variant="secondary"
                onClick={() => previewConditions({ ...source, basis: "rentOnly" })}
              >
                월세만 맞아요
              </Button>
            )}
            <Button onClick={() => previewConditions(source)}>
              {source.rentKrw !== null && source.basis !== "rentOnly"
                ? "월세 빼고 보기"
                : "이 조건 미리 보기"}
            </Button>
          </div>
        </section>
      )}
      <div
        ref={budget}
        className="substack"
        onChange={(e) => setInvalid(!!e.currentTarget.querySelector("input:invalid"))}
      >
        <div className="ai-two">
          <Numeric
            label="희망 보증금 상한"
            unit="man"
            placeholder="제한 없음"
            value={filter.maxDepositKrw}
            onValue={(maxDepositKrw) => set({ ...filter, maxDepositKrw })}
          />
          <Numeric
            label="희망 월세 상한"
            unit="man"
            placeholder="제한 없음"
            value={filter.maxRentKrw}
            onValue={(maxRentKrw) => set({ ...filter, maxRentKrw })}
          />
        </div>
        <div className="ai-two">
          <div>
            <Numeric
              label="등교 편도 상한"
              unit="min"
              max={1440}
              value={prefs.doorMinutes}
              onValue={(doorMinutes) =>
                prefer({
                  ...prefs,
                  doorMinutes,
                  doorPriority:
                    doorMinutes === null
                      ? "unknown"
                      : prefs.doorPriority === "required"
                        ? "required"
                        : "preferred",
                })
              }
            />
            {prefs.doorMinutes !== null && (
              <CheckField
                checked={prefs.doorPriority === "required"}
                onCheck={(b) => prefer({ ...prefs, doorPriority: b ? "required" : "preferred" })}
              >
                편도 시간 필수
              </CheckField>
            )}
          </div>
          <div>
            <Numeric
              label="공강에 집에서 쉴 시간"
              unit="min"
              max={1440}
              value={prefs.restMinutes}
              onValue={(restMinutes) =>
                prefer({
                  ...prefs,
                  restMinutes,
                  restPriority:
                    restMinutes === null
                      ? "unknown"
                      : prefs.restPriority === "required"
                        ? "required"
                        : "preferred",
                })
              }
            />
            {prefs.restMinutes !== null && (
              <CheckField
                checked={prefs.restPriority === "required"}
                onCheck={(b) => prefer({ ...prefs, restPriority: b ? "required" : "preferred" })}
              >
                공강 휴식 필수
              </CheckField>
            )}
          </div>
        </div>
        <CheckField
          checked={prefs.window === "required"}
          onCheck={(yes) => prefer({ ...prefs, window: yes ? "required" : "irrelevant" })}
        >
          열 수 있는 외부 창문 필수
        </CheckField>
        {!invalid &&
          prefs.restMinutes !== null &&
          (cap ? (
            <div className="ai-review" role="status">
              <strong>
                {cap.term}학기 {dayLabels[cap.day - 1]}요일 · 가장 긴 공강 {cap.minutes}분
              </strong>
              {cap.roundTrip > 0 ? (
                <p>
                  집에서 {prefs.restMinutes}분 쉬고 수업 10분 전에 돌아오려면 왕복 {cap.roundTrip}분
                  이내여야 해요. 양방향이 같다면 편도 {Math.floor(cap.roundTrip / 2)}분까지예요.
                </p>
              ) : (
                <p>희망 휴식과 복귀 여유 10분을 빼면 집에 다녀올 시간이 없어요.</p>
              )}
            </div>
          ) : (
            <small>
              내 한 주에 수업별 시각을 넣으면 공강에 허용되는 왕복 시간도 알 수 있어요. 중간에
              근로가 있는 공강은 빼요.
            </small>
          ))}
        {!invalid && <small>{filterLabel(filter)} · 신규 계약</small>}
        {prefs.window === "required" || prefs.window === "preferred" ? (
          <small>
            창문 유무는 과거 계약에 없어요. 방을 볼 때 확인한 호실만 조건에 반영하고 다른 방은 가격
            기준으로 보여요.
          </small>
        ) : null}
      </div>
      {invalid ? (
        <p role="alert" className="error">
          금액과 시간을 고치면 동네 추천과 지도에 새 조건을 적용해요.
        </p>
      ) : (
        <>
          {existing.length > 0 && (
            <div role="alert" className="warn">
              지금 저장한 방 {existing.length}개가 제외돼요. 조건을 넓히면 이 비교에 추가할 수
              있어요.
            </div>
          )}
          <div>
            <div className="row wrap-row">
              <h3 aria-live="polite">조건에 맞은 계약 {result.count}건</h3>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  set({ ...filter, maxDepositKrw: 5000000, maxRentKrw: 500000 });
                  prefer({ ...prefs, restMinutes: 30, restPriority: "preferred" });
                }}
              >
                500 / 50 예시
              </Button>
            </div>
            {result.picks.length > 0 ? (
              <div className="ai-area-list">{result.picks.map((p) => rank(p.row, p.reason))}</div>
            ) : (
              <p className="note">
                {result.count
                  ? "사례가 적어 추천 순위를 매기기 어려워요. 전체 목록에서 확인하세요."
                  : "상한을 올리거나 일반 지역 화면에서 면적·기간을 넓혀 보세요."}
              </p>
            )}
            <small>
              월세 상한을 적용한 건수 / 상한 전 건수예요. 비율과 건수는 10건 이상인 곳을 비교해요.
              통학은 저장한 방에만 적용하고, 미확인 지역은 가격 참고용으로 남겨요.
            </small>
          </div>
          {result.count > 0 && (
            <>
              <AreaMap results={result} select={detail} />
              <Fold title={`전체 권역 보기 · ${result.rows.length}곳`}>
                {result.rows.map((row) => rank(row))}
              </Fold>
            </>
          )}
          <p className="muted">
            자료 기준일 {data.asOf} · 과거 계약입니다. 공실과 관리비, 실제 출발지와 이동시간은 별도
            확인이 필요해요.
          </p>
          {t.existing && (
            <Button
              disabled={!!existing.length}
              onClick={() => {
                if (validate(budget.current)) t.commit(next, "동네 조건을 반영했어요.");
              }}
            >
              <Check />내 비교에 조건 반영
            </Button>
          )}
          {!t.existing && (
            <small>
              권역을 누른 뒤 과거 거래를 선택하면 방 조건을 확인하고 비교에 추가할 수 있어요.
            </small>
          )}
        </>
      )}
      {t.existing && (
        <Button variant="outline" onClick={() => t.go("week")}>
          저장한 조건으로 한 주 보기
          <ArrowRight />
        </Button>
      )}
      {current && (
        <AreaDetail
          area={current.area}
          group={current.group}
          snapshot={data.snapshotId}
          selectionIssue={
            existing.length
              ? "이 조건으로는 저장한 방이 빠져요. 동네 추천에서 예산을 넓힌 뒤 추가해 주세요."
              : undefined
          }
          deals={result.filtered.deals.filter((d) => d.areaCode === current.area.areaCode)}
          select={(room, blank) => {
            open("");
            if (!existing.length) t.pick(room, next, blank);
          }}
          close={() => open("")}
        />
      )}
    </div>
  );
}
