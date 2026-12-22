"""Synthetic unit tests plus an optional full release check."""

import os
import unittest
from collections import Counter

from archives import names
from audit import (
    ACCEPT,
    FIELDS,
    HOLD,
    MAN,
    atlas_rows,
    bucket,
    evidence_for,
    opportunity,
    period,
    uncertainty,
)
from checks import contains
from common import Path, catalog, read, rows, sha
from fetch import PREFIX, filename
from narrative import parse, resolve
from recover import classify, county


class Incidents(unittest.TestCase):
    def test_destination_rescue_and_namesakes(self):
        link = '<a href="./Bahamas">Bahamas</a>'
        for text in [
            "The ship was on a voyage to the ",
            "The ship was lost while bound for the ",
            "The crew were rescued by a ship from the ",
            "The ship was last seen off the ",
            "The ship was not lost in the ",
            "The ship was possibly lost in the ",
        ]:
            self.assertNotIn("area", resolve(text + link, {}))
        row = resolve(
            "The ship was lost in the " + link + '. She was sailing to <a href="./Dublin">Dublin</a>.', {}
        )
        self.assertEqual(row["area"], "Bahamas")
        self.assertNotIn("area", resolve("The ship was lost at Liverpool.", {"liverpool": [1]}))
        self.assertNotIn("area", resolve('The ship was lost off <a href="./Dublin">London</a>.', {}))

    def test_historical(self):
        row = resolve(
            'The ship was lost near <a href="./Klaip%C4%97da">Memel</a>.', {"memel": [("ZA", "city")]}
        )
        self.assertEqual((row["country"], row["method"]), ("LT", "historical"))
        self.assertNotIn("area", resolve("The ship was lost near Memel.", {"memel": [1]}))

    def test_caption_date(self):
        html = "<table><caption>List of shipwrecks: 3 March 1888</caption><tr><td>Á &amp; B</td><td>flag</td><td>story<sup>ref</sup></td></tr></table>"
        self.assertEqual(list(parse(html)), [(("a b", "1888-03-03"), "story")])
        self.assertEqual(list(parse(html.replace("3 March", "31 February"))), [])
        self.assertEqual(list(parse(html.replace("3 March", "March"))), [])

    def test_release_filters(self):
        self.assertEqual(classify("At sea")["reason"], "vague")
        self.assertEqual(classify("Unknown")["reason"], "absent")
        self.assertEqual(classify("Bound for a port")["reason"], "voyage")
        self.assertEqual(classify("Distant Cape")["clue"], "headland")
        self.assertEqual(county("Co Wexford"), "IE")
        self.assertEqual(county("Co. Antrim"), "GB")
        for text in ["Dublin", "Co Wexford or Co Down", "Co. Cork?", "County elsewhere"]:
            self.assertFalse(county(text))
        for state in HOLD | ACCEPT:
            self.assertIsNone(
                opportunity({}, dict(reason="proposal"), dict(result=state), "scan", None, "wiki")
            )
        self.assertIsNone(opportunity({}, dict(reason="withheld"), {}, "scan", None, "wa"))

    def test_ocr_false_positive(self):
        self.assertNotIn("avanti", list(names("666 AVANTI SAVOIA")))
        self.assertIn("avanti savoia", list(names("666 AVANTI SAVOIA")))
        self.assertIn("mary anne", list(names("MARY ANNE 609")))

    def test_buckets(self):
        self.assertEqual(period("1918"), "1914-1918")
        self.assertEqual(period(""), "undated")
        self.assertEqual(bucket(["GB", "IE"]), "mixed")
        self.assertEqual(uncertainty("mapped", ""), "documented_cell")
        self.assertEqual(uncertainty("unresolved", "route"), "voyage_only")
        self.assertEqual(uncertainty("proposal", "conflict"), "withheld")
        with self.assertRaises(ValueError):
            evidence_for("ie", dict(slug="ship"), {})
        with self.assertRaises(ValueError):
            filename(Path("."), PREFIX + "../test")

    def test_polygon_hole(self):
        shape = [[(0, 0), (4, 0), (4, 4), (0, 4), (0, 0)], [(1, 1), (2, 1), (2, 2), (1, 2), (1, 1)]]
        self.assertTrue(contains(shape, 3, 3))
        self.assertFalse(contains(shape, 1.5, 1.5))
        self.assertFalse(contains(shape, 6, 6))


@unittest.skipUnless(os.environ.get("GEO_RELEASE"), "set GEO_RELEASE to test all files")
class Full(unittest.TestCase):
    def test_edition(self):
        output = Path(os.environ["GEO_RELEASE"])
        for f, h in read(output / "manifest.json").items():
            self.assertEqual(sha(output / f), h)
        audit = read(output / "audit.json")
        self.assertEqual(audit, read(MAN / "audit.json"))
        totals = audit["breakdown"]
        for group in ["collection", "country", "period", "uncertainty", "reason", "mapped cell boundary"]:
            count = Counter()
            for k, v in totals.items():
                if k.startswith(group + " / "):
                    count.update(v)
            if group != "reason":
                self.assertEqual(count["mapped"], 42999)
            if group != "mapped cell boundary":
                self.assertEqual(count["gap"], 225140)

    def test_every_row(self):
        out = Path(os.environ["GEO_RELEASE"])
        _, mapped, _ = atlas_rows()
        reviews = read(out / "review.json")
        self.assertEqual(len(reviews), 25)
        blocked = {x["slug"] for x in reviews if x["result"] in HOLD | ACCEPT}
        passed = [x for group in read(out / "validated.json").values() for x in group]
        self.assertEqual(len(passed), 7)
        self.assertTrue(
            all(
                x["document"] == "event" and x["area"] and (x.get("return_page") or x["web"] == "event")
                for x in passed
            )
        )
        ids = set()
        for code, path in catalog():
            available = {r["slug"] for r in rows(path)}
            for r in rows(out / (code + ".csv.gz")):
                self.assertEqual(list(r), FIELDS)
                s = r["slug"]
                self.assertIn(s, available)
                self.assertNotIn(s, mapped)
                self.assertNotIn(s, blocked)
                self.assertNotIn(r["reason"], ["withheld", "mapped"])
                self.assertTrue(r["question"] and r["attribution"] and r["source_url"] and r["license"])
                if r["area"]:
                    self.assertEqual((code, r["reason"]), ("wiki", "proposal"))
                if r["scan"]:
                    self.assertRegex(
                        r["scan"], r"^https://archive\.org/download/HECCR1890/\d{4}\.pdf#page=\d+$"
                    )
                if r["priority"] == "A":
                    self.assertTrue(r["scan"])
                ids.add(s)
        self.assertEqual(len(ids) + len(blocked) + read(out / "audit.json")["restricted_pages"], 225140)


if __name__ == "__main__":
    unittest.main()
