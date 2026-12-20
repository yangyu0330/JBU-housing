import { useRef, useState } from "react";
import { Bookmark, ChevronRight, ExternalLink, RefreshCw, SlidersHorizontal } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Confirmation, Modal } from "@/components/ui/dialog";
import { Numeric, validate } from "@/components/ui/fields";
import type { RentalChoice } from "@/domain/types";
import { shortWon } from "@/lib/format";
import {
  ageInDays,
  goyangBoard,
  koreaTime,
  matchingPosts,
  postDays,
  postName,
  postUrl,
  sameOption,
  type AdvertisedPrice,
  type RoomPost,
} from "@/lib/room-posts";
import { firstYm } from "@/config";
import { newRoom, nextRoomName, presetSpan, uniqueId } from "../compare/model";
import { districtFor, type District } from "@/lib/housing-market";
import { isBusArea, linesFor } from "@/lib/campus-buses";
import type { RoomAlerts } from "./use-room-alerts";
import type { RouteAlertPreset } from "@/lib/room-alerts";
import type { RouteView } from "@/lib/route-offers";
import { RouteOffersPanel } from "./route-offers-panel";
import { AlertsPanel } from "./alerts-panel";
import { ListingImport } from "./listing-import";
import { NoticesPanel } from "./notices-panel";
import { Nearby, type ListingSeed } from "./nearby";
import type { Neighborhood } from "@/lib/room-address";
import { facilities } from "@/lib/facilities";
import type { MarketBudget } from "./market-panel";

type Props = {
  alerts: RoomAlerts;
  tab: BoardTab;
  setTab: (tab: BoardTab) => void;
  nearby: Neighborhood;
  change: (value: Neighborhood) => void;
  routeView: RouteView;
  onRouteChange: (view: RouteView) => void;
  close: () => void;
  rooms: RentalChoice[];
  choose: (room: RentalChoice, blank: boolean) => void;
};

function RoomCard({
  post,
  age,
  saved,
  toggle,
  rooms,
  choose,
  travel,
}: Pick<Props, "rooms" | "choose"> & {
  travel: (area: District) => void;
  post: RoomPost;
  age: number;
  saved: boolean;
  toggle: () => void;
}) {
  const name = postName(post);
  const area = districtFor(post.location);
  function select(price?: AdvertisedPrice) {
    const existing = rooms.find((r) => sameOption(r.post, post, price));
    const label = price ? "월 " + shortWon(price.rentKrw) : "가격 미정";
    const action = existing ? "담은 조건 수정" : price ? "이 조건으로 비교" : "가격 직접 입력";
    function pick() {
      if (existing) return choose(existing, false);
      const room = newRoom(uniqueId("room"));
      room.post = {
        id: post.id,
        posted: post.posted,
        location: post.location,
        termMonths: post.termMonths,
        price,
      };
      if (post.termMonths && post.termMonths <= 36)
        room.spans = [presetSpan(firstYm + "-01", post.termMonths)];
      const variant =
        price?.window === "창문 없음"
          ? "창문 없는 방"
          : price?.window === "창문 있음"
            ? "창문 있는 방"
            : "";
      room.name = name + (variant ? " · " + variant : "");
      if (price) {
        room.depositKrw = price.depositKrw;
        room.rentKrw = price.rentKrw;
      }
      choose(room, !price);
    }
    return (
      <div className="post-offer" key={JSON.stringify(price) ?? "unknown"}>
        {price ? (
          <>
            <div className="row wrap-row">
              <strong>{label}</strong>
              {price.window && <span>{price.window}</span>}
            </div>
            <small>
              보증금 {shortWon(price.depositKrw)} · 12개월 월세만 {shortWon(price.rentKrw * 12)}
            </small>
          </>
        ) : (
          <>
            <strong>가격 미정</strong>
            <small>원문에서 보증금과 월세를 확인해 주세요.</small>
          </>
        )}
        <Button
          variant={price && !existing ? "primary" : "outline"}
          onClick={pick}
          aria-label={[name, price?.window, label, action].filter(Boolean).join(" ")}
          aria-haspopup="dialog"
        >
          {action} <ChevronRight />
        </Button>
      </div>
    );
  }
  return (
    <article className="post-card" aria-label={name}>
      <div className="row">
        <div>
          <small>
            {age === 0 ? "오늘" : age === 1 ? "어제" : age + "일 전"} 등록 · {post.posted}
          </small>
          <h3>{name}</h3>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="star-post"
          onClick={toggle}
          aria-pressed={saved}
          aria-label={name + " 찜"}
        >
          <Bookmark fill={saved ? "currentColor" : "none"} />
        </Button>
      </div>
      {area && isBusArea(area) && (
        <Button className="bus-jump" size="sm" variant="ghost" onClick={() => travel(area)}>
          {area} · {linesFor(area).join(" / ")}번 통학 보기 <ChevronRight />
        </Button>
      )}
      {post.termMonths && <small>계약기간 {post.termMonths}개월</small>}
      <div className="post-offers">
        {post.options.length ? post.options.map((p) => select(p)) : select()}
      </div>
      <a className="board-link" href={postUrl(post.id)} target="_blank" rel="noreferrer">
        모집 글 원문 보기 <ExternalLink />
      </a>
      {!!post.earlier.length && (
        <details className="earlier-posts">
          <summary>주소와 가격이 같은 이전 글 {post.earlier.length}건</summary>
          {post.earlier.map((id, index) => (
            <a className="board-link" key={id} href={postUrl(id)} target="_blank" rel="noreferrer">
              이전 글 {index + 1} 원문 보기 <ExternalLink />
            </a>
          ))}
        </details>
      )}
    </article>
  );
}

