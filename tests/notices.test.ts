import { expect, it } from "vitest";
import { checkedOn, noticeStage, publicHousing } from "@/config/public-housing";

it("H05 LH 원문·첨부·정정 공고와 유형별 원 단위 금액 검증", () => {
  const ids = new Set<string>();
  for (const n of publicHousing) {
    expect(ids.has(n.id)).toBe(false);
    ids.add(n.id);
    expect(n.published <= checkedOn && n.published <= n.from && n.from < n.to).toBe(true);
    expect(new URL(n.url).origin).toBe("https://apply.lh.or.kr");
    expect(new URL(n.url).searchParams.get("panId")).toBe(n.id);
    expect(new URL(n.file).origin).toBe("https://apply.lh.or.kr");
    expect(new Set(n.options.map((o) => o.label)).size).toBe(n.options.length);
    for (const option of n.options) {
      expect(option.depositKrw % 1000).toBe(0);
      expect(option.sqm).toBeGreaterThan(0);
      expect(Number.isInteger(option.rentKrw)).toBe(true);
    }
  }
  const [youth, yangju, goyang] = publicHousing;
  expect(youth.options).toHaveLength(0);
  expect(yangju.id).toBe("2015122300019804");
  expect(yangju.options).toHaveLength(7);
  expect(yangju.options[0]).toMatchObject({ depositKrw: 23429000, rentKrw: 105430 });
  expect(goyang.options).toHaveLength(8);
  expect(goyang.options[1]).toMatchObject({
    label: "고양삼송11 21형",
    depositKrw: 26163000,
    rentKrw: 111190,
  });
});

it("H05 지정한 한국 시각 기준으로 공고상 예정·접수·마감을 판정한다", () => {
  const n = publicHousing[0];
  expect(noticeStage(n, Date.parse("2026-12-21T00:59:59Z"))).toBe("접수 예정");
  expect(noticeStage(n, Date.parse("2026-12-21T01:00:00Z"))).toBe("접수 기간");
  expect(noticeStage(n, Date.parse("2026-12-23T07:00:00Z"))).toBe("접수 종료");
  expect(noticeStage({ ...n, to: "" }, Date.now())).toBe("일정 확인 필요");
});
