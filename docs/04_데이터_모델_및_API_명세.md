# 04. 데이터 모델 및 API 명세

[전체 문서](../README.md) · 이전 [시스템 아키텍처](./03_시스템_아키텍처.md) · 다음 [계산엔진](./05_계산엔진_상세설계.md)

P0에서 화면은 정적 월세 파일을 한 번 읽고 TypeScript 함수를 호출한다. P1에서만 장소 검색과 길찾기용 HTTP 요청을 보낸다. 아래 타입과 예시는 개발을 시작할 때 맞출 인터페이스다.

## 1. 데이터 단위와 식별자

| 값 | 표현 및 검증 |
|---|---|
| 금액 | `Krw` 접미사. 원 단위 안전한 정수. 실거래 CSV의 금액은 이미 원 단위다. 만 원 입력은 문자열을 분리해 소수부를 네 자리로 맞춘 뒤 원으로 변환한다. |
| 시간과 날짜 | `Min`은 분, `YYYY-MM-DD`는 한국 달력의 날짜, 요일은 월요일 1~금요일 5. 날짜에 시각이나 시간대 변환을 적용하지 않는다. |
| 면적 | `sqm`은 ㎡ 단위 실수. 12.377㎡ 같은 원자료를 정수로 자르지 않는다. |
| 미확인 | 빈 필드는 `null`로 변환한다. 보증금 0원, 도보 운임 0원, 장학금 0학기는 유효하다. |
| 거래와 권역 | `id`는 스냅샷 안에서만 고유하다. `areaCode`는 여러 거래가 참조하는 권역 키다. 같은 동의 주택유형이 서로 다른 코드일 수 있다. |
| 위치 | `lat`은 위도, `lng`는 경도다. 권역 표시점과 개인의 실제 출발지를 별개로 취급한다. |

## 2. 정적 월세 자료

배포 파일은 `GET /data/rent-20261219-v1.json`에서 `RentalData`로 읽는다. 파일 이름의 날짜는 수집 기준일이다. 1,721행 전부를 변환하고 신규 조건은 필터 단계에서 적용한다. CSV 42개 열의 원래 뜻은 [기획서 부록 A](../집부대_서비스_기획서.md)에 있다.

```ts
type Point = { lat: number, lng: number }
type House = '단독다가구' | '연립다세대' | '오피스텔'
type Pair = { depositKrw: number, rentKrw: number }
type Deal = Pair & {
  id: string
  areaCode: string
  contract: '신규' | '갱신' | '미상'
  signedOn: string
  house: House
  sqm: number
  basis: '계약면적' | '전용면적'
  months: number | null
}
type Area = {
  areaCode: string
  name: string
  anchor: (Point & { label: string, sourceUrl: string }) | null
}
type RentalData = {
  version: 1
  asOf: string
  from: string
  to: string
  areas: Area[]
  deals: Deal[]
}
type Filter = {
  maxDepositKrw: number | null
  maxRentKrw: number | null
  term: 'all' | 'short' | number
  house: House | null
  minSqm: number
  maxSqm: number
}
type AreaSummary = {
  areaCode: string
  count: number
  band: 'none' | 'sparse' | 'limited' | 'usable'
  rentQuartilesKrw: [number, number, number] | null
  mode: (Pair & { count: number }) | null
}
```

| 원본 | 변환 방법 |
|---|---|
| [rent_transactions.csv](../rent_transactions.csv) | `transaction_id → id`, `area_code → areaCode`, `contract_type → contract`, `contract_date → signedOn`, `housing_type → house`, `area_sqm → sqm`, `area_basis → basis`, `lease_months → months`, `deposit_krw → depositKrw`, `monthly_rent_krw → rentKrw` |
| [rent_by_area.csv](../rent_by_area.csv) | 15개 `area_code → areaCode`, `area_name → name`. `data/areas.json`에서 같은 키의 확인된 기준점을 결합한다. 없으면 `anchor = null` |
| [rent_candidates.csv](../rent_candidates.csv) | 신규이면서 보증금 1천만 원 이하인 1,020개 거래와 행 단위로 대조한다. 배열에 덧붙이지 않는다. |

`asOf`는 `2026-12-19`, `from`은 `2025-12-19`, `to`는 `2026-12-18`이다. 원본 UTF-8 BOM을 처리하고 따옴표를 인식하는 CSV 파서를 쓴다. 중복 키, 존재하지 않는 권역, 잘못된 날짜나 금액은 원본 행 번호와 함께 보고한다.

