import { demoInput, snapshotId, rules } from "@/config";
import { expandTimetables, type CourseDraft } from "@/domain/schedule-options";
import { emptyJourney, type Journey } from "@/domain/journey";
import type { Snapshot } from "../compare/model";

export function baekseokExample(): Journey {
  const j = emptyJourney();
  j.classes = {
    firstClassMin: 610,
    lastClassMin: 1020,
    reachStopMin: 500,
    walkToClassMin: 11,
    walkToStopMin: 11,
    bufferMin: 0,
  };
  j.toSchool = {
    direct: { durationMin: 55, fareKrw: 0 },
    shuttle: {
      stop: "백석",
      link: { durationMin: 10, fareKrw: 0 },
      services: [495, 505, 515].map((departMin) => ({
        year: 2027,
        term: 1,
        weekdays: [1, 2, 3, 4],
        departMin,
        durationMin: 25,
        fareKrw: 0,
      })),
    },
  };
  j.fromSchool.direct = { durationMin: 45, fareKrw: 0 };
  return j;
}

export function decisionExample(): Snapshot {
  const input = demoInput();
  const draft: CourseDraft = {
    fixed: [2, 3, 4],
    fixedClasses: [2, 3, 4].map((weekday) => ({ weekday, startMin: 610, endMin: 1020 })),
    visits: 110000,
    fixedCost: 0,
    courses: [
      {
        id: "practice",
        label: "월요일 실습",
        optional: true,
        sections: [
          { id: "mon", label: "A분반", blocks: [{ weekday: 1, startMin: 550, endMin: 660 }] },
        ],
      },
    ],
  };
  const chosen = expandTimetables(input.schedule, 1, draft, rules).options[1];
  draft.choice = chosen.key;
  input.schedule = chosen.schedule;
  input.dorm!.terms[0].status = "pending";
  input.dorm!.visitsKrw = 110000;
  const room = input.rent.choices[0];
  input.rent.choices = [
    {
      ...room,
      id: "baekseok-demo",
      areaCode: "baekseok_officetel",
      name: "백석 오피스텔 예시",
      source: { kind: "deal", snapshotId, dealId: "20261219-41285-D-03883" },
      depositKrw: 5000000,
      rentKrw: 500000,
      journey: baekseokExample(),
    },
  ];
  input.plans = [
    input.plans[0],
    {
      id: "mix/spring",
      terms: [
        { kind: "dorm", fallback: { kind: "rent", roomId: "baekseok-demo" } },
        { kind: "home" },
      ],
    },
  ];
  return { input, modes: ["home"], hidden: [], decisions: { 1: draft }, example: true };
}
