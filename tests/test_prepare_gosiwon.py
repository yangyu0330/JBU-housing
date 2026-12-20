"""Regression checks for the official 고시원 CSV conversion, using synthetic rows."""
import csv
import io
import unittest

from scripts.prepare_gosiwon import convert


COLUMNS = ["업체명", "소재지지번주소", "데이터기준일자", "정제WGS84위도", "정제WGS84경도"]
STREET = "경기도 고양시 덕양구 화정동 100번지"
EXAMPLE = ["가상, 고시원", STREET, "20260824", "37.63475001", "126.83296670"]


def csv_bytes(*rows, encoding="utf-8-sig"):
    data = io.StringIO(newline="")
    writer = csv.writer(data)
    writer.writerow(COLUMNS)
    writer.writerows(rows)
    return data.getvalue().encode(encoding)


class GosiwonConversionTest(unittest.TestCase):
    def test_encodings_and_parcel_deduplication(self):
        same = ["  다른   이름 ", STREET.replace("100번지", "100-0 번지 4층"), "2026-08-24", *EXAMPLE[3:]]
        for encoding in ("cp949", "utf-8-sig", "utf-8"):
            with self.subTest(encoding=encoding):
                result = convert(csv_bytes(same, EXAMPLE, EXAMPLE, encoding=encoding))
                self.assertEqual(result["asOf"], "2026-08-24")
                self.assertEqual(result["parcels"], [{
                    "area": "화정동", "lot": "100", "lat": 37.63475, "lng": 126.8329667,
                    "names": ["가상, 고시원", "다른 이름"],
                }])

    def test_new_corridor_names(self):
        areas = ["원흥동", "동산동", "벽제동", "지축동"]
        rows = [[a, STREET.replace("화정동", a), *EXAMPLE[2:]] for a in areas]
        self.assertEqual([p["area"] for p in convert(csv_bytes(*rows))["parcels"]], sorted(areas))

    def test_outside_area_and_unlocated_facilities(self):
        other_city = ["관외", STREET.replace("고양시", "다른시"), *EXAMPLE[2:]]
        other_dong = ["대상 외", STREET.replace("화정동", "기타동"), *EXAMPLE[2:]]
        missing_coordinate = ["위치 미상", STREET, EXAMPLE[2], "", EXAMPLE[4]]
        rows = [other_city, other_dong, missing_coordinate]
        self.assertEqual(convert(csv_bytes(*rows, EXAMPLE)), convert(csv_bytes(EXAMPLE)))
        with self.assertRaises(ValueError):
            convert(csv_bytes(*rows))

    def test_refuse_shifted_headers_and_inconsistent_data(self):
        with self.assertRaisesRegex(ValueError, "열 이름"):
            convert(b"name,address\n")
        for row in (
            [*EXAMPLE[:2], "20260825", *EXAMPLE[3:]],
            [*EXAMPLE[:3], "37.655", EXAMPLE[4]],
            [*EXAMPLE[:3], "0", EXAMPLE[4]],
        ):
            with self.subTest(row=row), self.assertRaises(ValueError):
                convert(csv_bytes(EXAMPLE, row))


if __name__ == "__main__":
    unittest.main()
