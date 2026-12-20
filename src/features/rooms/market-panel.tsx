import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Numeric, Select } from "@/components/ui/fields";
import {
  homeTypes,
  molitPage,
  type Contract,
  type District,
  type MarketFeed,
} from "@/lib/housing-market";
import type { ListingFields } from "@/lib/listing-import";
import { shortWon } from "@/lib/format";
import { koreaTime } from "@/lib/room-posts";
import type { RentalChoice } from "@/domain/types";
import { newRoom, uniqueId } from "../compare/model";
import { useMarket } from "./use-public-data";
import {
  busAreas,
  campusRoute,
  linesFor,
  type BusArea,
  type BusLine,
  type BusPick,
} from "@/lib/campus-buses";

const terms = [
  ["", "전체"],
  ["6", "6개월"],
  ["12", "12개월"],
  ["24", "24개월"],
] as const;

function Source({ data }: { data: MarketFeed }) {
  return (
    <small>
      <a className="inline-source" href={molitPage} target="_blank" rel="noreferrer">
        국토부 자료 <ExternalLink />
      </a>{" "}
      · {data.from} ~ {data.to} 계약 · {koreaTime(Date.parse(data.checkedAt))} 확인
      {data.stale && <span className="error"> · 갱신 지연</span>}
      <span className="block">
        10~33㎡ 신규 월세예요. 계약·전용 면적 기준이 다르며 관리비는 빠져 있어요. 신고·정정에 따라
        바뀔 수 있어요.
      </span>
    </small>
  );
}
function Failure({ retry }: { retry: () => void }) {
  return (
    <div className="substack">
      <small>최근 계약 자료를 불러오지 못했어요. 기존 지역별 실거래는 계속 볼 수 있어요.</small>
      <Button variant="outline" size="sm" onClick={retry}>
        계약 자료 다시 읽기
      </Button>
    </div>
  );
}
function summary(deals: Contract[]) {
  if (deals.length < 5) return "비슷한 사례가 적어 중간값을 생략했어요.";
  const rents = deals.map((d) => d.rentKrw).sort((a, b) => a - b);
  const mid = Math.floor(rents.length / 2);
  const median = (rents[mid] + rents[Math.floor((rents.length - 1) / 2)]) / 2;
  return "월세 중간값 " + shortWon(median);
}
export function DealComparison({ fields }: { fields: ListingFields }) {
  const { area, depositKrw, months, sqm, type } = fields;
  const canCompare = !["고시원", "고시텔", "원룸텔", "아파트", "하숙"].includes(type);
  const { data, loading, retry } = useMarket(canCompare);
  if (!canCompare) return <small>이 주거 유형과 직접 비교할 계약 표본이 없어요.</small>;
  if (loading) return <small role="status">주변 계약 사례를 불러오고 있어요.</small>;
  if (!data) return <Failure retry={retry} />;
  const office = type === "오피스텔";
  const district = data.deals.filter((d) => d.area === area);
  const sameDeposit = district.filter((d) => depositKrw === null || d.depositKrw === depositKrw);
  const similarTerms = sameDeposit.filter((d) => months === null || months === d.months);
  const pool = similarTerms.filter(
    (d) =>
      (office ? d.house === "오피스텔" : d.house !== "오피스텔") &&
      (sqm === null || (d.house !== "단독다가구" && Math.abs(d.sqm - sqm) <= 3)),
  );
  const alternatives = [
    { title: "주택 유형·면적 제한 풀기", deals: similarTerms },
    { title: "계약기간도 제한 없이 보기", deals: sameDeposit },
    { title: area + "의 전체 표본 보기", deals: district },
  ].filter(
    (candidate, i, options) =>
      candidate.deals.length > (i === 0 ? pool : options[i - 1].deals).length,
  );
  return (
    <div className="inset substack">
      <strong>
        {area} 과거 계약 {pool.length}건
      </strong>
      <small>
        {[
          office ? "오피스텔" : sqm !== null ? "연립·다세대" : "단독·다가구와 연립·다세대",
          months && months + "개월",
          depositKrw !== null && "같은 보증금",
          sqm !== null && "전용 ±3㎡",
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {pool.length ? <p>{summary(pool)}</p> : <small>이 조건과 일치하는 계약이 없어요.</small>}
      {pool.length < 5 && alternatives.length > 0 && (
        <details className="route-details" key={[area, depositKrw, months, sqm, type].join("/")}>
          <summary>조건을 넓혀 {area} 시세 보기</summary>
          <div className="substack">
            <small>
              아래로 갈수록 조건을 더 넓혀요. 위 사례와 중복되며 현재 매물 수와는 달라요.
            </small>
            {alternatives.map(({ title, deals }) => (
              <div className="substack" key={title}>
                <strong>
                  {title} · {deals.length}건
                </strong>
                <small>{summary(deals)}</small>
              </div>
            ))}
          </div>
        </details>
      )}
      <Source data={data} />
    </div>
  );
}
export type MarketBudget = { deposit: number | null; rent: number | null };

function OtherAreas({
  deals,
  area,
  pick,
}: {
  deals: Contract[];
  area: District;
  pick: (area: BusArea, line?: BusLine) => void;
}) {
  const [line, change] = useState<BusLine | undefined>();
  const alternatives = busAreas
    .filter((a) => a !== area && (!line || linesFor(a).includes(line)))
    .map((a) => ({
      name: a,
      matching: deals.filter((d) => d.area === a),
    }))
    .filter((result) => result.matching.length > 0)
    .sort((a, b) => b.matching.length - a.matching.length);
  return (
    <details className="route-details compare-neighborhoods">
      <summary>같은 조건으로 통학권 비교 · 다른 동네 {alternatives.length}곳</summary>
      <div className="substack">
        <div className="segmented">
          <Toggle size="sm" pressed={!line} onClick={() => change(undefined)}>
            전체
          </Toggle>
          <Toggle size="sm" pressed={line === "033"} onClick={() => change("033")}>
            033번
          </Toggle>
          <Toggle size="sm" pressed={line === "85"} onClick={() => change("85")}>
            85번
          </Toggle>
        </div>
        <small>
          조건에 맞는 과거 계약이 많은 순이에요. 동네 전체 표본이라 정류장까지 거리는 방마다 달라요.
        </small>
        {alternatives.length === 0 && <small>이 조건에 맞는 다른 동네의 계약이 없어요.</small>}
        {alternatives.map(({ name, matching }) => {
          const routes = line ? [line] : linesFor(name);
          return (
            <div className="market-row" key={name}>
              <div>
                <strong>
                  {name} · {matching.length}건
                </strong>
                <small className="block">
                  {routes
                    .map((l) => l + "번 " + campusRoute({ area: name, line: l }, "to").start.name)
                    .join(" / ")}
                </small>
                {matching.length >= 5 && <small className="block">{summary(matching)}</small>}
              </div>
              <Button size="sm" variant="outline" onClick={() => pick(name, line)}>
                {name} 보기
              </Button>
            </div>
          );
        })}
      </div>
    </details>
  );
}

export function MarketPanel({
  area,
  choose,
  initial,
  active,
  pick,
  bus,
}: {
  area: District;
  choose: (r: RentalChoice, blank: boolean) => void;
  initial: MarketBudget;
  active: boolean;
  pick: (area: BusArea, line?: BusLine) => void;
  bus?: BusPick;
}) {
  const { data, loading, retry } = useMarket(active);
  const [term, setTerm] = useState("");
  const [home, setHome] = useState("");
  const [deposit, setDeposit] = useState(initial.deposit);
  const [rent, setRent] = useState(initial.rent);
  const [count, show] = useState(5);
  const [invalid, flag] = useState(false);
  const [reset, resetInputs] = useState(0);
  if (!active) return null;
  if (loading) return <small role="status">국토부 최근 계약을 확인하고 있어요.</small>;
  if (!data) return <Failure retry={retry} />;
  const matches = data.deals.filter(
    (d) =>
      (!home || d.house === home) &&
      (!term || d.months === Number(term)) &&
      (deposit === null || d.depositKrw <= deposit) &&
      (rent === null || d.rentKrw <= rent),
  );
  const pool = matches.filter((d) => d.area === area);
  function applyPrice(d: Contract) {
    const room = newRoom(uniqueId("room"));
    room.name = area + " 과거 계약 " + shortWon(d.rentKrw);
    room.depositKrw = d.depositKrw;
    room.rentKrw = d.rentKrw;
    room.monthlyBillsKrw = null;
    room.market = d;
    room.suggestedBus = bus;
    choose(room, false);
  }
  return (
    <section className="substack">
      <h3>{area} 최근 90일 계약</h3>
      <p className="muted">이미 계약된 가격을 참고해요. 현재 빈방 수와는 별개예요.</p>
      <div
        className="fields"
        key={reset}
        onChange={(e) => flag(!!e.currentTarget.querySelector("input:invalid"))}
      >
        <Select
          label="주택 유형"
          value={home}
          options={[["", "전체"], ...homeTypes.map((h) => [h, h] as const)]}
          onValue={setHome}
        />
        <Select label="계약기간" value={term} options={terms} onValue={setTerm} />
        <Numeric
          label="보증금 한도"
          unit="man"
          value={deposit}
          placeholder="전체"
          onValue={setDeposit}
        />
        <Numeric label="월세 한도" unit="man" value={rent} placeholder="전체" onValue={setRent} />
      </div>
      {invalid ? (
        <div className="inset substack">
          <strong role="status">금액을 고치면 계약 사례를 다시 보여 드려요.</strong>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDeposit(null);
              setRent(null);
              flag(false);
              resetInputs((n) => n + 1);
            }}
          >
            한도 초기화
          </Button>
        </div>
      ) : (
        <>
          <div role="status">
            <strong>신규 계약 {pool.length}건</strong>
            {pool.length > 0 && <small> · {summary(pool)}</small>}
          </div>
          <OtherAreas
            key={area}
            deals={matches}
            area={area}
            pick={(area, line) => {
              show(5);
              pick(area, line);
            }}
          />
          {!pool.length && (
            <small>해당 조건의 계약 표본이 없어요. 가격이나 기간을 넓혀 보세요.</small>
          )}
          {pool.slice(0, count).map((d, i) => (
            <div key={i} className="market-row">
              <div>
                <strong>
                  보증금 {shortWon(d.depositKrw)} · 월 {shortWon(d.rentKrw)}
                </strong>
                <small className="block">
                  {d.signedOn} · {d.house} {d.house === "단독다가구" ? "계약" : "전용"} {d.sqm}㎡ ·{" "}
                  {d.months ? d.months + "개월" : "기간 미상"}
                </small>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => applyPrice(d)}
                aria-label={
                  d.signedOn + " " + d.house + " 월 " + shortWon(d.rentKrw) + " 가격으로 계산"
                }
              >
                가격으로 계산
              </Button>
            </div>
          ))}
          {pool.length > count && (
            <Button size="sm" variant="outline" onClick={() => show((c) => c + 10)}>
              계약 사례 더 보기
            </Button>
          )}
        </>
      )}
      <Source data={data} />
    </section>
  );
}
