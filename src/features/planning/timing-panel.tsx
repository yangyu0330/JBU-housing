import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Select } from "@/components/ui/fields";
import { Toggle } from "@/components/ui/button";
import index from "@/config/rent-index-202611.json";
import { compareMonths, monthSample, type TimingBasis } from "@/domain/contract-timing";
import type { Area, Filtered } from "@/domain/types";
import { won } from "@/lib/format";

type Region = keyof typeof index.regions;
const regions = Object.entries(index.regions) as [Region, string][];
const map: Record<string, string> = index.areas;
const months = Array.from({ length: 12 }, (_, i) => [String(i + 1), i + 1 + "월"] as const);
function rate(v: number) {
  if (Math.abs(v) > 0 && Math.abs(v) < 0.005) return v > 0 ? "+0.01% 미만" : "−0.01% 미만";
  return (v > 0 ? "+" : "") + v.toFixed(2) + "%";
}
export function TimingPanel({ filtered, areas }: { filtered: Filtered | null; areas: Area[] }) {
  const [district, setDistrict] = useState<Region>("41281");
  const [from, setFrom] = useState("2");
  const [to, setTo] = useState("3");
  const [code, setCode] = useState("");
  const [basis, setBasis] = useState<TimingBasis>("signedOn");
  const { periods, median, up, down } = compareMonths(
    index.from,
    index.values[district],
    +from,
    +to,
  );
  const districtAreas = areas.filter((a) => map[a.areaCode] === district);
  const deals = filtered?.deals.filter(
    (d) => map[d.areaCode] === district && (!code || code === d.areaCode),
  );
  const max = Math.max(0.01, ...periods.map((p) => Math.abs(p.change)));
  const label = from + "월 → " + (+from > +to ? "다음 해 " : "") + to + "월";
  return (
    <div className="stack">
      <p>계약을 고민하는 두 달 사이, 지역 월세지수가 해마다 어떻게 움직였는지 확인하세요.</p>
      <Select
        label="지수 지역"
        value={district}
        options={regions}
        onValue={(v) => {
          setDistrict(v);
          setCode("");
        }}
      />
      <div className="timing-months">
        <Select
          label="시작 월"
          value={from}
          options={months}
          onValue={(v) => {
            if (v === to) setTo(from);
            setFrom(v);
          }}
        />
        <Select
          label="비교 월"
          value={to}
          options={months}
          onValue={(v) => {
            if (v === from) setFrom(to);
            setTo(v);
          }}
        />
      </div>
      <div className="plan-highlight" aria-live="polite">
        <span>
          {index.regions[district]} · {label}
        </span>
        <strong>
          {median === null ? "비교할 구간이 없어요" : "변동률 중앙값 " + rate(median)}
        </strong>
        <span>
          두 달이 모두 있는 {periods.length}개 구간 · 상승 {up}회 · 하락 {down}회 · 동일{" "}
          {periods.length - up - down}회
        </span>
      </div>
      <div className="index-series" aria-label="기간별 월세지수" role="group">
        {periods.map((p) => (
          <div key={p.start}>
            <span>
              {p.start} → {p.end}
              <small>
                {p.a.toFixed(2)} → {p.b.toFixed(2)}
              </small>
            </span>
            <i aria-hidden="true">
              <b
                className={p.change >= 0 ? "rise" : "fall"}
                style={{ width: (Math.abs(p.change) / max) * 50 + "%" }}
              />
            </i>
            <strong>{rate(p.change)}</strong>
          </div>
        ))}
      </div>
      <small>
        {index.from}~{index.to} · {index.base}=100 · 한국부동산원 주택종합 월세지수. 반올림 전
        지수로 계산했어요. 특정 원룸의 월세나 미래 가격을 예측하지 않아요.
      </small>
      <a className="notice-more" href={index.source} target="_blank" rel="noreferrer">
        한국부동산원 월간 시계열 통계표 <ExternalLink />
      </a>
      <div className="rule-line" />
      <h3>같은 달에 내 조건으로 계약한 사례</h3>
      {deals ? (
        <>
          <p>
            아래는 2025.12.19~2026.12.18에 계약한 신규 월세 중 현재 검색 조건을 통과한 자료예요.
            위의 지역 지수와 표본이 달라요.
          </p>
          <Select
            label="실거래 권역"
            value={code}
            options={[
              ["", "수록 권역 전체"],
              ...districtAreas.map((a) => [a.areaCode, a.name] as const),
            ]}
            onValue={setCode}
          />
          <div className="actions">
            <Toggle pressed={basis === "signedOn"} onClick={() => setBasis("signedOn")}>
              계약 체결월
            </Toggle>
            <Toggle pressed={basis === "leaseStartYm"} onClick={() => setBasis("leaseStartYm")}>
              임대 시작월
            </Toggle>
          </div>
          <small>
            {index.regions[district]} 수록 권역의 선택 표본 {deals.length}건
            {basis === "leaseStartYm" &&
              " · 시작월 미상 " + deals.filter((d) => !d.leaseStartYm).length + "건 제외"}
          </small>
          <div className="timing-months" aria-live="polite">
            {[from, to].map((m) => {
              const sample = monthSample(deals, basis, +m);
              return (
                <div key={m} className="inset substack">
                  <strong>
                    {m}월 · {sample.count}건
                  </strong>
                  <span>
                    {sample.median === null
                      ? "가격 자료 없음"
                      : "월세 중앙값 " + won(sample.median)}
                  </span>
                  {!!sample.count && (
                    <small>
                      {sample.ym.join(" · ")}
                      {sample.count < 10
                        ? " · 표본 적음"
                        : sample.count < 20
                          ? " · 표본 제한적"
                          : ""}
                    </small>
                  )}
                </div>
              );
            })}
          </div>
          <small>
            해당 월에 속한 사례를 연도에 관계없이 합산해요. 12월은 두 해의 일부 기간이에요. 임대
            시작월은 실제 납부일과 다를 수 있어요.
          </small>
        </>
      ) : (
        <p className="warn">실거래 자료를 확인할 수 없어 지역 지수만 보여드려요.</p>
      )}
    </div>
  );
}
