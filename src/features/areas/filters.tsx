import { useState } from "react";
import { Numeric, Select } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { defaultFilter } from "@/domain/deals";
import type { Filter, House } from "@/domain/types";
import { shortWon } from "@/lib/format";

export function filterLabel(f: Filter) {
  return [
    "보증금 " + (f.maxDepositKrw === null ? "무제한" : shortWon(f.maxDepositKrw) + " 이하"),
    "월세 " + (f.maxRentKrw === null ? "무제한" : shortWon(f.maxRentKrw) + " 이하"),
    f.term === "all" ? "기간 전체" : f.term === "short" ? "1~4개월" : f.term + "개월",
    f.house,
    f.minSqm + "~" + f.maxSqm + "㎡",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function Filters({
  filter: f,
  update,
}: {
  filter: Filter;
  update: (filter: Filter) => void;
}) {
  const [custom, setCustom] = useState(![12, 24, "all", "short"].includes(f.term));
  const [version, setVersion] = useState(0);
  const [customValue, setCustomValue] = useState<number | null>(
    typeof f.term === "number" ? f.term : null,
  );
  const patch = (values: Partial<Filter>) => update({ ...f, ...values });
  return (
    <div className="stack" key={version}>
      <div className="fields">
        <Numeric
          unit="man"
          label="보증금 상한"
          value={f.maxDepositKrw}
          onValue={(maxDepositKrw) => patch({ maxDepositKrw })}
          placeholder="제한 없음"
        />
        <Numeric
          unit="man"
          label="월세 상한"
          value={f.maxRentKrw}
          onValue={(maxRentKrw) => patch({ maxRentKrw })}
          placeholder="제한 없음"
        />
        <Numeric
          unit="sqm"
          label="최소 면적"
          required
          value={f.minSqm}
          onValue={(v) => {
            if (v !== null) patch({ minSqm: v });
          }}
        />
        <Numeric
          unit="sqm"
          label="최대 면적"
          required
          value={f.maxSqm}
          onValue={(v) => {
            if (v !== null) patch({ maxSqm: v });
          }}
        />
        <Select
          label="주택유형"
          value={f.house ?? "all"}
          options={[
            ["all", "전체 유형"],
            ["단독다가구", "단독·다가구"],
            ["연립다세대", "연립·다세대"],
            ["오피스텔", "오피스텔"],
          ]}
          onValue={(v) => patch({ house: v === "all" ? null : (v as House) })}
        />
        <Select
          label="과거 계약기간"
          value={custom ? "direct" : String(f.term)}
          options={[
            ["all", "기간 전체"],
            ["short", "1~4개월"],
            ["12", "12개월"],
            ["24", "24개월"],
            ["direct", "개월 수 직접 입력"],
          ]}
          onValue={(v) => {
            setCustom(v === "direct");
            if (v === "direct") setCustomValue(null);
            else patch({ term: v === "all" || v === "short" ? v : Number(v) });
          }}
        />
        {custom && (
          <Numeric
            unit="months"
            label="직접 입력 개월 수"
            required
            value={customValue}
            onValue={(v) => {
              setCustomValue(v);
              if (v !== null) patch({ term: v });
            }}
          />
        )}
      </div>
      {f.minSqm > f.maxSqm && (
        <p role="alert" className="error">
          최소 면적이 최대 면적보다 커요.
        </p>
      )}
      <div className="actions">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setCustom(false);
            patch({ term: "all" });
          }}
        >
          기간 해제
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setCustom(false);
            setVersion(version + 1);
            update({ ...defaultFilter });
          }}
        >
          필터 초기화
        </Button>
      </div>
    </div>
  );
}
