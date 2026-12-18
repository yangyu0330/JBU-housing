"""Exercise the converter independently from the browser's runtime schema."""

import csv
import json
import shutil
import tempfile
import unittest
from pathlib import Path

from scripts import prepare_data as prep


class PrepareDataTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        for source in prep.ROOT.glob("rent_*.csv"):
            shutil.copy(source, self.root)
        shutil.copytree(prep.ROOT / "data", self.root / "data")
        self.path = self.root / "public/data" / (prep.SNAPSHOT + ".json")

    def modify(self, filename, index, **fields):
        path = self.root / filename
        with path.open(encoding="utf-8-sig", newline="") as file:
            rows = list(csv.DictReader(file))
        rows[index].update(fields)
        with path.open("w", encoding="utf-8-sig", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=rows[0].keys())
            writer.writeheader()
            writer.writerows(rows)

    def test_d06_failure_leaves_existing_snapshot(self):
        prep.publish(self.root)
        original = self.path.read_bytes()
        self.modify("rent_transactions.csv", 1, transaction_id="20261219-41285-C-00001")
        with self.assertRaisesRegex(ValueError, "rent_transactions.csv:3 .*중복"):
            prep.publish(self.root)
        self.assertEqual(self.path.read_bytes(), original)

    def test_d06_no_unverified_marker_and_private_columns(self):
        (self.root / "data/areas.json").write_text('{"baekseok_house":{"lat":37.6}}')
        snapshot = prep.build(self.root)
        self.assertTrue(all(area["anchor"] is None for area in snapshot["areas"]))
        self.assertEqual(len(snapshot["deals"]), 1721)
        self.assertEqual(set(snapshot["deals"][0]), {
            "id", "areaCode", "signedOn", "house", "basis", "sqm", "months", "leaseStartYm",
            "leaseEndYm", "contract", "depositKrw", "rentKrw",
        })

    def test_reproducible_and_source_matches(self):
        prep.publish(self.root)
        prep.publish(self.root, check=True)
        self.assertEqual(json.loads(self.path.read_bytes()), prep.build())
        self.modify("rent_candidates.csv", 0, deposit_krw="0")
        with self.assertRaisesRegex(ValueError, "rent_candidates.csv:2"):
            prep.build(self.root)

    def test_bad_source_or_summary(self):
        self.modify("rent_by_area.csv", 0, rent_p50_krw="0")
        with self.assertRaisesRegex(ValueError, "rent_by_area.csv:2"):
            prep.build(self.root)
        self.modify("rent_transactions.csv", 0, contract_date="2026-02-30")
        with self.assertRaisesRegex(ValueError, "rent_transactions.csv:2"):
            prep.build(self.root)