건물 좌표가 있는 거래는 학생 A 조건 132건 중 45건이다. 학교 앞 19건과 고양동 27건은 모두 건물 좌표가 없다. `building_lat`과 `reference_lat`은 각각 건물과 셔틀 기준점이다. 어느 쪽도 자동으로 권역 중심이나 출발지로 사용하지 않는다.

### 지도의 첫 기준점

아래 네 지점은 [기획서 4.5절](../집부대_서비스_기획서.md)과 개별 거래의 `reference_lat`, `reference_lon`을 대조한 셔틀권 표시점이다. 지도에는 ‘셔틀 기준점’이라고 명시하고 `sourceUrl`에 각 지점의 근거 링크를 저장한다. 각 기준점에 속한 주택유형의 건수만 합산하며 가격은 유형별로 펼쳐 보여준다.

| 표시점과 출처 | 위도, 경도 | 연결할 `areaCode` | 학생 A 조건 |
|---|---|---|---:|
| [삼송역 인근 요한성당](https://findby.co.kr/details/10583-412814376131-st-652b0cc18c641f9e388b9a54) | 37.6545627, 126.8986236 | `samsong_house`, `samsong_villa`, `samsong_officetel` | 2건 |
| [원흥역 1번 출구](https://www.openstreetmap.org/node/3403538180) | 37.6501372, 126.8743190 | `wonheung_house`, `wonheung_officetel` | 2건 |
| [백석역 7번 출구](https://www.openstreetmap.org/node/3403538158) | 37.6432976, 126.7886886 | `baekseok_house`, `baekseok_officetel` | 57건 |
| [대곡역 대표점](https://www.openstreetmap.org/node/5937907125) | 37.6317813, 126.8102838 | `daegok_villa` | 0건 |

이 네 지점만 등록한 상태에서는 학생 A의 전체 목록 132건 가운데 61건이 셔틀 기준점과 연결된다. 나머지 71건은 기준점을 추가 검증하기 전까지 목록으로 탐색한다. 지도에 ‘위치 표시 가능 61건 / 전체 132건’처럼 범위를 알린다. 지점 출처와 [© OpenStreetMap 기여자](https://www.openstreetmap.org/copyright) 표기를 유지한다.

**거래 1건의 변환 예시**

```json
{
  "id": "20261219-41281-C-00018",
  "areaCode": "campus_front",
  "contract": "신규",
  "signedOn": "2026-12-12",
  "house": "단독다가구",
  "sqm": 16.5,
  "basis": "계약면적",
  "months": 12,
  "depositKrw": 2000000,
  "rentKrw": 450000
}
```

## 3. 학사일정과 비교 입력

```ts
type Term = {
  start: string
  end: string
  closed: string[]
  feeKrw: number
  scholarshipKrw: number
  feeBasis: 'notice' | 'assumed'
}
type Rules = { year: number, terms: [Term, Term] }
type Schedule = {
  weekdays: number[]
  secondWeekdays?: number[]
  add: string[]
  remove: string[]
}
type RouteInput = { dailyKrw: number | null, dailyMin: number | null }
type Extra = {
  label: string
  kind: 'expense' | 'saving'
  unitKrw: number | null
  count: number
}
type DormTerm = {
  status: 'selected' | 'pending' | 'home' | 'excluded'
  scholarship: boolean
  feeKrw?: number
  scholarshipKrw?: number
}
type LeaseSpan = { start: string, end: string }
type Charge = 'standard' | number | null
type MonthEdit = { ym: string, rent?: Charge, bills?: Charge }
type RentalChoice = Pair & RouteInput & {
  id: string
  areaCode: string | null
  sampleMonths: number | null
  spans: LeaseSpan[]
  edits?: MonthEdit[]
  monthlyBillsKrw: number | null
  gapTrip?: 'home' | RouteInput
  visitsKrw?: number | null | 'skip'
  movingKrw?: number | null | 'skip'
  extras?: Extra[]
}
type ComparisonInput = {
  schedule: Schedule
  home: { dailyKrw: number, fixedKrw?: number | null, dailyMin: number | null, extras?: Extra[] }
  dorm: {
    terms: [DormTerm, DormTerm]
    dailyMin: number | null
    visitsKrw?: number | null
    extras?: Extra[]
  }
  filter: Filter
  rent: {
    monthlyBillsKrw: number | null
    movingKrw?: number | null
    visitsKrw?: number | null
    choices: RentalChoice[]
  }
}
```

### 어떻게 기본값을 적용하는가

| 입력 | 생략하거나 바꾼 경우 |
|---|---|
| `weekdays`, `secondWeekdays` | 2학기를 생략하면 1학기와 동일하다. 빈 배열은 해당 학기에 정기 등교가 없다는 뜻이다. 두 학기 밖의 추가·제외일은 무시한다. |
| `dorm.terms` | 학기별 선발·대기·본가 통학·제외를 구분한다. 본가 통학은 명시적으로 선택한다. 입사비와 장학금은 개인 입력이 우선이고 없으면 해당 학기 공지값을 쓴다. |
| `filter.term` | 과거 거래 검색에만 적용한다. 전체·단기 또는 양의 정수 개월 수다. |
| `sampleMonths` | 양의 정수이면 해당 권역·보증금·월세·기간을 과거 거래와 대조한다. `null`은 직접 견적이다. 직접 견적에서 권역을 고르지 않으면 `areaCode: null`을 쓴다. |
| `spans` | 실제 계약 시작일과 종료일을 모두 포함한다. 여러 구간은 겹치지 않아야 한다. 빈 배열은 기간 미정이다. |
| `monthlyBillsKrw` | 후보 금액 → 공통값 순으로 확인한다. 둘 다 `null`이면 미정이다. 0원은 별도 청구가 없다는 뜻이다. |
| `edits` | 월별 월세·관리비를 독립적으로 조정한다. `ym`은 YYYY-MM, 중복 불가다. `standard`는 기본 단가, 숫자는 해당 월 확정액, `null`은 미정이다. 생략한 항목은 온전한 계약 월에만 기본 단가를 적용한다. |
| `gapTrip` | 계약 밖에 등교하는 날만 적용한다. `home`은 본가의 하루 왕복비와 시간을 재사용한다. 생략하면 해당 날짜의 경로는 미정이다. |
| `visitsKrw`, `movingKrw` | 수경재와 자취의 본가 방문비는 독립 입력이다. 자취는 후보 입력이 있으면 공통값을 대체한다. 두 수준 모두 생략하거나 해당 후보에 `skip`을 지정하면 미반영, 명시한 `null`은 미정, 0은 지출 없음이다. 이사·중개비도 같은 규칙을 쓴다. |
| `extras` | 선택한 항목만 담는다. 1회 금액과 양의 정수 횟수를 곱한다. 지출은 더하고 절감액은 뺀다. 켜 둔 항목의 금액이 미정이면 총액도 미정이다. |

`home.fixedKrw`는 통학 전용 정기권 등 연간 고정비다. 생략하면 미반영, `null`이면 미정, 0은 지출 없음이다. 통학, 수경재, 자취 각각에 `extras`를 추가할 수 있다. 계약 구간과 납부표의 동작은 [05 문서](./05_계산엔진_상세설계.md)를 따른다.

**2027학년도 규칙**은 [기획서 4장](../집부대_서비스_기획서.md)의 계산 기준을 그대로 고정한다. 설정 파일에는 아래 `Rules`를 `rules` 키에, 학기별 근거 링크를 `sources` 키에 함께 저장한다.

```json
{
  "year": 2027,
  "terms": [
    {
      "start": "2027-03-02", "end": "2027-06-14",
      "closed": ["2027-05-03", "2027-05-05", "2027-05-13"],
      "feeKrw": 1300000, "scholarshipKrw": 200000, "feeBasis": "notice"
    },
    {
      "start": "2027-08-30", "end": "2027-12-10",
      "closed": ["2027-09-14", "2027-09-15", "2027-09-16", "2027-10-04", "2027-10-11"],
      "feeKrw": 1300000, "scholarshipKrw": 200000, "feeBasis": "assumed"
    }
  ]
}
```

**학생 A의 비교 입력**은 [기획서 8장](../집부대_서비스_기획서.md)의 시연용이다. `src/config/demo.json`에 `asOf`와 이 `input`을 묶는다. 기본 입력과의 차이는 [01 문서](./01_기능_상세명세서.md)에 정리했다.

```json
{
  "schedule": { "weekdays": [1, 2, 3, 4], "add": [], "remove": [] },
  "home": { "dailyKrw": 22000, "fixedKrw": 0, "dailyMin": 180 },
  "dorm": {
    "terms": [
      { "status": "selected", "scholarship": true },
      { "status": "selected", "scholarship": true }
    ],
    "visitsKrw": 220000, "dailyMin": null
  },
  "filter": {
    "maxDepositKrw": 5000000, "maxRentKrw": 500000, "term": 12,
    "house": null, "minSqm": 10, "maxSqm": 33
  },
  "rent": {
    "monthlyBillsKrw": 80000, "movingKrw": 200000,
    "visitsKrw": 220000,
    "choices": [
      {
        "id": "rent/campus_front", "areaCode": "campus_front", "sampleMonths": 12,
        "spans": [{ "start": "2027-03-01", "end": "2028-02-29" }],
        "depositKrw": 2000000, "rentKrw": 450000,
        "monthlyBillsKrw": null, "dailyKrw": 0, "dailyMin": null
      },
      {
        "id": "rent/goyang", "areaCode": "goyang", "sampleMonths": 12,
        "spans": [{ "start": "2027-03-01", "end": "2028-02-29" }],
        "depositKrw": 5000000, "rentKrw": 400000,
        "monthlyBillsKrw": null, "dailyKrw": 3000, "dailyMin": null
      }
    ]
  }
}
```

후보 `id`는 고유하며 같은 권역의 조건을 복사할 수 있다. 표본에서 최초로 가져올 때 계약 시작일을 확인받아 해당 개월 수의 연속 구간을 만든다. 실제 계약이 과거 거래와 동일하다고 간주하지 않는다. 가격·기간을 변경하거나 두 구간으로 나누면 `sampleMonths = null`로 전환한다. 단순 검색 필터 변경은 직접 견적으로 바꾸는 동작과 구분한다.

**학기만 계약한 가상 견적**은 학생 A의 학교 앞 단가와 같은 금액으로 계산한다. 사용자 확인에 따라 8월 말은 면제하고 다른 부분월은 전액 납부하는 예시다.

```json
{
  "id": "rent/campus-terms", "areaCode": "campus_front", "sampleMonths": null,
  "depositKrw": 2000000, "rentKrw": 450000, "monthlyBillsKrw": 80000,
  "dailyKrw": 0, "dailyMin": 20,
  "spans": [
    { "start": "2027-03-02", "end": "2027-06-14" },
    { "start": "2027-08-30", "end": "2027-12-10" }
  ],
  "edits": [
    { "ym": "2027-03", "rent": "standard", "bills": "standard" },
    { "ym": "2027-06", "rent": "standard", "bills": "standard" },
    { "ym": "2027-08", "rent": 0, "bills": 0 },
    { "ym": "2027-12", "rent": "standard", "bills": "standard" }
  ]
}
```

## 4. 계산 함수와 반환값

```ts
type MonthBill = {
  ym: string
  coverage: 'full' | 'partial' | 'outside'
  rentKrw: number | null
  billsKrw: number | null
  usesStandardRent: boolean
}
type LeaseLedger = {
  months: MonthBill[]
  standardRentMonths: number
  standardRentKrw: number
  remainingRentKrw: number | null
  uncoveredDates: string[]
}
type Line = { item: string, krw: number | null }
type CostRow = {
  id: string
  lines: Line[]
  annualKrw: number | null
  upfrontKrw: number | null
  skipped: string[]
  refundableKrw: number
  remainingRentKrw: number | null
  annualMin: number | null
}
type Omission = {
  id: string
  reason: 'dormExcluded' | 'pending' | 'noData' | 'outOfFilter'
}
type DormPoint = { days: number, homeKrw: number, dormKrw: number }
type DormGraph = {
  points: DormPoint[]
  equalDay: number | null
  cheaperFrom: number | null
  flatWinner: 'home' | 'dorm' | 'tie' | null
}
type Comparison = {
  rows: CostRow[]
  ledgers: Record<string, LeaseLedger | null>
  omitted: Omission[]
  cheapestIds: string[]
  fastestIds: string[]
  dormGraph: DormGraph | null
  rentCapsKrw: Record<string, number | null>
}
type Result = {
  days: number
  termDays: [number, number]
  maxDays: number
  base: Comparison
  ifSelected: Comparison | null
}
type RentalComparison = {
  referenceId: string
  targetId: string
  annualDeltaKrw: number | null
  monthlyPremiumKrw: number | null
  savedMin: number | null
  krwPerSavedHour: number | null
}
declare function filterDeals(deals: Deal[], filter: Filter): Deal[]
declare function summarize(areas: Area[], filtered: Deal[]): AreaSummary[]
declare function buildLeaseLedger(
  choice: RentalChoice, windowStartYm: string, schoolDates: string[],
  commonBillsKrw: number | null
): LeaseLedger | null
declare function compare(input: ComparisonInput, rules: Rules, filtered: Deal[] | null): Result
declare function buildDormGraph(
  maxDays: number, home: ComparisonInput['home'], dormAnnualKrw: number
): DormGraph
declare function compareRentals(
  result: Comparison, referenceId: string, targetId: string
): RentalComparison | null
```

### 비교표와 순위

- `filterDeals`를 한 번 호출해 같은 결과를 `summarize`와 `compare`에 전달한다. 표본을 읽지 못하면 `null`, 성공했지만 0건이면 `[]`다. 집계 배열은 0건인 권역까지 포함하며 화면은 1건 이상부터 표시한다.
- 행 ID는 `home`, `dorm` 또는 `RentalChoice.id`다. `omitted`는 해당 후보를 두 순위에서 모두 뺄 때만 쓴다. 자료 누락과 검색 조건 이탈은 `sampleMonths`가 있는 후보에만 적용한다. 직접 입력한 후보는 별도로 계산한다.
- `ledgers[id]`에는 자취 후보별 청구표를 담는다. `windowStartYm`은 첫 학기 시작월이다. 계약 미정이면 청구표는 `null`이다. 그 밖에는 첫해 12행에 비계약 월도 `outside`로 표시한다. `standardRentKrw`는 후보의 기본 월세, `standardRentMonths`는 그 단가를 적용한 횟수다. `uncoveredDates`는 계약 밖의 등교일이다. 그 날짜의 경로가 미정이면 해당 지표를 보류한다.
- `skipped`는 꺼 둔 부가 항목의 이름을 담는다. 이 항목은 `lines`에서 제외한다. 사용자가 켠 항목 중 비용이 미정인 내역은 `krw: null`로 남긴다. 조건이 달라지면 현재 적용 중인 값과 미반영 항목을 재생성한다.
- 선택한 비용의 미정값이나 누락된 월 요금이 있으면 `annualKrw = null`이다. 나머지는 `lines`의 합이다. 장학금과 절감액만 음수다. 입주 자금, 남은 월세와 시간은 필요한 값이 확인된 항목별로 계산한다.
- `rentCapsKrw`는 자취 행 ID별 월세 상한이다. 해당 행이나 비교에 포함한 통학·수경재의 지출이 미정이면 값은 `null`이다. 미선발 등으로 제외된 대안은 계산에 영향을 주지 않는다.
- 시간 미입력은 `annualMin = null`이다. `cheapestIds`는 연간 지출이 있는 행, `fastestIds`는 시간이 있는 행에서 각각 공동 최솟값을 찾는다. 각각 후보가 두 개 미만이면 빈 배열이다. 0원과 0분은 유효하다.
- `days`는 두 `termDays`의 합이다. `maxDays`는 모든 평일을 고르고 같은 학기 내 예외를 적용한 일수다. 대기 중에만 `ifSelected`를 채운다.

### 그래프와 지역 간 비교

수경재를 두 학기 모두 이용하고 통학과 수경재의 연간 지출이 모두 확인되면 `buildDormGraph`를 호출한다. 그 외에는 `dormGraph = null`이다. `points`는 1일부터 `maxDays`까지 하루 간격이고 현재 점은 `points[days - 1]`이다. 학생 A 예시의 110일에는 두 값이 2,420,000원이고 111일에 통학비는 2,442,000원이다. 왕복비가 0원일 때만 `flatWinner`를 채운다.

`compareRentals`는 서로 다른 두 자취 행이 있어야 한다. 같은 행을 두 번 고르거나, 자취가 아닌 행을 고르거나, 한 행이 제외됐다면 `null`을 반환한다. 두 행이 유효하면 입력이 확인된 항목을 각각 돌려준다.

| 필드 | 기준과 누락 처리 |
|---|---|
| `annualDeltaKrw` | 비교 대상 지출에서 기준 지출을 뺀 값. 어느 한쪽의 연간 지출이 미정이면 `null` |
| `monthlyPremiumKrw` | 기준과 연간 지출이 같아지는 대상의 월세 상한에서 기준의 기본 월세를 뺀 값이다. 지출이 미정이거나 대상의 기본 단가 적용 횟수가 0이면 `null`이다. |
| `savedMin` | 기준 연간 시간에서 비교 대상 연간 시간을 뺀 분. 음수면 비교 대상이 더 오래 걸린다. 어느 한쪽의 시간이 빠지면 `null` |
| `krwPerSavedHour` | 더 빠른 선택에 추가 지출이 있을 때만 계산한 시간당 원 단가. 비용이나 시간 미확인, 동률, 비용까지 절감되는 경우에는 `null` |

학생 A의 두 후보에 고양동 왕복 50분과 학교 앞 왕복 20분을 추가 입력한 경우다. [05 문서](./05_계산엔진_상세설계.md)의 방향과 반올림 규칙을 적용한다.

```json
{
  "referenceId": "rent/goyang",
  "targetId": "rent/campus_front",
  "annualDeltaKrw": 264000,
  "monthlyPremiumKrw": 28000,
  "savedMin": 3360,
  "krwPerSavedHour": 4714
}
```

**학생 A의 고양동 결과 행**

```json
{
  "id": "rent/goyang", "skipped": [],
  "lines": [
    { "item": "rent", "krw": 4800000 },
    { "item": "bills", "krw": 960000 },
    { "item": "travel", "krw": 336000 },
    { "item": "visits", "krw": 220000 },
    { "item": "moving", "krw": 200000 },
    { "item": "extra", "krw": 0 }
  ],
  "annualKrw": 6516000, "upfrontKrw": 5680000,
  "refundableKrw": 5000000, "remainingRentKrw": 0, "annualMin": null
}
```

## 5. P1 외부 조회 인터페이스

두 요청은 사용자가 조회를 선택할 때만 보낸다. `Content-Type: application/json`을 사용하고 응답은 `Cache-Control: no-store`로 돌려준다. 아래 위치와 응답은 형식을 설명하는 테스트 값이다.

### POST /api/places

```json
{ "query": "예시역" }
```

```json
{ "items": [{ "label": "예시역", "lat": 37.65, "lng": 126.89 }] }
```

앞뒤 공백을 제거한 1~80자 검색어를 [카카오 로컬 키워드 검색](https://developers.kakao.com/docs/ko/local/dev-guide)에 전달한다. `documents[].place_name`을 표시명으로 쓰고 문자열 `x`를 경도, `y`를 위도 숫자로 바꾼다. 상위 다섯 곳까지만 반환한다. 일치하는 곳이 없으면 HTTP 200과 빈 목록을 돌려준다.

### POST /api/transit

```json
{
  "from": { "lat": 37.65, "lng": 126.89 },
  "to": { "lat": 37.72, "lng": 126.9 }
}
```

```json
{ "items": [{ "fareKrw": 1600, "durationMin": 35, "source": "odsay" }] }
```

한 요청은 한 방향만 계산한다. 위도는 −90~90, 경도는 −180~180의 유한한 수여야 한다. [ODsay 대중교통 길찾기](https://lab.odsay.com/guide/releaseReference)의 `searchPubTransPathT`에 출발 경도·위도를 `SX, SY`, 도착 경도·위도를 `EX, EY`로 보낸다. `output=json`을 지정한다.

도시 내 결과인 `result.searchType = 0`에서 `path[].info.payment`와 `totalTime`을 요금과 시간으로 변환한다. 다른 응답 형식은 지원 여부를 확인할 때까지 수동 입력으로 돌린다. 사용자가 고른 양방향 경로를 합산할 때만 하루 왕복 값을 채운다. 한 방향 응답을 두 배로 만들지 않는다.

### 실패 처리

```json
{ "error": { "code": "UPSTREAM_TIMEOUT", "retryable": true } }
```

| HTTP | 코드 | 화면 동작 |
|---|---|---|
| 400 | `INVALID_INPUT` | 입력 칸에서 형식 수정 |
| 422 | `UNSUPPORTED_ROUTE` | 지원하지 않는 경로 안내 후 직접 입력 |
| 429 | `RATE_LIMITED` | 자동 재시도 중지, 수동 입력 안내 |
| 502 | `UPSTREAM_INVALID` | 외부 응답 형식 오류. 기존 수동 값을 유지 |
| 503 | `NOT_CONFIGURED` | 해당 연동을 숨기고 수동 입력 유지 |
| 504 | `UPSTREAM_TIMEOUT` | 5초 후 요청을 중단하고 사용자가 다시 시도할 수 있게 함 |

시연 중 자동 반복 요청을 하지 않는다. 정상 조회로 경로가 없으면 `items: []`로 반환한다. 도착 순서가 바뀐 이전 요청, 취소한 요청, 수동 값으로 바꾼 뒤 도착한 응답은 무시한다. 외부 API의 원문 오류와 서버 키를 클라이언트에 전달하지 않는다.
