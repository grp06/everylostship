"""Exercise broad browsing labels and reversible source grouping offline."""
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

if __package__:
    from . import geography, build
else:
    import geography
    import build


class GeographyTests(unittest.TestCase):
    def test_coarse_regions(self):
        for lat, lon in [("", ""), ("0", "0"), ("95", "-95"), (33, 190),
                         ("50 32 W", "44 12 S"), ("35 67 S", "40 20 E")]:
            self.assertEqual(geography.region(geography.point(lat, lon)), "")
        for lat, lon, region in [
            ("54 30 N", "2 35 E", "North Sea"),
            ("43 20 N", "55 11 W", "North Atlantic"),
            (47, -87, "Great Lakes"),
            ("24 40 S", "60 18 E", "Indian Ocean"),
            ("10 15 N", "120 22 W", "North Pacific"),
            ("26 12 N", "87 31 W", "Gulf of Mexico"),
            (12, -70, "Caribbean"),
        ]:
            self.assertEqual(geography.region(geography.point(lat, lon)), region)
            self.assertIn(region, geography.REGIONS)
        self.assertEqual(geography.nova_scotia("Halifax Harbour"), "Nova Scotia")
        self.assertEqual(geography.nova_scotia("At sea"), "")
        self.assertEqual(geography.nova_scotia("Atlantic Ocean"), "")

    def test_grouping_is_reversible_and_omits_position(self):
        point = (33.12345, -32.12345)
        common = dict(name="Example", date="1902-04-12", region="North Atlantic")
        uk = dict(common, source="ukho", flag="GB", type="cargo", _point=point)
        wiki = dict(common, source="wiki", flag="United Kingdom",
                    link="https://en.wikipedia.org/wiki/List_of_shipwrecks_in_1902", _point=point)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            def check(rows, grouped, directory):
                output = path / str(directory)
                manifest = {s: dict(build.SOURCES[s], total=sum(row["source"] == s for row in rows))
                            for s in ("ukho", "wiki")}
                stats = build.build(output, rows, [], manifest)
                self.assertEqual(stats["total"], len(rows) - grouped)
                self.assertEqual(stats["redirects"], grouped)
                self.assertNotIn("12345", (output / "catalog.sql").read_text())
                with closing(sqlite3.connect(output / "catalog.sqlite")) as db:
                    records = {slug: json.loads(detail) for slug, detail in db.execute("SELECT slug,detail FROM wrecks")}
                self.assertEqual(sum(len(d['sources']) for d in records.values()), len(rows))
                return records
            joined = check([uk, wiki], 1, "joined")
            redirects = json.loads((path / "joined" / "redirects.json").read_text())
            self.assertEqual(len(redirects), 1)
            for src, dst in redirects.items():
                self.assertTrue(joined[dst]["grouped"])
                self.assertEqual(joined[src]["redirect"], dst)
            for i, reading in enumerate([dict(wiki, flag="France"), dict(wiki, _point=None),
                                         dict(wiki, _point=(33, -32)), dict(wiki, _point=(32.5, -31.5)),
                                         dict(wiki, region="", _point=None)]):
                separate = check([uk, reading], 0, i)
                self.assertEqual(joined.keys(), separate.keys())
                self.assertTrue(all(d.get("possible") for d in separate.values()))
            check([uk, wiki, dict(uk, name="Different")], 0, "same-position")
            check([dict(uk, status="dead"), wiki], 0, "retired")
