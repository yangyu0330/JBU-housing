"""Reduce the official 경기데이터드림 고시원 CSV to parcels in the service area."""
import argparse
import csv
import io
import json
import re
from datetime import datetime
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://data.gg.go.kr/portal/data/service/selectServicePage.do?infId=VVQK2M9K1SQ27YCS938B31353081&infSeq=1"
PARCEL = re.compile(r"^경기도 고양시 덕양구 (\S+동) (\d+(?:-\d+)?)\s*번지(?:\s|$)")
AREAS = {
    "화정동", "삼송동", "신원동", "고양동", "관산동", "대자동", "성사동", "주교동", "행신동", "토당동",
    "동산동", "원흥동", "지축동", "벽제동",
}


def convert(content):
    try:
        raw = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raw = content.decode("cp949")
    reader = csv.DictReader(io.StringIO(raw, newline=""))
    required = {"업체명", "소재지지번주소", "데이터기준일자", "정제WGS84위도", "정제WGS84경도"}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("경기데이터드림 고시원 현황 CSV의 열 이름을 확인하세요.")
    dates, parcels = set(), {}
    for row in reader:
        address = " ".join((row.get("소재지지번주소") or "").split())
        match = PARCEL.match(address)
        if not match or match[1] not in AREAS:
            continue
        name = " ".join((row["업체명"] or "").split())
        if not name or not row["정제WGS84위도"] or not row["정제WGS84경도"]:
            continue
        lat = round(float(row["정제WGS84위도"]), 7)
        lng = round(float(row["정제WGS84경도"]), 7)
        if not (37.5 < lat < 37.85 and 126.65 < lng < 127.1):
            raise ValueError("덕양구 좌표를 확인하세요.")
        dates.add(datetime.strptime(row["데이터기준일자"].replace("-", ""), "%Y%m%d").date().isoformat())
        key = (match[1], match[2].removesuffix("-0"))
        current = parcels.setdefault(key, {"area": key[0], "lot": key[1], "lat": lat, "lng": lng, "names": []})
        if max(abs(lat - current["lat"]), abs(lng - current["lng"])) > 0.0005:
            raise ValueError("같은 지번 좌표를 확인하세요.")
        if name not in current["names"]:
            current["names"].append(name)
            current["names"].sort()
    if not parcels or len(dates) != 1:
        raise ValueError("자료가 없거나 여러 기준일이 섞여 있어요.")
    return {"source": SOURCE, "asOf": dates.pop(), "parcels": [parcels[k] for k in sorted(parcels)]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    destination = ROOT / "src/config/gosiwon.json"
    result = convert(args.csv.read_bytes())
    if args.check:
        if json.loads(destination.read_text(encoding="utf8")) != result:
            raise SystemExit("고시원 파일을 다시 생성하세요.")
    else:
        destination.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(result["asOf"], len(result["parcels"]), "parcels with coordinates before stop filtering")
