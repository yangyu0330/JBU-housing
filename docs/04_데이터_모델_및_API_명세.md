# 04. 데이터 모델 및 API 명세

[전체 문서](../README.md) · 이전 [시스템 아키텍처](./03_시스템_아키텍처.md) · 다음 [계산엔진](./05_계산엔진_상세설계.md)

P0에서 화면은 정적 월세 파일을 한 번 읽고 TypeScript 함수를 호출한다. P1에서만 장소 검색과 길찾기용 HTTP 요청을 보낸다. 아래 타입과 예시는 설계 기준이다. 현재 [앱 타입](../src/domain/types.ts)과 [P0 구현 보충 사항](./07_P0_구현_및_검수.md#계산과-표시-기준)에서 정기권 일반 운임과 학기별 내역 등 추가 필드를 확인할 수 있다.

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
  leaseStartYm: string | null
  leaseEndYm: string | null
}
type Area = {
  areaCode: string
  name: string
  anchor: (Point & { label: string, sourceUrl: string }) | null
}
type RentalData = {
  version: 1
  snapshotId: string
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
  byHouse: Partial<Record<House, number>>
  band: 'none' | 'sparse' | 'limited' | 'usable'
  rentQuartilesKrw: [number, number, number] | null
  mode: (Pair & { count: number }) | null
}
```

| 원본 | 변환 방법 |
|---|---|
| [rent_transactions.csv](../rent_transactions.csv) | `transaction_id → id`, `area_code → areaCode`, `contract_type → contract`, `contract_date → signedOn`, `housing_type → house`, `area_sqm → sqm`, `area_basis → basis`, `lease_months → months`, `lease_start_ym → leaseStartYm`, `lease_end_ym → leaseEndYm`, `deposit_krw → depositKrw`, `monthly_rent_krw → rentKrw` |
| [rent_by_area.csv](../rent_by_area.csv) | 15개 `area_code → areaCode`, `area_name → name`. `data/areas.json`에서 같은 키의 확인된 기준점을 결합한다. 없으면 `anchor = null` |
| [rent_candidates.csv](../rent_candidates.csv) | 신규이면서 보증금 1천만 원 이하인 1,020개 거래와 행 단위로 대조한다. 배열에 덧붙이지 않는다. |

`snapshotId`는 배포본 식별자 `rent-20261219-v1`이다. 정정 시에도 바꾼다. `version`은 형식 버전이다. `asOf`는 `2026-12-19`, `from`은 `2025-12-19`, `to`는 `2026-12-18`이다. UTF-8 BOM과 인용 부호를 처리한다. 중복 키, 없는 권역, 잘못된 날짜·금액을 원본 행 번호와 함께 보고한다.

계약 연월은 공개된 값만 옮긴다. 기간 미상은 `null`로 둔다. `months`는 두 연월의 차이로 실제 청구 횟수는 따로 확인한다. `byHouse`는 현재 필터에 남은 유형별 건수다. 합은 `count`와 같고 두 유형 이상이면 ‘유형 혼합’으로 표시한다.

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
  "months": 12, "leaseStartYm": "2027-02", "leaseEndYm": "2028-02",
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
type Rules = { year: number, terms: [Term, Term], shuttles?: ShuttleTrip[] }
type Schedule = {
  weekdays: number[]
  secondWeekdays?: number[]
  add: string[]
  remove: string[]
}
type TermNo = 1 | 2
type Trip = { dailyKrw: number | null, dailyMin: number | null, journey?: Journey }
type RouteOverride = {
  when: { term: TermNo, weekday?: number } | { ym: string } | { date: string }
  use: 'home' | Trip
}
type RouteInput = Trip & {
  overrides?: RouteOverride[]
  pass?: { monthlyKrw: number | null, months: string[], regularKrw?: number | null }
}
type Extra = {
  label: string
  kind: 'expense' | 'saving'
  unitKrw: number | null
  frequency: 'once' | 'manual' | 'schoolDay' | 'month' | 'term'
  count?: number
  months?: string[]
  previousMonths?: string[]
}
type DormTerm = {
  status: 'selected' | 'pending' | 'excluded'
  scholarship: boolean
  feeKrw?: number
  scholarshipKrw?: number
  paidAtEntryKrw?: number
}
type Stay = { kind: 'home' } | { kind: 'rent', roomId: string }
          | { kind: 'inactive' } | { kind: 'unknown' }
type Leg = Stay | { kind: 'dorm', fallback?: Stay }
type Plan = {
  id: string
  terms: [Leg, Leg]
  passMonths?: Record<string, string[]>
  selectedPassMonths?: Record<string, Record<string, string[]>>
  extras?: Extra[]
}
type TransactionSource =
  | { kind: 'deal', snapshotId: string, dealId: string }
  | { kind: 'mode', snapshotId: string, months: number }
type Source = TransactionSource
  | { kind: 'manual', reference?: Pair & { source: TransactionSource, spans: LeaseSpan[] } }
type LeaseSpan = { start: string, end: string, cycle: 'calendar' | 'anniversary' }
type Charge = 'standard' | number | null
type MonthEdit = {
  ym: string
  previous?: Partial<Record<'rent' | 'bills', Charge>>
  rent?: Charge
  bills?: Charge
}
type RentalChoice = Pair & RouteInput & {
  id: string
  name?: string
  areaCode: string | null
  source: Source
  entry: 'new' | 'existing'
  preWindowKrw: number | null
  paidAtEntryKrw?: number
  spans: LeaseSpan[]
  edits?: MonthEdit[]
  monthlyBillsKrw?: number | null
  gapTrip?: 'home' | RouteInput
  visitsKrw?: number | null | 'skip'
  movingKrw?: number | null | 'skip'
  extras?: Extra[]
}
type SharedBill = { label: string, krw: number | null, roomId?: string, ym?: string }
type ComparisonInput = {
  schedule: Schedule
  plans: Plan[]
  common?: SharedBill[]
  home?: RouteInput & { fixedKrw?: number | null, extras?: Extra[] }
  dorm?: {
    terms: [DormTerm, DormTerm]
    dailyMin: number | null
    overrides?: RouteOverride[]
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

### 어떤 계획을 계산할지 정한다

- `plans`에는 선택한 행만 담는다. `home`은 경로 정보다. 본가 단독 행을 원할 때만 두 학기를 `home`으로 지정한 계획을 넣는다. 본가가 전혀 필요 없으면 객체를 생략한다. 수경재도 같다.
- `Plan.id`는 비교 행, `RentalChoice.id`는 방이나 견적, `Deal.id`는 특정 자료의 거래다. 계획은 `roomId`로 방을 참조한다. 방이나 보증금·통학 조건이 달라지면 별도 견적을 만든다.
- `dorm.terms`는 학기별 선발 상태와 금액이다. 입사 학기에만 공지값 또는 우선 적용할 수정액과 장학금을 사용한다. `Leg.kind = 'dorm'`인 학기에 선발되면 입사하고 미선발이면 `fallback`을 쓴다. 대안이 없으면 `unknown`이다. `inactive`는 해당 학기 등교일이 0일일 때만 유효하다.
- `extras`의 `schoolDay`와 `term`은 항목을 붙인 계획·기숙사·방·본가의 적용 범위만 센다. `manual`은 양의 정수 `count`, `month`는 중복 없는 `months`를 사용한다. `once`는 한 번이다. 자동 횟수는 다시 계산해 결과 내역에 남긴다.

**본가를 대체 경로로만 쓰는 예시**다. 1학기 입사 확정, 2학기 대기다. 추가 지출은 선택하지 않았다.

```json
{
  "schedule": { "weekdays": [1, 2, 3, 4], "add": [], "remove": [] },
  "plans": [{
    "id": "spring-dorm",
    "terms": [{"kind":"dorm"}, {"kind":"dorm","fallback":{"kind":"home"}}]
  }],
  "home": { "dailyKrw": 22000, "dailyMin": 180 },
  "dorm": {
    "terms": [
      {"status":"selected","scholarship":true},
      {"status":"pending","scholarship":true}
    ],
    "dailyMin": 10
  },
  "filter": {"maxDepositKrw":null,"maxRentKrw":null,"term":"all","house":null,"minSqm":10,"maxSqm":33},
  "rent": { "monthlyBillsKrw": null, "choices": [] }
}
```

### 값의 우선순위와 누락 처리

| 입력 | 해석 |
|---|---|
| `weekdays`, `secondWeekdays` | 2학기 생략 시 1학기와 같다. 빈 배열은 정기 등교 없음이다. 두 학기 밖의 날짜 예외는 무시한다. |
| `overrides` | 해당 날짜 → 학기와 요일 → 해당 월 → 학기 → 기본 왕복값 순으로 한 쌍을 선택한다. 같은 우선순위 중복은 거절한다. 본가 자체에는 다시 `home`을 지정할 수 없다. |
| `pass`, `passMonths` | 정기권 월 단가와 이용 월, 미적용 월의 일반 왕복비 `regularKrw`를 저장한다. 일부 기간만 쓸 때는 계획별로 확인한 월 배열을 경로 ID에 연결한다. 본가는 `home`, 방은 방 ID, 대체 경로는 `gap/방ID`다. 빈 배열은 사용 안 함이며 혼합 계획에서 미확인 상태는 필드 생략으로 구분한다. |
| `selectedPassMonths` | 대기 중인 수경재 학기 중 해당 계획에서 선발로 가정한 학기만 키에 넣는다. `1`, `2`, `1-2` 각각에 경로별 이용 월을 저장한다. 해당 학기가 없으면 기본 `passMonths`를 읽는다. 다른 조합의 확인값을 가져오지 않는다. |
| `filter.term`, `source` | 거래 검색은 전체·단기·정확한 개월 수 중 선택한다. 개별 선택은 저장한 버전과 ID, 대표 조합은 버전·권역·보증금·월세·기간을 검사한다. `manual`은 필터와 독립이며 `areaCode: null`이 가능하다. |
| `entry`, `preWindowKrw` | 신규 또는 거주 중 여부, 이번 선택 때문에 비교 시작 전 새로 부담하는 비용이다. 0은 없음, `null`은 미정이다. 같은 학기·월에 귀속한 선납액은 다시 넣지 않는다. |
| `paidAtEntryKrw` | 기숙사는 해당 학기, 자취는 해당 방의 첫 입주 자금에서 이미 낸 금액이다. 기본값은 0이다. 입주 잔액에서만 뺀다. 이미 입주한 기존 방은 새 입주 자금이 0원이다. |
| `common` | 어떤 선택에도 남는 공통 부담이다. 동일 청구가 방의 납부표에도 있다면 `roomId`와 `ym`을 함께 지정한다. 해당 월 월세·관리비 전액을 순위용 합계에서 한 번 제외한다. |
| `spans` | 겹치지 않는 계약 구간으로 양 끝 날짜를 포함한다. 빈 배열은 기간 미정이다. `calendar`는 달력 기준, `anniversary`는 계약일 기준으로 매월 납부한다. |
| `monthlyBillsKrw` | **후보 필드 생략**만 공통값 사용이다. `null`은 이 방의 미정, 0은 전부 포함, 양수는 별도 청구 합계다. 관리비만 포함되면 남은 공과금을 받는다. |
| `edits` | 청구 기준월 `ym`별로 월세와 관리비를 독립 수정한다. `standard`는 기본 단가, 숫자는 확정액, `null`은 미정이다. 생략 시 온전한 회차만 기본 단가를 적용한다. 중복 월은 거절한다. 바뀐 예외는 [계산 규칙](./05_계산엔진_상세설계.md)에 따라 재확인한다. |
| `gapTrip` | 해당 방을 선택한 학기 중 계약 밖 등교일의 대체 경로다. `home`이면 본가 경로를 참조한다. 생략하면 해당 경로는 미정이다. |
| `visitsKrw`, `movingKrw` | 수경재와 자취 귀가비는 독립이다. 자취는 후보 입력이 공통값보다 우선이다. 둘 다 생략하거나 후보가 `skip`이면 미반영, `null`은 미정, 0은 지출 없음이다. 첫 이사·중개비도 같은 규칙이다. |
| `home.fixedKrw` | 본가 단독 계획의 연 고정비다. 정기권으로 입력한 비용은 고정비에서 뺀다. 생략은 미반영, `null`은 미정이다. |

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
  "plans": [
    {"id":"home", "terms":[{"kind":"home"},{"kind":"home"}]},
    {"id":"dorm", "terms":[{"kind":"dorm"},{"kind":"dorm"}]},
    {"id":"rent/campus_front", "terms":[{"kind":"rent","roomId":"front"},{"kind":"rent","roomId":"front"}]},
    {"id":"rent/goyang", "terms":[{"kind":"rent","roomId":"gy"},{"kind":"rent","roomId":"gy"}]}
  ],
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
        "id": "front", "areaCode": "campus_front",
        "source": {"kind":"mode","snapshotId":"rent-20261219-v1","months":12},
        "entry": "new", "preWindowKrw": 0,
        "spans": [{ "start": "2027-03-01", "end": "2028-02-29", "cycle": "calendar" }],
        "depositKrw": 2000000, "rentKrw": 450000,
        "dailyKrw": 0, "dailyMin": null
      },
      {
        "id": "gy", "areaCode": "goyang",
        "source": {"kind":"mode","snapshotId":"rent-20261219-v1","months":12},
        "entry": "new", "preWindowKrw": 0,
        "spans": [{ "start": "2027-03-01", "end": "2028-02-29", "cycle": "calendar" }],
        "depositKrw": 5000000, "rentKrw": 400000,
        "dailyKrw": 3000, "dailyMin": null
      }
    ]
  }
}
```

