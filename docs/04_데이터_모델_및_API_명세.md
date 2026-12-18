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
  term: 'all' | 'short' | 12 | 24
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
type Schedule = { weekdays: number[], add: string[], remove: string[] }
type RentalChoice = Pair & {
  areaCode: string
  months: 12 | 24
  monthlyBillsKrw: number | null
  dailyKrw: number | null
  dailyMin: number | null
}
type ComparisonInput = {
  schedule: Schedule
  home: { dailyKrw: number, fixedKrw: number, dailyMin: number | null }
  dorm: {
    status: 'selected' | 'pending' | 'excluded'
    scholarshipTerms: 0 | 1 | 2
    visitsKrw: number | null
    extraKrw: number
    dailyMin: number | null
  }
  filter: Filter
  rent: {
    monthlyBillsKrw: number
    movingKrw: number
    visitsKrw: number | null
    extraKrw: number
    choices: RentalChoice[]
  }
}
```

`Schedule.add`와 `remove`는 두 정규학기의 시작일~종료일 안에서만 적용한다. 학기 밖 날짜는 두 목록에서 모두 거른다. 학기 중 휴일과 주말은 명시적으로 추가할 수 있다.

`dorm.visitsKrw`와 `rent.visitsKrw`는 각각 수경재와 자취의 연간 본가 방문 교통비다. 직접 입력의 시작값은 둘 다 `null`이다. 예상 지출이 없으면 0원, 있으면 연간 금액을 저장한다. 금액으로 방문 여부나 방학 거주지를 추론하지 않는다.

`rent.monthlyBillsKrw`는 공통 월 관리비·공과금이다. `RentalChoice.monthlyBillsKrw`는 후보별 월 합계다. `null`이면 공통값을 사용하고 0원이면 실제 0원을 쓴다. 후보를 새 사례로 교체하면 새 입력이 없는 한 `null`로 시작한다.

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
    "status": "selected", "scholarshipTerms": 2,
    "visitsKrw": 220000, "extraKrw": 0, "dailyMin": null
  },
  "filter": {
    "maxDepositKrw": 5000000, "maxRentKrw": 500000, "term": 12,
    "house": null, "minSqm": 10, "maxSqm": 33
  },
  "rent": {
    "monthlyBillsKrw": 80000, "movingKrw": 200000,
    "visitsKrw": 220000, "extraKrw": 0,
    "choices": [
      {
        "areaCode": "campus_front", "months": 12,
        "depositKrw": 2000000, "rentKrw": 450000,
        "monthlyBillsKrw": null, "dailyKrw": 0, "dailyMin": null
      },
      {
        "areaCode": "goyang", "months": 12,
        "depositKrw": 5000000, "rentKrw": 400000,
        "monthlyBillsKrw": null, "dailyKrw": 3000, "dailyMin": null
      }
    ]
  }
}
```

`choices`의 권역 코드는 중복될 수 없다. 같은 권역·기간·보증금·월세 조합이 필터를 통과했는지 확인한다. 새 자료에서는 예시 조합을 다시 검증하고 사라지면 사용자에게 다시 선택하도록 안내한다.

## 4. 계산 함수와 반환값

```ts
type Line = { item: string, krw: number | null }
type CostRow = {
  id: string
  lines: Line[]
  annualKrw: number | null
  upfrontKrw: number
  refundableKrw: number
  remainingRentKrw: number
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
- 행 ID는 `home`, `dorm`, `rent/권역코드`다. `omitted`에는 두 순위에서 모두 제외할 사유만 담는다. 왕복비나 시간이 빠진 유효 후보는 `rows`에 남긴다.
- 왕복비가 비면 `lines`의 `travel` 항목을, 본가 방문 교통비가 미정이면 `visits` 항목을 `krw: null`로 둔다. 한 항목이라도 미정이면 `annualKrw = null`이다. 입주 자금과 반환 예정 보증금은 그대로 계산한다. 모두 확인되면 `annualKrw`는 내역 합계이고 장학금만 음수다.
- `rentCapsKrw`는 자취 행 ID별 월세 상한이다. 해당 행이나 비교에 포함한 통학·수경재의 지출이 미정이면 값은 `null`이다. 미선발 등으로 제외된 대안은 계산에 영향을 주지 않는다.
- 시간 미입력은 `annualMin = null`이다. `cheapestIds`는 연간 지출이 있는 행, `fastestIds`는 시간이 있는 행에서 각각 공동 최솟값을 찾는다. 각각 후보가 두 개 미만이면 빈 배열이다. 0원과 0분은 유효하다.
- `days`는 두 `termDays`의 합이다. `maxDays`는 모든 평일을 고르고 같은 학기 내 예외를 적용한 일수다. 대기 중에만 `ifSelected`를 채운다.

### 그래프와 지역 간 비교

`buildDormGraph`는 `compare` 내부에서 수경재의 연간 지출이 확인된 결과별로 호출한다. 수경재가 없거나 지출이 미정이면 `dormGraph = null`이다. `points`의 각 점은 1일부터 `maxDays`까지 하루 간격으로 정렬한다. 현재 점은 `points[days - 1]`이다. 학생 A의 기본 입력에서 110일 점은 두 값이 2,420,000원이고, 111일 점의 통학비는 2,442,000원이다. 왕복비가 0원일 때만 `flatWinner`를 채운다.

`compareRentals`는 서로 다른 두 자취 행이 있어야 한다. 같은 행을 두 번 고르거나, 자취가 아닌 행을 고르거나, 한 행이 제외됐다면 `null`을 반환한다. 두 행이 유효하면 입력이 확인된 항목을 각각 돌려준다.

| 필드 | 기준과 누락 처리 |
|---|---|
| `annualDeltaKrw` | 비교 대상 지출에서 기준 지출을 뺀 값. 어느 한쪽의 연간 지출이 미정이면 `null` |
| `monthlyPremiumKrw` | 기준과 비용이 같아질 때까지 비교 대상에 더 낼 수 있는 월세. 음수는 필요한 인하액을 뜻한다. 어느 한쪽의 연간 지출이 미정이면 `null` |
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
  "id": "rent/goyang",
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