const noBudget = { deposit: null, rent: null };
export type BoardTab = "route" | "school" | "nearby" | "import" | "lh" | "alerts";
export function RoomBoard({
  close,
  rooms,
  choose,
  alerts,
  routeView,
  onRouteChange,
  tab,
  setTab,
  nearby,
  change,
}: Props) {
  const [alertFromSearch, presetAlerts] = useState<RouteAlertPreset>();
  const [seed, applySeed] = useState<ListingSeed>();
  const [budget, applyBudget] = useState<MarketBudget & { key: number }>({ ...noBudget, key: 0 });
  const count = alerts.watch?.events.length ?? 0;
  const menu = useRef<HTMLDivElement>(null);
  function jump(to: BoardTab) {
    setTab(to);
    menu.current?.scrollIntoView({ block: "nearest" });
    menu.current?.querySelector<HTMLButtonElement>('[data-dest="' + to + '"]')?.focus();
  }
  const tabs: [BoardTab, string][] = [
    ["route", "노선 매물"],
    ["school", "학교 모집 글"],
    ["nearby", "동네별로 찾기"],
    ["lh", "공공임대"],
    ["import", "매물 가져오기"],
    ["alerts", "맞춤 알림" + (count ? " " + count : "")],
  ];
  return (
    <Modal title="최근 자취방 보기" onClose={close} wide>
      <div className="stack">
        <div
          ref={menu}
          className="segmented room-sources"
          role="group"
          aria-label="자취방 찾는 방법"
        >
          {tabs.map(([id, label]) => (
            <Toggle
              key={id}
              data-dest={id}
              pressed={tab === id}
              onClick={() => {
                presetAlerts(undefined);
                setTab(id);
              }}
            >
              {label}
            </Toggle>
          ))}
        </div>
        <div hidden={tab !== "route"}>
          <RouteOffersPanel
            active={tab === "route"}
            view={routeView}
            onChange={onRouteChange}
            feed={alerts.offers}
            rooms={rooms}
            choose={choose}
            travel={(bus) => {
              change({ area: bus.area, view: "route", bus });
              jump("nearby");
            }}
            school={() => jump("school")}
            directory={(area) => {
              change({ area, view: "facilities" });
              jump("nearby");
            }}
            notify={(preset) => {
              presetAlerts(preset);
              jump("alerts");
            }}
          />
        </div>
        <div hidden={tab !== "school"}>
          <SchoolPosts
            rooms={rooms}
            choose={choose}
            alerts={alerts}
            compareAreas={(limits) => {
              applyBudget((prev) => ({ ...limits, key: prev.key + 1 }));
              change({ ...nearby, view: "market" });
              jump("nearby");
            }}
            travel={(area) => {
              change({ area, view: "route" });
              jump("nearby");
            }}
            more={() => {
              change({ area: "화정동", view: "facilities" });
              jump("nearby");
            }}
          />
        </div>
        <div hidden={tab !== "nearby"}>
          <Nearby
            current={nearby}
            budget={budget}
            change={change}
            active={tab === "nearby"}
            defaultName={nextRoomName(rooms)}
            choose={choose}
            bring={(seed) => {
              applySeed(seed);
              jump("import");
            }}
          />
        </div>
        <div hidden={tab !== "import"}>
          <ListingImport rooms={rooms} choose={choose} active={tab === "import"} seed={seed} />
        </div>
        {tab === "lh" && <NoticesPanel source={alerts.notices} choose={choose} />}
        {tab === "alerts" && (
          <AlertsPanel
            state={alerts}
            preset={alertFromSearch}
            show={() => jump(alertFromSearch ? "route" : "school")}
          />
        )}
      </div>
    </Modal>
  );
}

