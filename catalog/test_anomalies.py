"""Verify the entire published queue from the two separately attributed downloads."""
import csv
import gzip
import json
import sqlite3
import unittest

if __package__:
    from . import anomalies, build
else:
    import anomalies
    import build


class QueueTests(unittest.TestCase):
    def test_all_published_pairs_against_downloads(self):
        raw = (build.HERE / "anomalies.json").read_bytes()
        rows = json.loads(raw)
        self.assertEqual(anomalies.encode(rows), raw)
        self.assertLessEqual(len(raw), anomalies.SIZE_LIMIT)
        self.assertGreater(len(rows), 0)
        self.assertLessEqual(len(rows), 500)
        slugs = {r[k] for r in rows for k in ("slug", "related")}
        self.assertEqual(len(slugs), 2 * len(rows))
        self.assertEqual(len({r["question"] for r in rows}), len(rows))
        self.assertEqual(set(r["topic"] for r in rows), anomalies.TOPICS)
        self.assertEqual(sorted(rows, key=lambda r: (-r["priority"], r["slug"])), rows)
        skip = anomalies.excluded()
        forbidden = set(json.loads((build.HERE / "redirects.json").read_text()))
        for f in (build.HERE / "features.json", build.HERE.parent / "research/trial.json"):
            forbidden.update(x["slug"] for x in json.loads(f.read_text()))
        self.assertFalse(slugs & forbidden)
        records = {}
        # The downloads can contain multiple sources per page. A grouping
        # must never show up as a conflict with itself.
        for source in ("ukho", "wiki"):
            path = build.HERE.parent / "public" / "data" / (source + ".csv.gz")
            with gzip.open(path, "rt", newline="", encoding="utf-8") as stream:
                for r in csv.DictReader(stream):
                    if r["slug"] not in slugs:
                        continue
                    self.assertNotIn(r["slug"], records)
                    name = build.POSTFIX.sub(r"\2 \1\3", r["name"])
                    records[r["slug"]] = dict(slug=r["slug"], name=name, region=r["region"],
                        year=int(r["year"]), kind=r["type"], search=build.search(name),
                        source=dict(id=source, flag=r["flag"], status=r["status"],
                                    date=r["date"], link=r["list_url"], cause=r["cause"]))
        self.assertEqual(slugs, records.keys())
        for row in rows:
            with self.subTest(slug=row["slug"]):
                a, b = records[row["slug"]], records[row["related"]]
                self.assertEqual((a["source"]["id"], b["source"]["id"]), ("ukho", "wiki"))
                self.assertTrue(b["source"]["link"].startswith("https://en.wikipedia.org/wiki/"))
                self.assertEqual((a["search"], a["year"]), (b["search"], b["year"]))
                self.assertNotIn((a["search"], a["year"]), skip)
                self.assertEqual(row, anomalies.lead(a, b))
                self.assertIn(row["name"], row["question"])
                self.assertIn(str(row["year"]), row["question"])
                self.assertIn("?", row["question"])
                self.assertNotRegex(row["question"] + row["reason"],
                                    r"https?://|[°º′″]|\d+\.\d{3,}|\b(?:latitude|longitude|waypoint|GPS|UTM)\b")

    def test_falmouth_preserves_both_dates_and_asks_a_new_question(self):
        rows = json.loads((build.HERE / "anomalies.json").read_text())
        with_findings = [r for r in rows if "outstanding" in r]
        self.assertEqual([r["slug"] for r in with_findings], [anomalies.FALMOUTH])
        example = with_findings[0]
        self.assertEqual(example["topic"], "date")
        self.assertEqual(example["nextTopic"], "tow")
        self.assertIn("19 August 1916", example["reason"])
        self.assertIn("20 August 1916", example["reason"])
        self.assertIn("eight hours", example["summary"])
        self.assertIn("first tug", example["outstanding"])
        self.assertNotEqual(example["question"], example["outstanding"])
        self.assertEqual([url.split("#")[0] for _, url in example["links"]], [
            "https://www.naval-history.net/WW1Book-RN4a.htm",
            "https://uboat.net/wwi/ships_hit/2116.html",
        ])

    def test_ambiguity_conflicts_and_exclusions(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript((build.HERE / "schema.sql").read_text())
        def questions(left, right, skip=None, duplicate=False):
            db.execute("DELETE FROM wrecks")
            for code, src in [("ukho", left), ("wiki", right)]:
                for n in range(1 + int(duplicate and code == "wiki")):
                    db.execute("INSERT INTO wrecks VALUES (?,?,?,?,?,?,?)", (
                        code + str(n), "Example", 1918, src.get("region", "North Sea"),
                        "tanker", "example", json.dumps({"sources": [dict(src, id=code)]})))
            return anomalies.queue(db, skip or set())

        office = dict(date="1918-11-01", flag="GB")
        wiki = dict(date="1918-11-02", flag="UKGBI", link="list", cause="torpedo")
        self.assertEqual(questions(office, wiki)[0]["topic"], "date")
        self.assertEqual(questions(office, wiki, duplicate=True), [])
        self.assertEqual(questions(office, wiki, skip={("example", 1918)}), [])
        self.assertEqual(questions(dict(office, status="dead"), wiki), [])
        for patch in [dict(date=office["date"]), dict(date="1918-11"), dict(flag="UK?"),
                      dict(region="Indian Ocean"), dict(date="1918-11-09"), dict(flag="France")]:
            self.assertEqual(questions(office, dict(wiki, **patch)), [])
        self.assertEqual(questions(office, dict(wiki, date=office["date"], flag="France"))[0]["topic"],
                         "registry")
        self.assertEqual(questions(office, dict(wiki, date="1918-04-30", flag="France",
                                                region="Indian Ocean"))[0]["topic"], "connection")
