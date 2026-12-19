import { describe, it, expect } from "vitest";
import { demoInput, rules } from "@/config";
import { contractWindow, timeline, history, matchesAcademic } from "@/domain/decision-window";
import { decisionExample } from "@/features/decision/example";
import { deleteRoom, saveRoom, roomTargets } from "@/features/compare/model";
import { data, run } from "./support";
import fixture from "../docs/examples/decision-dates.json";

describe("수경재 일정과 미선발 대안", () => {
  it("B01 · 한국 시각 납부 마감과 최초 발표 경계", () => {
    expect(matchesAcademic(rules)).toBe(true);
    expect(matchesAcademic({ ...rules, year: 2028 })).toBe(false);
    expect(timeline(Date.parse("2027-02-15T07:59:59Z")).phase).toBe("pay");
    expect(timeline(Date.parse("2027-02-15T08:00:00Z")).phase).toBe("closed");
    expect(timeline(Date.parse("2027-02-05T07:00:00Z")).phase).toBe("pay");
    expect(timeline(Date.parse("2027-02-04T08:00:00Z")).phase).toBe("result");
  });
  it("B02 · 자정, 공석 조건과 개강", () => {
    expect(timeline(Date.parse("2027-02-15T15:00:00Z"))).toEqual({
      days: 14,
      today: "2027-02-16",
      phase: "vacancy",
    });
    expect(timeline(Date.parse("2027-03-01T15:00:00Z"))).toMatchObject({
      days: 0,
      phase: "change",
    });
    expect(fixture.terms[0].dorm.refundRules).toBeNull();
  });
  it("B03 · 동일 표본을 세 기준일과 권역별로 다시 분류", () => {
    const f = fixture.historicalExample;
    expect(data.snapshotId).toBe(f.snapshotId);
    for (const [i, k] of (["results", "deadline", "extra"] as const).entries()) {
      const ref = f.countsByMilestone[i];
      const r = contractWindow(data, demoInput().filter, k);
      expect(r.date).toBe(ref.date);
      expect(r.eligible).toBe(132);
      expect(new Set(r.all.flat().map((x) => x.id)).size).toBe(49);
      for (const a of ref.areas) {
        const counts =
          a.areaCode === "all" ? r.all : r.areas.find((row) => row.areaCode === a.areaCode)!.counts;
        expect(counts.map((x) => x.length)).toEqual([
          a.before,
          a.sameDay,
          a.afterBeforeClass,
          a.fromClassStart,
        ]);
      }
    }
  });
  it("B04 · 발표 당일과 개강일 양 끝 구간 포함", () => {
    const ref = contractWindow(data, demoInput().filter, "extra").all[0][0];
    const deals = ["2026-02-19", "2026-02-20", "2026-03-02", history.start].map((signedOn, i) => ({
      ...ref,
      id: String(i),
      signedOn,
    }));
    expect(
      contractWindow({ ...data, deals }, demoInput().filter, "extra").all.map((b) =>
        b.map((d) => d.id),
      ),
    ).toEqual([[], ["0"], ["1", "2"], ["3"]]);
    expect(() =>
      contractWindow({ ...data, from: "2026-03-04" }, demoInput().filter, "extra"),
    ).toThrow(/범위 밖/);
  });
  it("B05 · 월세 상한과 임대 시작월을 지역 필터와 독립적으로 대조", () => {
    const filter = demoInput().filter;
    for (const f of fixture.historicalExample.rentCapChecks) {
      const r = contractWindow(data, { ...filter, maxRentKrw: f.maxRentKrw }, "extra");
      expect(r.all.flat().length).toBe(f.total);
      expect(r.all.map((b) => b.length)).toEqual(f.atVacancy);
    }
    expect(filter.maxRentKrw).toBe(500000);
    expect(contractWindow(data, filter, "extra", ["2026-03"]).all[2]).toHaveLength(4);
  });
  it("B06 · 1학기만 자취해도 12개월 원장과 입주 자금 유지", () => {
    const { input } = decisionExample();
    const r = input.rent.choices[0];
    const f = fixture.fallbackExample;
    Object.assign(r, {
      source: f.source,
      depositKrw: 2000000,
      rentKrw: 450000,
      areaCode: "campus_front",
      journey: undefined,
    });
    const result = run(input);
    expect(result.base.rows.find((x) => x.id === f.planId)).toMatchObject(f.expected.fallback);
    expect(result.alternatives[0].comparison.rows.find((x) => x.id === f.planId)).toMatchObject(
      f.expected.selected,
    );
  });
  it("B07 · 공유된 방의 한 학기 대안만 교체하고 삭제 시 공통 부담 유지", () => {
    const w = decisionExample(),
      r = w.input.rent.choices[0];
    const other = structuredClone(w.input.plans[1]);
    other.id = "mix/other";
    w.input.plans.push(other);
    expect(roomTargets(w)).toHaveLength(2);
    const replacement = { ...r, id: "new" };
    saveRoom(w, replacement, false, ["mix/spring@0"]);
    expect(roomTargets(w).map((t) => t.stay.roomId)).toEqual(["new", r.id]);
    w.input.common = [{ roomId: "new", ym: "2027-03", label: "첫 달", krw: 580000 }];
    deleteRoom(w, "new");
    expect(roomTargets(w).map((t) => t.stay.roomId)).toEqual([r.id]);
    expect(w.input.common).toEqual([{ label: "첫 달", krw: 580000 }]);
  });
  it("B08 · 두 학기 대기, 오래된 거래 버전과 본가 대안", () => {
    const { input } = decisionExample();
    input.dorm!.terms[1].status = "pending";
    input.plans[1].terms[1] = { kind: "dorm", fallback: { kind: "home" } };
    input.rent.choices[0].source = {
      ...fixture.fallbackExample.source,
      kind: "deal",
      snapshotId: "old",
    };
    const result = run(input);
    expect(result.alternatives.map((v) => v.selectedTerms)).toEqual([[1], [2], [1, 2]]);
    expect(result.base.omitted[0].reason).toBe("versionChanged");
    expect(result.base.rows[0].id).toBe("home");
    expect(result.alternatives[0].comparison.rows).toHaveLength(2);
  });
});
