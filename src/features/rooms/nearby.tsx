import { useRef, useState } from "react";
import { ExternalLink, MapPin, BusFront, ChartNoAxesColumn, ClipboardPaste } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Select } from "@/components/ui/fields";
import { districts as coverage, type District } from "@/lib/housing-market";
import { housingLinks } from "@/lib/housing-links";
import { busAreas, isBusArea, linesFor } from "@/lib/campus-buses";
import type { Neighborhood } from "@/lib/room-address";
import { FacilitiesPanel } from "./facilities-panel";
import { BusRoute, presetBus } from "../mobility/campus-route";
import { MarketPanel, type MarketBudget } from "./market-panel";
import { Launch } from "../assist/launch";
import type { RentalChoice } from "@/domain/types";
import { shortWon } from "@/lib/format";
import { parsePricePair } from "@/lib/room-posts";
import { newRoom, uniqueId } from "../compare/model";

const districts = ["대자동", "고양동", "관산동", "삼송동"];
const map = "https://realty.daangn.com/map/경기도/고양시%20덕양구/";
const campus = "https://vacancy.zaritalk.com/university/중부대학교고양캠퍼스-295";

export type ListingSeed = Pick<Neighborhood, "area" | "bus">;

export function Nearby({
  defaultName,
  choose,
  active,
  current,
  change,
  bring,
  budget,
}: {
  defaultName: string;
  choose: (room: RentalChoice, blank: boolean) => void;
  active: boolean;
  current: Neighborhood;
  change: (next: Neighborhood) => void;
  bring: (seed: ListingSeed) => void;
  budget: MarketBudget & { key: number };
}) {
  const { area, view } = current;
  const top = useRef<HTMLDivElement>(null);
  const bus = current.bus ?? (isBusArea(area) ? presetBus(area) : undefined);
  const setView = (view: Neighborhood["view"]) => change({ ...current, view });
  const setArea = (area: District) => change({ view, area });
  function scrollUp() {
    requestAnimationFrame(() => {
      top.current
        ?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
        ?.focus({ preventScroll: true });
      top.current?.scrollIntoView({ block: "start" });
    });
  }
  const selections: District[] = [...busAreas, ...coverage.filter((a) => !isBusArea(a))];
  const { stop, naver, daangn: link } = housingLinks(area, bus);
  const [raw, setRaw] = useState("");
  const price = parsePricePair(raw);
  const invalid = !!raw.trim() && !price;
  function compare() {
    if (invalid) return;
    const room = newRoom(uniqueId("room"));
    room.name = defaultName;
    room.suggestedBus = bus;
    if (price) Object.assign(room, price);
    choose(room, !price);
  }
  return (
    <div className="stack">
      <div className="substack area-chooser" ref={top}>
        <Select
          label="방을 찾을 동네"
          value={area}
          onValue={setArea}
          options={selections.map(
            (a) => [a, a + (isBusArea(a) ? " · " + linesFor(a).join(" / ") + "번" : "")] as const,
          )}
        />
        <div className="segmented find-views">
          <Toggle pressed={view === "route"} onClick={() => setView("route")}>
            <BusFront />
            통학
          </Toggle>
          <Toggle pressed={view === "market"} onClick={() => setView("market")}>
            <ChartNoAxesColumn />
            실거래
          </Toggle>
          <Toggle pressed={view === "facilities"} onClick={() => setView("facilities")}>
            고시원
          </Toggle>
          <Toggle pressed={view === "links"} onClick={() => setView("links")}>
            매물 찾기
          </Toggle>
        </div>
      </div>
      {active &&
        view === "route" &&
        (bus ? (
          <BusRoute
            key={area}
            initial={bus}
            onChange={(bus) => change({ ...current, bus })}
            initialBound={current.bound}
            onBoundChange={(bound) => change({ ...current, bound })}
          />
        ) : (
          <p className="note">
            등록한 033·85번 대표 정류장이 없는 동네예요. 실제 출발지로 환승 경로를 확인하세요.
          </p>
        ))}
      <MarketPanel
        key={budget.key}
        area={area}
        active={active && view === "market"}
        choose={choose}
        initial={budget}
        bus={bus}
        pick={(area, line) => {
          change({ area, view: "market", bus: line ? { area, line } : undefined });
          scrollUp();
        }}
      />
      {active && view === "facilities" && (
        <FacilitiesPanel
          key={area}
          area={area}
          choose={choose}
          focus={(area) => {
            setArea(area);
            scrollUp();
          }}
          route={(bus) => {
            change({ area, view: "route", bus });
            scrollUp();
          }}
        />
      )}
      <div className="substack">
        <a className="campus-link" href={naver} target="_blank" rel="noreferrer">
          네이버 부동산{stop ? " · " + stop.name + " 주변" : ""} <ExternalLink />
        </a>
        <a className="campus-link" href={link} target="_blank" rel="noreferrer">
          당근부동산 · {area} 원룸 월세 <ExternalLink />
        </a>
        <small>이동한 사이트에서 위치와 월세 필터를 확인하세요.</small>
        <Button onClick={() => bring({ area, bus })}>
          <ClipboardPaste />이 동네에서 본 방 가져오기
        </Button>
      </div>
      <section className="substack">
        <h3>
          <MapPin />
          학교 주변 방 찾기
        </h3>
        <small>새 창에서 매물을 보고, 월세 조건을 아래에 붙여 넣으세요.</small>
        <a className="campus-link" href={campus} target="_blank" rel="noreferrer">
          자리톡 · 중부대 고양캠퍼스 주변 <ExternalLink />
        </a>
        <strong>당근부동산 · 동네별 원룸 월세</strong>
        <div className="district-links">
          {districts.map((area) => (
            <a key={area} href={map + area + "/원룸/월세"} target="_blank" rel="noreferrer">
              {area} <ExternalLink />
            </a>
          ))}
        </div>
        <small>공실과 입주일은 각 매물의 연락처로 확인하세요.</small>
      </section>
      <form
        className="inset substack"
        onSubmit={(event) => {
          event.preventDefault();
          compare();
        }}
      >
        <label className="field">
          보증금 / 월세 (만 원)
          <input
            type="text"
            autoComplete="off"
            maxLength={65}
            value={raw}
            aria-describedby="price-hint"
            aria-invalid={invalid || undefined}
            placeholder="예) 500/45"
            onChange={(event) => setRaw(event.currentTarget.value)}
          />
        </label>
        <div id="price-hint" aria-live="polite">
          {price ? (
            <>
              <strong>
                보증금 {shortWon(price.depositKrw)} · 월세 {shortWon(price.rentKrw)}
              </strong>
              <small className="block">
                12개월 월세만 {shortWon(price.rentKrw * 12)} · 관리비 별도
              </small>
            </>
          ) : invalid ? (
            <small className="error">500/45처럼 보증금과 월세만 입력해 주세요.</small>
          ) : (
            <small>다른 곳에서 본 가격을 붙여 넣거나 다음 화면에서 하나씩 입력하세요.</small>
          )}
        </div>
        <Button type="submit" aria-haspopup="dialog" disabled={invalid}>
          {price ? "이 가격으로 비교" : "방 조건 직접 입력"}
        </Button>
      </form>
      <Launch page="areas">AI 동네 추천 지도</Launch>
    </div>
  );
}
