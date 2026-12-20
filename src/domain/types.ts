import type { Journey } from "./journey";
import type { Mobility } from "./mobility";
import type { ShuttleTrip } from "./shuttle";

export type Point = { lat: number; lng: number };
export type House = "단독다가구" | "연립다세대" | "오피스텔";
export type Pair = { depositKrw: number; rentKrw: number };
export type Deal = Pair & {
  id: string;
  areaCode: string;
  contract: "신규" | "갱신" | "미상";
  signedOn: string;
  house: House;
  sqm: number;
  basis: "계약면적" | "전용면적";
  months: number | null;
  leaseStartYm: string | null;
  leaseEndYm: string | null;
};
export type Area = {
  areaCode: string;
  name: string;
  anchor: (Point & { label: string; sourceUrl: string }) | null;
};
export type RentalData = {
  version: 1;
  snapshotId: string;
  asOf: string;
  from: string;
  to: string;
  areas: Area[];
  deals: Deal[];
};
export type Filter = {
  maxDepositKrw: number | null;
  maxRentKrw: number | null;
  term: "all" | "short" | number;
  house: House | null;
  minSqm: number;
  maxSqm: number;
};
export type AreaSummary = {
  areaCode: string;
  count: number;
  byHouse: Partial<Record<House, number>>;
  band: "none" | "sparse" | "limited" | "usable";
  rentQuartilesKrw: [number, number, number] | null;
  mode: (Pair & { count: number }) | null;
};
export type Term = {
  start: string;
  end: string;
  closed: string[];
  feeKrw: number;
  scholarshipKrw: number;
  feeBasis: "notice" | "assumed";
};
export type Rules = { year: number; terms: [Term, Term]; shuttles?: ShuttleTrip[] };
export type Schedule = {
  classWindows?: Partial<Record<TermNo, Record<string, ClassWindow>>>;
  weekdays: number[];
  secondWeekdays?: number[];
  add: string[];
  remove: string[];
};
export type ClassWindow = {
  firstClassMin: number | null;
  lastClassMin: number | null;
  room?: string;
  walkToClassMin?: number | null;
  // A new class on an existing attendance day must retain the existing journey bounds.
  includeBase?: boolean;
};
export type TermNo = 1 | 2;
export type Trip = {
  dailyKrw: number | null;
  dailyMin: number | null;
  bus?: import("@/lib/campus-buses").BusPick;
  journey?: Journey;
  walking?: boolean;
};
export type RouteOverride = {
  when: { term: TermNo; weekday?: number } | { ym: string } | { date: string };
  use: "home" | Trip;
  // Manually editing the exception detaches it from the between-class trip.
  midday?: {
    extraKrw: number;
    fromSchool: number;
    toSchool: number;
    rest: number;
    gapStart: number;
    gapEnd: number;
    fixed?: boolean;
  };
};
export type RouteInput = Trip & {
  overrides?: RouteOverride[];
  pass?: { monthlyKrw: number | null; months: string[]; regularKrw?: number | null };
};
export type Extra = {
  label: string;
  kind: "expense" | "saving";
  unitKrw: number | null;
  frequency: "once" | "manual" | "schoolDay" | "month" | "term";
  count?: number;
  months?: string[];
  previousMonths?: string[];
};
export type DormTerm = {
  status: "selected" | "pending" | "excluded";
  scholarship: boolean;
  feeKrw?: number;
  scholarshipKrw?: number;
  paidAtEntryKrw?: number;
};
export type Stay =
  { kind: "home" } | { kind: "rent"; roomId: string } | { kind: "inactive" } | { kind: "unknown" };
export type Leg = Stay | { kind: "dorm"; fallback?: Stay };
export type Plan = {
  id: string;
  terms: [Leg, Leg];
  passMonths?: Record<string, string[]>;
  // Additional confirmations only for pending dorm terms this plan actually uses.
  selectedPassMonths?: Record<string, Record<string, string[]>>;
  extras?: Extra[];
};
type TransactionSource =
  | { kind: "deal"; snapshotId: string; dealId: string }
  | { kind: "mode"; snapshotId: string; months: number };
export type Source =
  | TransactionSource
  | { kind: "manual"; reference?: Pair & { source: TransactionSource; spans: LeaseSpan[] } };