function SchoolPosts({
  rooms,
  choose,
  alerts,
  travel,
  more,
  compareAreas,
}: Pick<Props, "rooms" | "choose" | "alerts"> & {
  travel: (area: District) => void;
  more: () => void;
  compareAreas: (limits: MarketBudget) => void;
}) {
  const { feed, observedAt, error, loading, retry } = alerts.posts;
  const { ids, failed, save } = alerts.favorites;
  const [savedOnly, setSavedOnly] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const budgetFields = useRef<HTMLDivElement>(null);
  const [month, setMonth] = useState(false);
  const [showBudget, setShowBudget] = useState(false);
  const [budget, setBudget] = useState<{ deposit: number | null; rent: number | null }>(noBudget);
  const [reset, setReset] = useState(0);
  const [invalid, flag] = useState(false);
  const withBudget = budget.deposit !== null || budget.rent !== null;
  const posts = feed?.posts ?? [];
  const isSaved = (post: RoomPost) => [post.id, ...post.earlier].some((id) => ids.includes(id));
  const age = (post: RoomPost) => ageInDays(post.posted, observedAt ?? 0);
  const pool = posts.filter((post) => (!savedOnly || isSaved(post)) && (!month || age(post) < 30));
  const visible = invalid ? [] : matchingPosts(pool, budget);
  const unpriced = pool.filter((post) => !post.options.length).length;
  const count = posts.filter(isSaved).length;
  function clearBudget() {
    flag(false);
    setBudget(noBudget);
    setReset((n) => n + 1);
  }
  function toggle(post: RoomPost) {
    save(
      isSaved(post)
        ? ids.filter((id) => id !== post.id && !post.earlier.includes(id))
        : [...ids.slice(-99), post.id],
    );
  }
  function manual() {
    const room = newRoom(uniqueId("room"));
    room.name = nextRoomName(rooms);
    choose(room, true);
  }
  return (
    <div className="stack room-board">
      <div className="board-lead">
        <p>중부대 고양 게시판 · 최근 {postDays}일</p>
        <small>모집 글이에요. 공실·관리비·입주일은 원문에서 확인하세요.</small>
        <div className="row wrap-row">
          {feed && <small>게시판 확인 {koreaTime(Date.parse(feed.checkedAt))} (한국)</small>}
          <a className="board-link" href={goyangBoard} target="_blank" rel="noreferrer">
            학교 게시판 <ExternalLink />
          </a>
        </div>
      </div>
      <div className="segmented bus-shortcuts" role="group" aria-label="정류장으로 바로 찾기">
        <Button size="sm" variant="outline" onClick={() => travel("삼송동")}>
          033번 · 삼송역 <ChevronRight />
        </Button>
        <Button size="sm" variant="outline" onClick={() => travel("화정동")}>
          85번 · 화정역 <ChevronRight />
        </Button>
      </div>
      {loading && (
        <p className="pending" role="status">
          고양 게시글을 확인하고 있어요.
        </p>
      )}
      {(error || feed?.stale || feed?.partial) && (
        <div className="warn substack" role="status">
          <p>
            {error
              ? "목록을 불러오지 못했어요. 학교 게시판을 열거나 직접 입력할 수 있어요."
              : feed?.stale
                ? "갱신이 지연돼 마지막으로 확인한 목록을 보여드려요."
                : "일부 글만 확인했어요. 전체 글은 학교 게시판에서 볼 수 있어요."}
          </p>
          <Button size="sm" variant="outline" disabled={loading} onClick={retry}>
            <RefreshCw /> 목록 다시 읽기
          </Button>
        </div>
      )}
      {feed && (
        <>
          <div className="substack">
            <div className="segmented board-filters">
              <Toggle pressed={month} onClick={() => setMonth(!month)}>
                최근 30일
              </Toggle>
              <Toggle pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}>
                <Bookmark />찜 {count}
              </Toggle>
              <Button
                variant={withBudget || showBudget ? "secondary" : "outline"}
                aria-expanded={showBudget}
                onClick={() => {
                  if (!showBudget || validate(budgetFields.current)) setShowBudget(!showBudget);
                }}
              >
                <SlidersHorizontal />
                예산
              </Button>
            </div>
            <div ref={budgetFields} hidden={!showBudget}>
              <div
                className="fields"
                key={reset}
                onChange={(e) => flag(!!e.currentTarget.querySelector("input:invalid"))}
              >
                <Numeric
                  label="보증금 상한"
                  value={budget.deposit}
                  placeholder="제한 없음"
                  unit="man"
                  onValue={(deposit) => setBudget({ ...budget, deposit })}
                />
                <Numeric
                  label="월세 상한"
                  value={budget.rent}
                  placeholder="제한 없음"
                  unit="man"
                  onValue={(rent) => setBudget({ ...budget, rent })}
                />
              </div>
            </div>
            {invalid && (
              <div className="row">
                <strong role="status">예산을 고치면 모집 글을 다시 보여 드려요.</strong>
                <Button size="sm" variant="ghost" onClick={clearBudget}>
                  예산 초기화
                </Button>
              </div>
            )}
            {!invalid && withBudget && (
              <div className="row">
                <small>
                  {[
                    budget.deposit !== null && "보증금 " + shortWon(budget.deposit),
                    budget.rent !== null && "월세 " + shortWon(budget.rent),
                  ]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  이하
                </small>
                <Button size="sm" variant="ghost" onClick={clearBudget}>
                  예산 초기화
                </Button>
              </div>
            )}
            {!invalid && (
              <div role="status" className="board-count">
                <strong>모집 글 {visible.length}건</strong> · 최신순
                {withBudget && unpriced > 0 && <small>가격 미정 {unpriced}건 제외</small>}
              </div>
            )}
            {!invalid && withBudget && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (validate(budgetFields.current)) compareAreas(budget);
                }}
              >
                이 예산으로 033·85번 주변 실거래 비교 <ChevronRight />
              </Button>
            )}
            {failed && (
              <small role="status">
                브라우저 저장이 꺼져 있어 이 창을 닫으면 찜 변경이 사라져요.
              </small>
            )}
          </div>
          {visible.map((post) => (
            <RoomCard
              key={post.id}
              post={post}
              travel={travel}
              age={age(post)}
              rooms={rooms}
              choose={choose}
              saved={isSaved(post)}
              toggle={() => toggle(post)}
            />
          ))}
          {!invalid && !visible.length && (
            <div className="inset substack">
              <strong>
                {!posts.length && feed.partial
                  ? "일부 글을 읽지 못해 현재 모집 건수를 알 수 없어요."
                  : !posts.length
                    ? "최근 고양 모집 글이 없어요."
                    : savedOnly && !count
                      ? "최근 글 중 찜한 방이 없어요."
                      : "조건에 맞는 모집 글이 없어요."}
              </strong>
              {!!posts.length && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setMonth(false);
                    setSavedOnly(false);
                    clearBudget();
                  }}
                >
                  전체 글 보기
                </Button>
              )}
            </div>
          )}
          <small>
            찜은 이 브라우저에 글 번호만 저장해요. 삭제되거나 90일이 지난 글은 목록에서 빠져요.
          </small>
          {!!ids.length && savedOnly && (
            <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)}>
              이 브라우저의 찜 모두 지우기
            </Button>
          )}
        </>
      )}
      {confirmClear && (
        <Confirmation
          title="찜한 글을 모두 지울까요?"
          description="지금 목록에 없는 이전 글의 찜도 지워져요. 비교에 담은 방은 유지해요."
          action="찜 모두 지우기"
          onClose={() => setConfirmClear(false)}
          onConfirm={() => {
            save([]);
            setConfirmClear(false);
          }}
        />
      )}
      <Button variant="secondary" onClick={more}>
        033·85번 주변 고시원 주소 {facilities().length}곳 보기 <ChevronRight />
      </Button>
      <Button variant="outline" onClick={manual} aria-haspopup="dialog">
        다른 곳에서 본 방 직접 입력
      </Button>
    </div>
  );
}
