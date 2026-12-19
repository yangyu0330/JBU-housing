"""Validate the three source CSVs, then atomically publish the public subset."""

import argparse
import csv
import json
import re
import sys
from collections import Counter
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = "rent-20261219-v1"
AS_OF, FROM, TO = "2026-12-19", "2025-12-19", "2026-12-18"
ID = re.compile(r"20261219-\d{5}-[A-Z]-\d{5}")
MONTH = re.compile(r"\d{4}-(0[1-9]|1[0-2])")
BASE_FIELDS = """transaction_id area_code area_name contract_date contract_type housing_type
area_sqm area_basis deposit_krw monthly_rent_krw annualized_rent_krw lease_start_ym lease_end_ym
lease_months lease_rent_krw is_baseline is_budget_500_50 is_budget_500_50_12m is_budget_500_50_short
district_code district_name legal_dong road_address lot_no building_name floor year_built
shuttle_area shuttle_direction geo_basis reference_lat reference_lon building_lat building_lon
building_to_stop_m road_min_m road_max_m previous_deposit_krw previous_rent_krw source_type
source_row_no snapshot_date""".split()
SUMMARY_FIELDS = """area_code area_name all_count new_count baseline_count baseline_band
deposit_p50_krw rent_p25_krw rent_p50_krw rent_p75_krw annualized_p50_krw mode_deposit_krw
mode_monthly_rent_krw mode_pair_count baseline_12m_count baseline_12m_rent_p50_krw
baseline_upto25sqm_count baseline_upto25sqm_rent_p50_krw budget_count budget_12m_count
budget_12m_rent_p50_krw budget_12m_band budget_short_count snapshot_date""".split()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path, fields):
    with path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f, strict=True)
        require(reader.fieldnames == fields, f"{path.name}:1 헤더 불일치")
        rows = []
        for row in reader:
            require(None not in row and None not in row.values(),
                    f"{path.name}:{reader.line_num} 열 개수 불일치")
            require(row["snapshot_date"] == AS_OF,
                    f"{path.name}:{reader.line_num} 기준일 불일치")
            rows.append(row)
        return rows


def integer(row, field):
    text = row[field]
    require(re.fullmatch(r"[0-9]+", text) and int(text) <= 2**53 - 1,
            f"{field} 값 오류")
    return int(text)


def month_index(value):
    require(MONTH.fullmatch(value), "계약 연월 오류")
    return int(value[:4]) * 12 + int(value[5:])


def convert(row, names, seen):
    key, code = row["transaction_id"], row["area_code"]
    require(ID.fullmatch(key) and key not in seen, f"거래 ID 오류 또는 중복 {key}")
    seen.add(key)
    require(names.get(code) == row["area_name"], f"권역 오류 {code}")
    contract, house = row["contract_type"], row["housing_type"]
    require(contract in {"신규", "갱신", "미상"}, "계약 유형 오류")
    require(house in {"단독다가구", "연립다세대", "오피스텔"}, "주택 유형 오류")
    basis = "계약면적" if house == "단독다가구" else "전용면적"
    require(row["area_basis"] == basis, "면적 기준 오류")
    day = date.fromisoformat(row["contract_date"]).isoformat()
    require(day == row["contract_date"] and FROM <= day <= TO, "계약일 오류")
    sqm = Decimal(row["area_sqm"])
    require(sqm.is_finite() and 10 <= sqm <= 33, "면적 오류")
    deposit, rent = integer(row, "deposit_krw"), integer(row, "monthly_rent_krw")
    require(rent > 0 and integer(row, "annualized_rent_krw") == rent * 12, "월세 오류")
    start, end = row["lease_start_ym"], row["lease_end_ym"]
    months = None
    if start or end or row["lease_months"] or row["lease_rent_krw"]:
        months = integer(row, "lease_months")
        require(month_index(end) - month_index(start) == months > 0, "계약기간 오류")
        require(integer(row, "lease_rent_krw") == rent * months, "계약 월세 합계 오류")
    base = contract == "신규" and deposit <= 10_000_000
    budget = base and deposit <= 5_000_000 and rent <= 500_000
    for flag, expected in (
        ("is_baseline", base), ("is_budget_500_50", budget),
        ("is_budget_500_50_12m", budget and months == 12),
        ("is_budget_500_50_short", budget and 1 <= (months or 0) <= 4),
    ):
        require(row[flag] == str(int(expected)), f"{flag} 불일치")
    return dict(id=key, areaCode=code, contract=contract, house=house,
                signedOn=day, sqm=float(sqm), basis=basis, months=months,
                leaseStartYm=start or None, leaseEndYm=end or None,
                depositKrw=deposit, rentKrw=rent)


def quartile(rows, numerator=2, field="rentKrw"):
    if not rows:
        return ""
    values = sorted(row[field] for row in rows)
    left, part = divmod((len(rows) - 1) * numerator, 4)
    return values[left] + (values[min(left + 1, len(rows) - 1)] - values[left]) * part // 4


def band(n):
    return "usable" if n >= 20 else "limited" if n >= 10 else "sparse" if n else "none"