export type LeaseSpan = { start: string; end: string; cycle: "calendar" | "anniversary" };
export type Charge = "standard" | number | null;
export type MonthEdit = {
  ym: string;
  previous?: Partial<Record<"rent" | "bills", Charge>>;
  rent?: Charge;
  bills?: Charge;
};
// Lease prices are always for the whole room, including edited charges.
export type Share = {
  people: number;
  bps?: { deposit: number; rent: number; bills: number };
};
export type Financing = {
  loan?: { principalKrw: number | null; rateBps: number | null };
  equityRateBps?: number | null;
  months?: string[];
};
export type Funding = {
  months: string[] | null;
  loanKrw: number | null;
  equityKrw: number | null;
  interestKrw: number | null;
  opportunityKrw?: number | null;
};
export type RentalChoice = Pair &
  RouteInput & {
    id: string;
    name?: string;
    sharing?: Share;
    financing?: Financing;
    notice?: { id: string; option?: string };
    post?: import("@/lib/room-posts").PostReference;
    suggestedBus?: import("@/lib/campus-buses").BusPick;
    facility?: Pick<import("@/lib/facilities").Facility, "area" | "lot">;
    imported?: import("@/lib/listing-import").ListingFields;
    market?: import("@/lib/housing-market").Contract;
    lh?: import("@/lib/housing-market").LiveNotice;
    areaCode: string | null;
    source: Source;
    entry: "new" | "existing";
    preWindowKrw: number | null;
    paidAtEntryKrw?: number;
    spans: LeaseSpan[];
    edits?: MonthEdit[];
    monthlyBillsKrw?: number | null;
    gapTrip?: "home" | RouteInput;
    visitsKrw?: number | null | "skip";
    movingKrw?: number | null | "skip";
    extras?: Extra[];
  };
export type SharedBill = { label: string; krw: number | null; roomId?: string; ym?: string };
export type ComparisonInput = {
  schedule: Schedule;
  plans: Plan[];
  common?: SharedBill[];
  home?: RouteInput & { fixedKrw?: number | null; extras?: Extra[] };
  dorm?: {
    terms: [DormTerm, DormTerm];
    dailyMin: number | null;
    overrides?: RouteOverride[];
    visitsKrw?: number | null;
    extras?: Extra[];
  };
  filter: Filter;
  rent: {
    monthlyBillsKrw: number | null;
    movingKrw?: number | null;
    visitsKrw?: number | null;
    choices: RentalChoice[];
  };
};
export type MonthBill = {
  ym: string;
  coverage: "full" | "partial" | "outside";
  periods: { start: string; end: string }[];
  reconfirm?: ("rent" | "bills")[];
  rentKrw: number | null;
  billsKrw: number | null;
  usesStandardRent: boolean;
};
export type LeaseLedger = {
  months: MonthBill[];
  allCharges: MonthBill[];
  standardRentMonths: number;
  standardRentKrw: number;
  remainingRentKrw: number | null;
  remainingBillsKrw: number | null;
  uncoveredDates: string[];
};
export type Timing = { termsKrw: [number | null, number | null]; otherKrw: number | null };
export type Line = {
  item: string;
  krw: number | null;
  roomId?: string;
  count?: number;
  unitKrw?: number | null;
  frequency?: Extra["frequency"];
};
export type Entry = {
  placeId: string;
  start: string;
  dueKrw: number | null;
  depositKrw: number;
  funding?: Funding;
};
export type ResolvedLeg = Stay | { kind: "dorm" };
export type CostRow = {
  id: string;
  terms: [ResolvedLeg, ResolvedLeg];
  entries: Entry[];
  lines: Line[];
  timing: Timing;
  routes: RouteSummary[];
  mobility?: Mobility;
  annualKrw: number | null;
  upfrontKrw: number | null;
  skipped: string[];
  refundableKrw: number;
  remainingRentKrw: number | null;
  remainingBillsKrw: number | null;
  annualMin: number | null;
};
export type Omission = {
  id: string;
  roomId?: string;
  equivalentId?: string;
  reason: "dormExcluded" | "pending" | "noData" | "outOfFilter" | "versionChanged" | "duplicate";
};
export type DormPoint = { days: number; homeKrw: number; dormKrw: number };
export type DormGraph = {
  points: DormPoint[];
  equalDay: number | null;
  cheaperFrom: number | null;
  flatWinner: "home" | "dorm" | "tie" | null;
};
export type Comparison = {
  rows: CostRow[];
  ledgers: Record<string, Record<string, LeaseLedger | null>>;
  omitted: Omission[];
  cheapestIds: string[];
  fastestIds: string[];
  dormGraph: DormGraph | null;
  rentCapsKrw: Record<string, number | null>;
};
export type Result = {
  days: number;
  termDays: [number, number];
  maxDays: number;
  common: SharedBill[];
  base: Comparison;
  alternatives: { selectedTerms: TermNo[]; comparison: Comparison }[];
};
export type RentalComparison = {
  referenceId: string;
  targetId: string;
  annualDeltaKrw: number | null;
  monthlyPremiumKrw: number | null;
  savedMin: number | null;
  krwPerSavedHour: number | null;
};
export type Filtered = { snapshotId: string; deals: Deal[] };
export type RouteSummary = {
  term: TermNo;
  routeId: string;
  days: number;
  defaultDates: string[];
  passMonths?: string[] | null;
  krw: number | null;
  minutes: number | null;
};
