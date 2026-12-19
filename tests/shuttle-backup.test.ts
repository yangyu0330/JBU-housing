import { describe, it, expect } from "vitest";
import { rules } from "@/config";
import { notices } from "@/config/shuttles";
import { decisionExample, baekseokExample } from "@/features/decision/example";
import { emptyJourney } from "@/domain/journey";
import { resolvePlan } from "@/domain/plans";
import {
  assessBackup,
  coverage,
  planDays,
  type AssessedDay,
  type Status,
} from "@/domain/shuttle-backup";
import type { ShuttleTrip } from "@/domain/shuttle";
import { expandTimetables } from "@/domain/schedule-options";
import { run } from "./support";

const sam = (reach = 500, walk = 11, buffer = 0) => {
  const j = emptyJourney();
  j.classes = {
    ...j.classes,
    firstClassMin: 550,
    reachStopMin: reach,
    walkToClassMin: walk,
    bufferMin: buffer,
  };
  j.toSchool.shuttle = { stop: "삼송", link: { durationMin: 0, fareKrw: 0 }, services: [] };
  return j;
};
const historic = "2026-09-02";
const check = (reach?: number, walk?: number, buff?: number) =>
  assessBackup(sam(reach, walk, buff), historic, 2, notices);
const mock = (departMin: number, arriveMin: number | null): ShuttleTrip => ({
  year: 2026,
  term: 2,
  weekdays: [3],
  direction: "toSchool",
  stop: "삼송",
  departMin,
  arriveMin,
  durationMin: null,
  basis: arriveMin === null ? "unknown" : "notice",
  fareKrw: 0,
  sourceUrl: "",
});
describe("첫 수업과 셔틀 예비편", () => {
  it("C01 · 과거 운행표에서 마지막 편과 예비편을 남기는 출발을 분리", () => {
    const a = check();
    expect(a.status).toBe("backup");
    expect(a.safe).toMatchObject({ depart: 500, margin: 19, estimate: false });
    expect(a.last).toMatchObject({ depart: 515, margin: 4 });
    expect(a.reserve?.depart).toBe(515);
    expect(a.next).toMatchObject({ depart: 520, margin: -1 });
  });
  it("C02 · 정류장에 늦게 도착하면 한 편만 남고 10분 일찍 도착해야 함", () => {
    expect(check(510)).toMatchObject({ status: "single", earlierBy: 10, last: { depart: 515 } });
  });
  it("보강일 시각을 요일보다 우선 적용하고 다른 주의 수업은 유지", () => {
    const schedule = {
      ...decisionExample().input.schedule,
      add: [historic],
      classWindows: {
        2: {
          3: { firstClassMin: 550, lastClassMin: 700 },
          [historic]: { firstClassMin: 540, lastClassMin: 700 },
        },
      },
    };
    expect(assessBackup(sam(), historic, 2, notices, schedule).status).toBe("single");
    expect(assessBackup(sam(), "2026-09-09", 2, notices, schedule).status).toBe("backup");
  });
  it("C03 · 정각은 가능, 실제 여유와 목표 여유 분리", () => {
    expect(check(500, 10).last).toMatchObject({ depart: 520, margin: 0, fits: true });
    const a = check(500, 11, 5);
    expect(a.status).toBe("single");
    expect(a.slots[1]).toMatchObject({ depart: 515, margin: 4, fits: false });
  });
  it("C04 · 중복과 공지 충돌, 바로 다음 편이 늦고 후속 급행은 가능", () => {
    const a = mock(500, 520);
    const b = assessBackup(
      sam(),
      historic,
      2,
      [a, { ...a, basis: "estimate", arriveMin: 540 }, mock(510, 540), mock(515, 535)],
      undefined,
      true,
      500,
    );
    expect(b.slots).toHaveLength(3);
    expect(b.next?.fits).toBe(false);
    expect(b.reserve?.depart).toBe(515);
    expect(assessBackup(sam(), historic, 2, [a, { ...a }]).status).toBe("single");
    expect(assessBackup(sam(), historic, 2, [a, mock(500, 530)]).status).toBe("unknown");
  });
  it("C05 · 연도·경유·도착 미상과 예상편 제외", () => {
    expect(assessBackup(sam(), "2027-09-01", 2, notices).status).toBe("unknown");
    expect(assessBackup(sam(), historic, 2, [mock(500, 520), mock(510, null)]).status).toBe(
      "unknown",
    );
    for (const stop of ["대곡", "원흥"] as const) {
      const j = sam();
      j.toSchool.shuttle!.stop = stop;
      expect(assessBackup(j, historic, 2, [{ ...mock(500, 510), stop }]).status).toBe("unknown");
    }
    expect(assessBackup(baekseokExample(), "2027-03-02", 1, [], undefined, false).status).toBe(
      "unknown",
    );
  });
  it("C06 · 계약 시작 전 본가·특정일 직행·휴업일", () => {
    const { input } = decisionExample();
    const r = input.rent.choices[0];
    r.spans[0].start = "2027-03-09";
    r.gapTrip = "home";
    r.overrides = [
      { when: { date: "2027-03-10" }, use: { dailyKrw: 0, dailyMin: 12, journey: emptyJourney() } },
    ];
    const rows = planDays(input, resolvePlan(input, input.plans[1], []), 1, rules, true);
    expect(rows[0]).toMatchObject({
      date: "2027-03-02",
      routeId: "home",
      assessment: { status: "unknown" },
    });
    expect(rows.find((d) => d.date === "2027-03-10")?.assessment.status).toBe("direct");
    expect(rows.find((d) => d.date === "2027-05-03")).toBeUndefined();
  });
  it("명시적인 도보와 수단을 입력하지 않은 0원 경로를 구분", () => {
    const { input } = decisionExample();
    const room = input.rent.choices[0];
    delete room.journey;
    room.dailyKrw = 0;
    const summarize = () =>
      coverage(planDays(input, resolvePlan(input, input.plans[1], []), 1, rules, true));
    expect(summarize()).toMatchObject({ total: 57, unknown: 57 });
    room.walking = true;
    expect(summarize()).toMatchObject({ total: 0, direct: 57 });
    room.journey = baekseokExample();
    expect(summarize()).toMatchObject({ total: 57, backup: 43 });
  });
  it("C07 · 분모에는 미확인 포함, 직행은 제외", () => {
    const dates = (status: Status, n: number): AssessedDay[] =>
      Array.from({ length: n }, (_, i) => ({
        date: String(i),
        routeId: "home",
        assessment: { status, slots: [] },
      }));
    expect(
      coverage([
        ...dates("backup", 10),
        ...dates("single", 2),
        ...dates("unknown", 2),
        ...dates("direct", 3),
      ]),
    ).toMatchObject({ total: 14, backup: 10, direct: 3, unknown: 2, all: false });
    expect(coverage([]).all).toBe(false);
  });
  it("C08 · 같은 지역 두 방의 확인 결과가 달라도 원본과 원장은 불변", () => {
    const { input, decisions } = decisionExample();
    const first = input.rent.choices[0];
    const second = structuredClone(first);
    second.id = "B";
    second.journey!.classes.reachStopMin = 495;
    input.rent.choices.push(second);
    const before = run(input);
    const legs = resolvePlan(input, input.plans[1], []);
    expect(coverage(planDays(input, legs, 1, rules, true))).toMatchObject({
      total: 57,
      backup: 43,
      single: 14,
      estimated: true,
    });
    expect(
      coverage(planDays(input, [{ kind: "rent", roomId: "B" }, legs[1]], 1, rules, true)),
    ).toMatchObject({ backup: 57, all: true });
    const free = expandTimetables(input.schedule, 1, decisions![1]!, rules).options[0];
    expect(
      coverage(planDays({ ...input, schedule: free.schedule }, legs, 1, rules, true)),
    ).toMatchObject({ total: 43, backup: 43 });
    expect(run(input)).toEqual(before);
  });
});
