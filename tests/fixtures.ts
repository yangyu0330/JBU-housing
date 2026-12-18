import type { ComparisonInput, RentalChoice, RentalComparison } from "@/domain/types";
const fixtures: {
  pending: ComparisonInput;
  split: RentalChoice;
  pair: RentalComparison;
  gy: unknown;
} = {
  pending: {
    schedule: {
      weekdays: [1, 2, 3, 4],
      add: [],
      remove: [],
    },
    plans: [
      {
        id: "spring-dorm",
        terms: [
          {
            kind: "dorm",
          },
          {
            kind: "dorm",
            fallback: {
              kind: "home",
            },
          },
        ],
      },
    ],
    home: {
      dailyKrw: 22000,
      dailyMin: 180,
    },
    dorm: {
      terms: [
        {
          status: "selected",
          scholarship: true,
        },
        {
          status: "pending",
          scholarship: true,
        },
      ],
      dailyMin: 10,
    },
    filter: {
      maxDepositKrw: null,
      maxRentKrw: null,
      term: "all",
      house: null,
      minSqm: 10,
      maxSqm: 33,
    },
    rent: {
      monthlyBillsKrw: null,
      choices: [],
    },
  },
  split: {
    id: "rent/campus-terms",
    areaCode: "campus_front",
    source: {
      kind: "manual",
    },
    entry: "new",
    preWindowKrw: 0,
    depositKrw: 2000000,
    rentKrw: 450000,
    monthlyBillsKrw: 80000,
    dailyKrw: 0,
    dailyMin: 20,
    spans: [
      {
        start: "2027-03-02",
        end: "2027-06-14",
        cycle: "calendar",
      },
      {
        start: "2027-08-30",
        end: "2027-12-10",
        cycle: "calendar",
      },
    ],
    edits: [
      {
        ym: "2027-03",
        rent: "standard",
        bills: "standard",
      },
      {
        ym: "2027-06",
        rent: "standard",
        bills: "standard",
      },
      {
        ym: "2027-08",
        rent: 0,
        bills: 0,
      },
      {
        ym: "2027-12",
        rent: "standard",
        bills: "standard",
      },
    ],
  },
  pair: {
    referenceId: "rent/goyang",
    targetId: "rent/campus_front",
    annualDeltaKrw: 264000,
    monthlyPremiumKrw: 28000,
    savedMin: 3360,
    krwPerSavedHour: 4714,
  },
  gy: {
    id: "rent/goyang",
    skipped: [],
    terms: [
      {
        kind: "rent",
        roomId: "gy",
      },
      {
        kind: "rent",
        roomId: "gy",
      },
    ],
    entries: [
      {
        placeId: "gy",
        start: "2027-03-01",
        dueKrw: 5680000,
        depositKrw: 5000000,
      },
    ],
    lines: [
      {
        item: "rent",
        krw: 4800000,
      },
      {
        item: "bills",
        krw: 960000,
      },
      {
        item: "travel",
        krw: 336000,
      },
      {
        item: "visits",
        krw: 220000,
      },
      {
        item: "moving",
        krw: 200000,
      },
    ],
    annualKrw: 6516000,
    upfrontKrw: 5680000,
    refundableKrw: 5000000,
    remainingRentKrw: 0,
    remainingBillsKrw: 0,
    annualMin: null,
  },
};
export default fixtures;