예시의 두 방은 과거 대표 가격을 참고해 새 학년도에 3월부터 계약하는 가정이다. 과거 계약의 날짜를 개인 계약에 그대로 넣지 않는다. 가격·기간을 바꾸거나 구간을 나누면 `source.kind = 'manual'`로 바꾼다. `source.reference`에는 참고한 거래나 대표 조합의 식별 정보와 수정 전 보증금·월세·계약 구간을 남긴다. 같은 가격으로 기간만 바꿨는지 표시할 때 이 값을 사용한다. 복사한 계획과 방에는 새 ID를 부여한다.

**학기만 계약한 가상 견적**은 학생 A의 학교 앞 단가와 같은 금액으로 계산한다. 사용자 확인에 따라 8월 말은 면제하고 다른 부분월은 전액 납부하는 예시다.

```json
{
  "id": "rent/campus-terms", "areaCode": "campus_front", "source": {"kind":"manual"},
  "entry": "new", "preWindowKrw": 0,
  "depositKrw": 2000000, "rentKrw": 450000, "monthlyBillsKrw": 80000,
  "dailyKrw": 0, "dailyMin": 20,
  "spans": [
    { "start": "2027-03-02", "end": "2027-06-14", "cycle": "calendar" },
    { "start": "2027-08-30", "end": "2027-12-10", "cycle": "calendar" }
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
  periods: { start: string, end: string }[]
  reconfirm?: ('rent' | 'bills')[]
  rentKrw: number | null
  billsKrw: number | null
  usesStandardRent: boolean
}
type LeaseLedger = {
  months: MonthBill[]
  allCharges: MonthBill[]
  standardRentMonths: number
  standardRentKrw: number
  remainingRentKrw: number | null
  remainingBillsKrw: number | null
  uncoveredDates: string[]
}
type Line = {
  item: string, krw: number | null, roomId?: string
  count?: number, unitKrw?: number | null, frequency?: Extra['frequency']
}
type Entry = { placeId: string, start: string, dueKrw: number | null, depositKrw: number }
type ResolvedLeg = Stay | { kind: 'dorm' }
type RouteSummary = {
  term: TermNo, routeId: string, days: number
  defaultDates: string[], passMonths?: string[] | null
  krw: number | null, minutes: number | null
}
type CostRow = {
  id: string
  terms: [ResolvedLeg, ResolvedLeg]
  entries: Entry[]
  lines: Line[]
  timing: { termsKrw: [number | null, number | null], otherKrw: number | null }
  routes: RouteSummary[]
  mobility?: Mobility
  annualKrw: number | null
  upfrontKrw: number | null
  skipped: string[]
  refundableKrw: number
  remainingRentKrw: number | null
  remainingBillsKrw: number | null
  annualMin: number | null
}
type Omission = {
  id: string
  roomId?: string
  equivalentId?: string
  reason: 'dormExcluded' | 'pending' | 'noData' | 'outOfFilter' | 'versionChanged' | 'duplicate'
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
  ledgers: Record<string, Record<string, LeaseLedger | null>>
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
  common: SharedBill[]
  base: Comparison
  alternatives: { selectedTerms: TermNo[], comparison: Comparison }[]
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
type Filtered = { snapshotId: string, deals: Deal[] }
declare function compare(input: ComparisonInput, rules: Rules, filtered: Filtered | null): Result
declare function buildDormGraph(
  maxDays: number, home: { fixedKrw: number, dailyKrw: number }, dormAnnualKrw: number
): DormGraph
declare function compareRentals(
  result: Comparison, referenceId: string, targetId: string
): RentalComparison | null
```

