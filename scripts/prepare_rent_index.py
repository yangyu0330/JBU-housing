"""Rebuild the small timing reference from REB's monthly (new series) table XLSX."""

import argparse
import csv
import hashlib
import json
import math
import re
import xml.etree.ElementTree as ET
import zipfile
from datetime import date, timedelta
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src/config/rent-index-202611.json"
SOURCE = "https://www.reb.or.kr/r-one/portal/bbs/rpt/selectBulletinPage.do?bbCd=RPT&seq=3267"
REGIONS = {"41281": "고양시 덕양구", "41285": "고양시 일산동구", "41630": "양주시"}
FIRST, LAST, BASE = "2021-12", "2026-11", "2026-06"


def periods(first=FIRST, last=LAST):
    year, month = map(int, first.split("-"))
    out = []
    while (key := f"{year:04}-{month:02}") <= last:
        out.append(key)
        year, month = year + month // 12, month % 12 + 1
    return out


def areas():
    """Each study area is inside one administrative district in the snapshot."""
    mapping = {}
    with (ROOT / "rent_transactions.csv").open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            area, code = r["area_code"], r["district_code"]
            if code not in REGIONS or mapping.setdefault(area, code) != code:
                raise ValueError(f"권역에 대응하는 지역을 확인하세요. {area}")
    return dict(sorted(mapping.items()))


def read_rows(book):
    # This edition stores dates as Excel day numbers in the header and has
    # cached results. Read only the public source table, never run formulas.
    with zipfile.ZipFile(book) as z:
        names = [n.attrib["name"] for n in ET.fromstring(z.read("xl/workbook.xml")).findall(".//{*}sheet")]
        if names[13:14] != ["매매전세월세"]:
            raise ValueError("2026년 11월 시계열(신) 테이블의 14번째 시트를 확인하세요.")
        strings = ["".join(n.itertext()) for n in ET.fromstring(z.read("xl/sharedStrings.xml"))]
        with z.open("xl/worksheets/sheet14.xml") as stream:
            for _, node in ET.iterparse(stream):
                if not node.tag.endswith("}row"):
                    continue
                row = {}
                for cell in node.findall("{*}c"):
                    value = cell.findtext("{*}v")
                    if value is not None:
                        column = re.sub("[0-9]", "", cell.attrib["r"])
                        row[column] = strings[int(value)] if cell.get("t") == "s" else value
                yield row
                node.clear()


def extract(rows):
    header = next(rows)
    if [header.get(c) for c in "FGI"] != ["지역코드", "주택구분", "통계량"]:
        raise ValueError("지역·주택·지수 열이 다릅니다.")
    dates = {}
    for c, v in header.items():
        if v.isdigit() and int(v) > 30000:
            ym = (date(1899, 12, 30) + timedelta(days=int(v))).isoformat()[:7]
            # The workbook has two distinct June 2021 observations. Never
            # choose between them. Use the latest 60 single-observation months.
            if ym < FIRST:
                continue
            if ym in dates:
                raise ValueError(f"중복 월 {ym}")
            dates[ym] = c
    months = periods()
    if not dates or max(dates) != LAST or not set(months).issubset(dates):
        raise ValueError("자료의 마지막 월과 연속된 기간을 확인하세요.")
    series = {}
    for row in rows:
        code = row.get("F")
        if code not in REGIONS or row.get("G") != "00.종합" or row.get("I") != "월세지수":
            continue
        if code in series:
            raise ValueError(f"중복 지역 {code}")
        series[code] = [float(row.get(dates[m], "nan")) for m in months]
    return dict(sorted(series.items()))


def content_digest(data):
    """Detect a change to the extracted series or its source in an offline check."""
    values = {key: value for key, value in data.items() if key != "contentSha256"}
    canonical = json.dumps(values, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def validate(data):
    if data.get("source") != SOURCE or not re.fullmatch(r"[0-9a-f]{64}", data.get("sha256") or ""):
        raise ValueError("시계열 출처와 원본 파일의 SHA-256을 확인하세요.")
    if (data["from"], data["to"], data["base"], data["regions"]) != (FIRST, LAST, BASE, REGIONS):
        raise ValueError("지수 기준이나 지역 불일치")
    if data["areas"] != areas() or set(data["values"]) != set(REGIONS):
        raise ValueError("권역·지역 연결 확인 필요")
    months = periods()
    for code, series in data["values"].items():
        if (len(series) != len(months) or series[months.index(BASE)] != 100
                or any(type(i) not in (int, float) or not math.isfinite(i) or i <= 0 for i in series)):
            raise ValueError(f"지수 누락 또는 기준월 불일치 {code}")
    if data.get("contentSha256") != content_digest(data):
        raise ValueError("저장한 지수 자료가 달라졌습니다. 원본에서 다시 추출해 주세요.")


def snapshot(book):
    data = {"source": SOURCE, "sha256": hashlib.sha256(book.read_bytes()).hexdigest(),
            "from": FIRST, "to": LAST, "base": BASE, "regions": REGIONS, "areas": areas(),
            "values": extract(read_rows(book))}
    data["contentSha256"] = content_digest(data)
    validate(data)
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("book", type=Path, nargs="?")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if not args.check and not args.book:
        parser.error("원본 시계열(신) 테이블 XLSX가 필요합니다.")
    if args.check:
        current = json.loads(OUTPUT.read_text(encoding="utf-8"))
        validate(current)
        if args.book and snapshot(args.book) != current:
            raise ValueError("포함한 지수와 원본이 다릅니다.")
    else:
        content = json.dumps(snapshot(args.book), ensure_ascii=False, indent=2, allow_nan=False)
        with NamedTemporaryFile("w", dir=OUTPUT.parent, encoding="utf-8", newline="\n", delete=False) as f:
            f.write(content + "\n")
        Path(f.name).replace(OUTPUT)
    print(f"REB {FIRST}~{LAST} · {len(REGIONS)}개 지역 × {len(periods())}개월")


if __name__ == "__main__":
    main()
