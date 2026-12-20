import { useRef, useState } from "react";
import { Bell, BellOff, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Confirmation } from "@/components/ui/dialog";
import { CheckField, Numeric, Select, validate } from "@/components/ui/fields";
import { districts, noticeUrl } from "@/lib/housing-market";
import type { RouteAlertPreset } from "@/lib/room-alerts";
import { offerSources, providerName, offerUrl } from "@/lib/route-offers";
import { koreaTime, postUrl } from "@/lib/room-posts";
import { canReach, emptyRules, matchesWatch, watchLines, type AlertRules } from "@/lib/room-alerts";
import type { RoomAlerts } from "./use-room-alerts";

export function AlertsPanel({
  state,
  show,
  preset,
}: {
  state: RoomAlerts;
  show: () => void;
  preset?: RouteAlertPreset;
}) {
  const { watch, posts, notices, offers, failed } = state;
  const [rules, set] = useState<AlertRules>(() => {
    const current = watch?.rules ?? emptyRules;
    return preset ? { ...current, ...preset, routeOffers: true, term: null } : current;
  });
  const [confirm, ask] = useState(false);
  const [message, say] = useState("");
  const [busy, wait] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const supported =
    typeof window !== "undefined" && "Notification" in window && window.isSecureContext;
  const matching = posts.feed?.posts.filter((p) => matchesWatch(p, rules));
  function patch(change: Partial<AlertRules>) {
    set({ ...rules, ...change });
    say("");
  }
  async function save() {
    if (busy || invalid || !validate(panel.current) || !canReach(rules)) return;
    wait(true);
    let desktop = false;
    if (rules.desktop && supported) {
      try {
        desktop = (await Notification.requestPermission()) === "granted";
      } catch {}
    }
    const prefs = { ...rules, desktop };
    if (!panel.current) return;
    state.start(prefs);
    set(prefs);
    say(
      rules.desktop && !desktop
        ? "브라우저 알림을 사용할 수 없어 앱 안에서만 알려드려요."
        : "이제 새로 확인되는 소식부터 알려드려요.",
    );
    wait(false);
  }
  return (
    <div className="stack" ref={panel}>
      {watch && (
        <section className="substack" aria-label="새 소식">
          <div className="row">
            <h3>
              <Bell />새 소식 {watch.events.length}건
            </h3>
            {!!watch.events.length && (
              <Button variant="ghost" size="sm" onClick={state.clear}>
                모두 읽음
              </Button>
            )}
          </div>
          {watch.events.map(({ target, at, label }, i) => (
            <a
              key={i}
              className="inset watch-item"
              target="_blank"
              rel="noreferrer"
              href={
                target.type === "board"
                  ? postUrl(target.id)
                  : target.type === "offer"
                    ? offerUrl(target)
                    : noticeUrl(target)
              }
            >
              <small>{koreaTime(Date.parse(at))} 확인</small>
              <strong>
                {label}
                <ExternalLink />
              </strong>
            </a>
          ))}
          {!watch.events.length && <small>조건을 저장한 뒤 달라진 소식이 여기에 쌓여요.</small>}
        </section>
      )}
      <section className="substack">
        <h3>새 방 알림 조건</h3>
        {preset && (
          <small>
            노선 매물에서 선택한 조건을 채웠어요. 계약기간은 비워 뒀어요. 저장하면 학교 글과 노선
            매물 알림에 함께 적용돼요.
          </small>
        )}
        <fieldset disabled={busy} className="substack min-w-0">
          <div
            className="fields"
            onChange={(e) => {
              setInvalid(!!e.currentTarget.querySelector("input:invalid"));
              say("");
            }}
          >
            <Select
              label="찾는 동네"
              value={rules.area ?? ""}
              options={[["", "전체"], ...districts.map((d) => [d, d] as const)]}
              onValue={(area) => patch({ area: area || null })}
            />
            <Select
              label="통학 노선"
              value={rules.line ?? ""}
              options={[["", "전체"], ...watchLines.map((l) => [l, l + "번"] as const)]}
              onValue={(line) => patch({ line: line || null })}
            />
            <Numeric
              label="최대 보증금"
              value={rules.deposit}
              unit="man"
              max={1000000000}
              placeholder="제한 없음"
              onValue={(deposit) => patch({ deposit })}
            />
            <Numeric
              label="최대 월세"
              value={rules.rent}
              unit="man"
              min={1}
              max={10000000}
              placeholder="제한 없음"
              onValue={(rent) => patch({ rent })}
            />
            <Numeric
              label="희망 계약기간"
              unit="months"
              value={rules.term}
              max={120}
              placeholder="제한 없음"
              onValue={(term) => patch({ term })}
            />
          </div>
          {!canReach(rules) && (
            <p role="alert" className="error">
              선택한 동네에 연결한 노선이 아니에요. 동네나 노선을 바꿔 주세요.
            </p>
          )}
          {!invalid && matching && (
            <small role="status">
              학교 게시판에서 현재 일치하는 글 {matching.length}건 · 월세는 관리비 제외, 통학은
              동네의 대표 정류장 기준이에요.
            </small>
          )}
          <small>
            입력한 항목이 빠진 글은 제외해요. 찜한 글의 월세 인하·마감 표시는 조건과 관계없이
            알려드려요.
          </small>
          <CheckField
            checked={rules.routeOffers ?? false}
            onCheck={(routeOffers) => patch({ routeOffers })}
          >
            노선 매물에서 새로 찾은 글과 월세 인하도 받기
          </CheckField>
          {rules.routeOffers && (
            <Select
              label="등하교 정류장 거리"
              value={rules.routeWide ? "1000" : "600"}
              options={[
                ["600", "양쪽 모두 직선 600m 이내"],
                ["1000", "양쪽 모두 직선 1km 이내"],
              ]}
              onValue={(v) => patch({ routeWide: v === "1000" })}
            />
          )}
          {rules.routeOffers && (
            <small>
              {rules.term !== null
                ? "노선 매물에는 계약기간 정보가 없어 기간 조건을 비워야 알림을 받을 수 있어요."
                : "위시스 월세와 잘방 숙소를 확인해요. 예산을 정하면 가격이 확인된 월세만 알려드려요."}
            </small>
          )}
          <CheckField
            checked={rules.publicNotices}
            onCheck={(publicNotices) => patch({ publicNotices })}
          >
            고양·양주 LH 새 공고와 변경도 받기 (위 조건과 별도)
          </CheckField>
          {supported && (
            <CheckField checked={rules.desktop} onCheck={(desktop) => patch({ desktop })}>
              앱을 열어 둔 동안 브라우저 알림도 받기
            </CheckField>
          )}
        </fieldset>
        <small>
          알림 조건과 최근 변경 내역 최대 25건을 이 브라우저에 보관해요. 앱을 열거나 보고 있을 때
          15분마다 갱신을 확인해요. 가져온 개인 링크는 자동으로 조회하지 않아요.
        </small>
        {(posts.error ||
          posts.feed?.partial ||
          posts.feed?.stale ||
          (rules.routeOffers &&
            (offers.failed ||
              offers.data?.stale ||
              (offers.data &&
                Object.values(offers.data.providers).some(
                  (r) => !r || (r.partial && !r.rotating) || r.stale,
                )))) ||
          (rules.publicNotices &&
            (notices.failed || notices.data?.partial || notices.data?.stale))) && (
          <p className="warn">
            일부 출처를 확인할 수 없어요. 해당 출처가 정상화된 뒤 변경을 확인해요.
          </p>
        )}
        {watch?.rules.routeOffers &&
          offerSources.map((source) =>
            !watch[source] ? (
              <small key={source}>
                {providerName[source]} 알림 기준 대기 중 · 처음 확인한 목록부터 비교해요.
              </small>
            ) : watch[source]?.incompleteSince ? (
              <small key={source}>
                {providerName[source]} 순차 확인 중 · 이전 글은 중복해서 알리지 않고 확인된 월세
                변화부터 알려드려요.
              </small>
            ) : null,
          )}
        {failed ? (
          <p className="warn" role="alert">
            이 기기에 변경을 저장하지 못했어요. 이전 설정이 남아 있을 수 있어요.
          </p>
        ) : (
          message && (
            <p role="status" className="note">
              {message}
            </p>
          )
        )}
        <Button onClick={save} disabled={busy || invalid || !canReach(rules)}>
          <Bell />
          {watch ? "알림 조건 변경" : "맞춤 알림 켜기"}
        </Button>
        {watch && (
          <Button variant="ghost" disabled={busy} onClick={() => ask(true)}>
            <BellOff />
            알림 끄고 기록 삭제
          </Button>
        )}
        <Button variant="outline" onClick={show}>
          {preset ? "노선 매물로 돌아가기" : "모집 글 보러 가기"}
        </Button>
      </section>
      {confirm && (
        <Confirmation
          title="알림을 끌까요?"
          description="알림 설정과 새 소식만 지워요. 찜과 보관한 방은 유지해요."
          action="알림 끄기"
          onClose={() => ask(false)}
          onConfirm={() => {
            state.stop();
            set(emptyRules);
            say("");
            ask(false);
          }}
        />
      )}
    </div>
  );
}