### 비교표와 순위

- 처음부터 `filterDeals` 결과를 `summarize`에 주고 같은 배열에 자료 버전을 붙여 `compare`에 전달한다. 읽기 실패는 `null`, 일치 0건은 `deals: []`다. 모든 권역을 집계하되 1건 이상만 화면에 노출한다.
- `days`는 두 `termDays`의 합이다. `maxDays`는 모든 평일에 같은 날짜 예외를 적용한 일수다. `base`는 대기 학기의 미선발 대안을 적용한다. `alternatives`에는 대기 학기 중 선발로 바꾼 학기 번호와 새 비교 결과를 담는다. 대기 학기가 없으면 빈 배열이다.
- 행 ID는 `Plan.id`다. `terms`에는 실제 적용한 두 거주지를 반환한다. 위 대기 예시는 기본 231만 원, `selectedTerms: [2]`이면 220만 원이며 본가 단독 행은 없다. 대기 학기가 두 개면 `[1]`, `[2]`, `[1,2]` 순으로 계산한다. `unknown`이 남으면 그 행의 연간 비용을 보류한다. 시간은 실제 등교일에 필요한 경로가 미정일 때 보류한다.
- `routes`에는 학기·경로별로 실제 출발한 일수와 비용·시간을 담는다. `defaultDates`는 날짜·요일 등 예외 경로가 적용된 날을 뺀 기본 경로 이용일이다. 정기권을 연결한 경로의 `passMonths`는 미확인이면 `null`, 미사용으로 확인하면 빈 배열이다.
- `omitted`는 계획 전체를 뺀 사유다. 같은 내용의 중복 행, 완전히 미지원인 행, 연결된 거래의 누락·버전 변경·필터 이탈을 구분한다. 미선발·대기 시 대안 없이 두 학기 모두 입사 불가라면 해당 사유를 표시한다. 다른 학기에 확정된 거주가 있으면 행을 남긴다.
- 거래 조건 때문에 빠진 계획의 `roomId`는 원인이 된 방을 가리킨다. 중복 계획의 `equivalentId`는 현재 비교표에 남아 있는 동일 계획을 가리킨다. `allCharges`는 비교 기간 전후를 포함한 실제 청구 회차다.
- `ledgers[planId][roomId]`에 해당 계획의 방별 청구표를 넣는다. 계약 미정은 `null`, 그 외에는 비교 기간의 청구 기준월 12행과 잔여액을 반환한다. `outside`는 그달에 시작하는 청구 회차가 없다는 뜻이다. `buildLeaseLedger`는 전체 기본 월세 횟수를 구한다. `compare`는 공통 청구에 해당하는 회차를 제외한 `standardRentMonths`를 계획별로 저장한다. `periods`에 실제 회차 구간을 담는다. `uncoveredDates`는 방에 배정된 학기 중 계약 밖 등교일이다. `buildLeaseLedger`의 `schoolDates`에는 해당 계획에서 이 방을 쓰는 학기의 등교일만 넘긴다.
- `annualKrw`는 선택에 따라 달라지는 `lines`의 합이다. 공통 청구는 이 합계와 `lines`에서 모두 제외한다. 미정 항목은 `krw: null`로 남기고 합계를 보류한다. `skipped`에는 꺼 둔 항목만 남긴다. 공통 부담은 `Result.common`으로 한 번 표시한다. 세부 계산은 [05 문서](./05_계산엔진_상세설계.md)를 따른다.
- `entries`는 입주 순서별 필요 잔액과 보증금이다. `upfrontKrw`는 첫 신규 입주의 잔액, `refundableKrw`는 해당 시점의 반환 예정 보증금이다. 신규 입주가 없으면 입주 잔액은 0, 현재 보증금은 따로 보존한다. 잔여 월세와 관리비는 별도 필드다.
- `rentCapsKrw`는 계획 ID별 월세 상한이다. 비교할 본가·수경재 단독 행이 없거나 필요한 금액이 미정이면 `null`이다. 방이 여러 개인 계획은 총액을 비교하고 단일 상한을 표시하지 않는다.
- `cheapestIds`와 `fastestIds`는 각각 확인된 `annualKrw`와 `annualMin`을 기준으로 공동 최솟값을 찾는다. 각각 두 행 미만이면 빈 배열이다. 0원과 0분은 유효하다.

