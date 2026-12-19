import json
import unittest
from datetime import date

from scripts import prepare_rent_index as prep


class RentIndexTest(unittest.TestCase):
    def setUp(self):
        self.data = json.loads(prep.OUTPUT.read_text(encoding="utf-8"))

    def test_five_years_in_three_districts(self):
        prep.validate(self.data)
        self.assertEqual(len(self.data["areas"]), 15)
        self.assertEqual(len(prep.periods()), 60)
        self.assertAlmostEqual(self.data["values"]["41281"][-1], 102.49969248063951)
        self.assertAlmostEqual(self.data["values"]["41285"][-1], 102.56338549147348)
        self.assertAlmostEqual(self.data["values"]["41630"][-1], 102.42299775437024)

    def test_source_and_workbook_digest_required(self):
        for key, value in (("source", "다른 통계표"), ("sha256", ""), ("sha256", "z" * 64)):
            with self.assertRaisesRegex(ValueError, "시계열 출처"):
                prep.validate({**self.data, key: value})

    def test_reject_missing_or_zero(self):
        series = self.data["values"]["41281"]
        for v in (0, float("nan"), -1):
            series[0] = v
            with self.assertRaises(ValueError):
                prep.validate(self.data)
        series.pop()
        with self.assertRaises(ValueError):
            prep.validate(self.data)

    def test_offline_check_detects_intermediate_value_and_source_changes(self):
        with self.assertRaisesRegex(ValueError, "저장한 지수"):
            prep.validate({**self.data, "sha256": "0" * 64})
        self.data["values"]["41281"][24] += 0.01
        with self.assertRaisesRegex(ValueError, "저장한 지수"):
            prep.validate(self.data)

    def test_header_ambiguity_and_duplicate_region(self):
        def day(ym):
            return str((date.fromisoformat(ym + "-01") - date(1899, 12, 30)).days)

        header = {"F": "지역코드", "G": "주택구분", "I": "통계량"}
        months = {str(i): day(ym) for i, ym in enumerate(prep.periods())}
        header.update(months)
        row = {"F": "41281", "G": "00.종합", "I": "월세지수", **dict.fromkeys(months, "100")}
        with self.assertRaisesRegex(ValueError, "중복 지역"):
            prep.extract(iter([header, row, row]))
        with self.assertRaisesRegex(ValueError, "중복 월"):
            prep.extract(iter([{**header, "extra": day("2024-03")}]))
        del header["1"]
        with self.assertRaisesRegex(ValueError, "연속"):
            prep.extract(iter([header]))