def check_summary(row, deals):
    group = [d for d in deals if d["areaCode"] == row["area_code"]]
    new = [d for d in group if d["contract"] == "신규"]
    base = [d for d in new if d["depositKrw"] <= 10_000_000]
    budget = [d for d in base if d["depositKrw"] <= 5_000_000 and d["rentKrw"] <= 500_000]
    base12 = [d for d in base if d["months"] == 12]
    budget12 = [d for d in budget if d["months"] == 12]
    small = [d for d in base if d["sqm"] <= 25]
    p50 = quartile(base)
    pairs = Counter((d["depositKrw"], d["rentKrw"]) for d in base)
    mode = min(pairs, key=lambda p: (-pairs[p], abs(p[1] - p50), p), default=("", ""))
    values = (
        len(group), len(new), len(base), band(len(base)), quartile(base, 2, "depositKrw"),
        quartile(base, 1), p50, quartile(base, 3), p50 * 12, *mode, pairs[mode],
        len(base12), quartile(base12), len(small), quartile(small),
        len(budget), len(budget12), quartile(budget12), band(len(budget12)),
        sum(1 <= (d["months"] or 0) <= 4 for d in budget),
    )
    for field, value in zip(SUMMARY_FIELDS[2:-1], values, strict=True):
        require(row[field] == str(value), f"{field} 검산 불일치 ({row[field]} ≠ {value})")


def build(root=ROOT):
    area_rows = read(root / "rent_by_area.csv", SUMMARY_FIELDS)
    names = {row["area_code"]: row["area_name"] for row in area_rows}
    require(len(area_rows) == len(names) == 15 and all(names) and all(names.values()),
            "권역 15개 불일치 또는 중복")
    anchors = json.loads((root / "data/areas.json").read_text(encoding="utf-8"))
    require(anchors.keys() <= names.keys(), "등록되지 않은 기준점 권역")
    areas, verified = [], {}
    for code, name in names.items():
        anchor = anchors.get(code)
        if anchor and all(anchor.get(k) for k in ("lat", "lng", "sourceUrl", "label")):
            require(anchor["sourceUrl"].startswith("https://"), f"기준점 출처 오류 {code}")
            verified[code] = {k: anchor[k] for k in ("lat", "lng", "sourceUrl", "label")}
        areas.append(dict(areaCode=code, name=name, anchor=verified.get(code)))
    rows = read(root / "rent_transactions.csv", BASE_FIELDS)
    seen, deals, base = set(), [], []
    for line, row in enumerate(rows, 2):
        try:
            deal = convert(row, names, seen)
            anchor = verified.get(deal["areaCode"])
            if anchor:
                require(Decimal(row["reference_lat"]) == Decimal(str(anchor["lat"])) and
                        Decimal(row["reference_lon"]) == Decimal(str(anchor["lng"])),
                        "셔틀 기준점 불일치")
            deals.append(deal)
            if row["is_baseline"] == "1":
                base.append(row)
        except (ValueError, InvalidOperation) as exc:
            raise ValueError(f"rent_transactions.csv:{line} {exc}") from exc
    candidates = read(root / "rent_candidates.csv", BASE_FIELDS)
    require(len(candidates) == len(base) == 1020, "기본 표본 건수 불일치")
    for line, (expected, actual) in enumerate(zip(base, candidates, strict=True), 2):
        require(expected == actual, f"rent_candidates.csv:{line} 원본과 불일치")
    for line, row in enumerate(area_rows, 2):
        try:
            check_summary(row, deals)
        except ValueError as exc:
            raise ValueError(f"rent_by_area.csv:{line} {exc}") from exc
    require(len(deals) == 1721 and sum(d["contract"] == "신규" for d in deals) == 1386,
            "현재 스냅샷 건수 불일치")
    return dict(version=1, snapshotId=SNAPSHOT, asOf=AS_OF, **{"from": FROM},
                to=TO, areas=areas, deals=deals)


def publish(root=ROOT, check=False):
    payload = build(root)
    dest = root / "public/data" / f"{SNAPSHOT}.json"
    # One record per line keeps snapshot corrections visible in a diff.
    def encode(value):
        if isinstance(value, list):
            return "[" + ",\n".join(encode(item) for item in value) + "]"
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)

    content = ("{" + ",".join(encode(key) + ":" + encode(value)
                               for key, value in payload.items()) + "}\n").encode("utf-8")
    if check:
        require(dest.is_file() and dest.read_bytes() == content, "배포 자료와 재생성 결과가 다릅니다")
    else:
        dest.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=dest.parent, delete=False) as file:
            temp = Path(file.name)
            file.write(content)
        try:
            temp.replace(dest)
        finally:
            temp.unlink(missing_ok=True)
    return f"{SNAPSHOT} · {len(payload['deals'])}건 · {len(payload['areas'])}개 권역"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="재생성 결과만 대조")
    try:
        print(publish(check=parser.parse_args().check))
    except (OSError, ValueError, csv.Error) as error:
        sys.exit(str(error))