### 그래프와 지역 간 비교

본가·수경재 단독 행이 모두 있고 왕복비 일정, 수경재 일별 비용 0원, 고정비 불변 조건을 모두 충족할 때만 `buildDormGraph`를 호출한다. 본가 고정비에는 선택한 정기권과 고정 추가 비용을 포함한다. 그 외에는 `dormGraph = null`이다. `points`는 1일부터 `maxDays`까지이고 현재 점은 `points[days - 1]`이다. 왕복비 0원일 때만 `flatWinner`를 채운다.

`compareRentals`는 서로 다른 두 자취 행이 있어야 한다. 같은 행을 두 번 고르거나, 자취가 아닌 행을 고르거나, 한 행이 제외됐다면 `null`을 반환한다. 두 행이 유효하면 입력이 확인된 항목을 각각 돌려준다.

| 필드 | 기준과 누락 처리 |
|---|---|
| `annualDeltaKrw` | 비교 대상 지출에서 기준 지출을 뺀 값. 어느 한쪽의 연간 지출이 미정이면 `null` |
| `monthlyPremiumKrw` | 기준과 연간 지출이 같아지는 대상의 월세 상한에서 기준의 기본 월세를 뺀 값이다. 지출이 미정이거나 어느 한쪽에 여러 방이 있거나 대상의 기본 단가 적용 횟수가 0이면 `null`이다. |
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
  "terms": [{"kind":"rent","roomId":"gy"},{"kind":"rent","roomId":"gy"}],
  "entries": [{"placeId":"gy","start":"2027-03-01","dueKrw":5680000,"depositKrw":5000000}],
  "lines": [
    { "item": "rent", "krw": 4800000 },
    { "item": "bills", "krw": 960000 },
    { "item": "travel", "krw": 336000 },
    { "item": "visits", "krw": 220000 },
    { "item": "moving", "krw": 200000 }
  ],
  "annualKrw": 6516000, "upfrontKrw": 5680000,
  "refundableKrw": 5000000, "remainingRentKrw": 0, "remainingBillsKrw": 0, "annualMin": null
}
```

## 5. P1 외부 조회 인터페이스

두 외부 조회 요청은 사용자가 조회를 선택할 때만 보낸다. `Content-Type: application/json`을 사용하고 응답은 `Cache-Control: no-store`로 돌려준다. 아래 위치와 응답은 형식을 설명하는 테스트 값이다.

### GET /api/capabilities

경로 편집창에서 이 앱의 서버에 연동 가능 여부만 묻는다. 응답은 `{ "places": false, "transit": false }` 형식이며 두 불리언은 해당 키의 설정 여부를 나타낸다. 외부 통신과 인증 성공 여부 검사는 하지 않는다. 키와 사용자 입력을 포함하지 않고 `Cache-Control: no-store`를 적용한다.

### POST /api/places

```json
{ "query": "예시역" }
```

```json
{ "items": [{ "label": "예시역", "lat": 37.65, "lng": 126.89 }] }
```

앞뒤 공백을 제거한 1~80자 검색어를 [카카오 로컬 키워드 검색](https://developers.kakao.com/docs/ko/local/dev-guide)에 전달한다. `documents[].place_name`을 표시명으로 쓰고 문자열 `x`를 경도, `y`를 위도 숫자로 바꾼다. 상위 다섯 곳까지만 반환한다. 일치하는 곳이 없으면 HTTP 200과 빈 목록을 돌려준다.

`kind`를 생략하거나 `keyword`로 보내면 위와 같이 동작한다. `address`를 지정하면 같은 서비스의 주소 검색을 한 번만 호출하고 `address_name`을 표시명으로 쓴다. 검색에 실패해도 다른 종류의 검색을 자동 실행하지 않는다.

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

`subPath`의 구간 종류와 시간이 확인되면 도보 합계 `walkMin`과 환승 횟수 `transfers`를 추가로 반환한다. 이 수치는 이미 총시간에 포함된 내역이다. 선택 후 편도 운임과 소요시간을 수정해 실지출과 교내 이동을 보정할 수 있다.

### P1 셔틀에 필요한 추가 정보

```ts
type ShuttleTrip = {
  term: TermNo, year: number, weekdays: number[], direction: 'toSchool' | 'fromSchool'
  stop: string, departMin: number, arriveMin: number | null
  durationMin: number | null, fareKrw: number | null
  basis: 'notice' | 'estimate' | 'unknown', sourceUrl: string
}
type ClassDay = {
  date: string, firstClassMin: number, lastClassMin: number,
  reachStopMin: number, walkToClassMin: number, walkToStopMin: number, bufferMin: number
}
```

출발·도착·수업 및 승차장 도착 시각은 해당 날짜의 한국 시각 자정부터의 분이다. 소요·도보·여유는 분 단위 길이다. 기점과 경유지 시각을 구분한다. 출발 시각만 확인되면 도착은 `null`로 두고, 소요시간을 입력한 경우에만 예상 시각을 계산한다. 이전 학기 자료는 참고용으로만 쓴다. 대기·승차·환승 시간은 [05 문서](./05_계산엔진_상세설계.md) 기준으로 합산한다.

`Trip.journey`는 [방향별 경로](../src/domain/journey.ts)다. 선택한 일반 경로와 셔틀 연결 구간, 예상 운행편, 공통·요일별 시각을 포함한다. 기존 `dailyKrw`와 `dailyMin`은 왕복 입력으로 돌아갈 때 쓴다. 편도 정보가 부족하더라도 이전 왕복값을 섞지 않는다. `ShuttleTrip`은 운행기간 `start`, `end`와 경유 여부 `via`를 함께 검사한다. 연간 결과의 [`mobility`](../src/domain/mobility.ts)에는 요일별 횟수와 편도시간, 비용 차이만 집계한다. 검색어와 좌표를 집계에 복사하지 않는다.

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

## 6. P2 입력과 반환값

[실제 타입](../src/domain/types.ts)에서 계약별 필드 세 개를 추가한다. 모두 생략하면 이전과 같은 단독 자취다. 통화는 원, 비율은 0.01% 단위 정수다. `400`은 4%다.

| 필드 | 의미 |
| --- | --- |
| `RentalChoice.sharing` | `people`은 본인을 포함한 인원이다. `bps`를 생략하면 균등 분담, 지정하면 `deposit`·`rent`·`bills`에 각각 본인 비율을 적용한다. |
| `RentalChoice.financing` | `loan.principalKrw`와 `loan.rateBps`는 대출 원금과 연 금리, `equityRateBps`는 자기자본 연 수익률이다. `months`가 없으면 계약 청구월, 빈 배열이면 재확인, 선택한 경우 연월 목록이다. |
| `RentalChoice.notice` | `id`는 LH 공고 번호, `option`은 참고한 단지·주택형이다. `source.kind`는 `manual`을 사용해 검색 조건이 바뀌어도 개인 견적을 유지한다. |
| `Entry.funding` | `loanKrw`, `equityKrw`, `interestKrw`, 선택한 `opportunityKrw`와 적용 월을 반환한다. `Entry.depositKrw`는 본인 부담 보증금 전체다. 이자의 지출 항목은 `interest`다. |

[아르바이트](../src/domain/work.ts)의 `weeklyHundredths`는 주당 가능한 근무시간을 0.01시간 단위로 저장한다. 예를 들어 주 8.5시간이면 850이다. [4년 비교](../src/domain/projection.ts)의 각 `Track`은 네 개의 계획 ID와 연도별 일회성 지출 처리, 추가·절감액으로 구성한다. 현재 선택한 시나리오에서 같은 ID를 찾아 다시 계산한다.

LH 공고와 월세지수는 정적으로 제공한다. 공고에는 인터넷 접수 기간과 원문, PDF 주소를 함께 담고, 지수에는 통계표 출처, SHA-256, 기간, 기준월, 행정구역과 실거래 권역의 대응표를 저장한다. 별도 API 키나 회원 계정은 필요 없다.
