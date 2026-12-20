import { expect, it } from "vitest";
import { collectMarket } from "@/server/molit";
import { diskStorage } from "@/server/feed-cache";
import { marketSnapshot, noticesSnapshot } from "@/lib/housing-market";
import { collectNotices } from "@/server/lh";

const live = it.skipIf(process.env.JBU_HOUSING_SMOKE !== "1");
live(
  "국토부 공개 자료 최신 90일 자료를 검증하고 캐시를 갱신한다",
  async () => {
    const snapshot = await collectMarket(Date.now());
    expect(snapshot.deals.length).toBeGreaterThan(0);
    const areas = Array.from(new Set(snapshot.deals.map((d) => d.area))).sort();
    console.log(
      snapshot.from,
      snapshot.to,
      snapshot.deals.length,
      areas.map((area) => [area, snapshot.deals.filter((d) => d.area === area).length]),
    );
    await diskStorage("market-v1.json", marketSnapshot).write(snapshot);
  },
  65000,
);
live(
  "LH 청약플러스 공고와 지역을 대조하고 캐시를 갱신한다",
  async () => {
    const snapshot = await collectNotices(Date.now());
    expect(snapshot.partial).toBe(false);
    await diskStorage("notices-v1.json", noticesSnapshot).write(snapshot);
  },
  35000,
);
