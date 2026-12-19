import type { Departure, Journey } from "@/domain/journey";
import { weekdays } from "@/domain/calendar";
import { rules } from "./index";

// Explicit demonstration scenario only. These times never enter the school timetable.
export function practiceExample(): Journey {
  const service = (departMin: number, durationMin: number): Departure => ({
    year: rules.year,
    term: "both",
    weekdays: [...weekdays],
    departMin,
    durationMin,
    fareKrw: 0,
  });
  return {
    classes: {
      firstClassMin: 540,
      lastClassMin: 1020,
      reachStopMin: 500,
      walkToClassMin: 5,
      walkToStopMin: 7,
      bufferMin: 5,
    },
    toSchool: {
      direct: { fareKrw: 1600, durationMin: 40 },
      shuttle: { stop: "삼송", link: { fareKrw: 0, durationMin: 7 }, services: [service(510, 20)] },
    },
    fromSchool: {
      direct: { fareKrw: 1600, durationMin: 35 },
      shuttle: {
        stop: "삼송",
        link: { fareKrw: 0, durationMin: 5 },
        services: [service(1025, 30), service(1040, 30)],
      },
    },
  };
}
