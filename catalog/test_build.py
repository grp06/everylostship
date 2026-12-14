"""Exercise the import and release boundaries without network access."""

import gzip
import json
import sqlite3
import unittest
import zipfile
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

if __package__:
    from . import build
else:
    import build


def manifest(rows):
    return {
        code: dict(build.SOURCES[code], total=sum(row["source"] == code for row in rows))
        for code in {r["source"] for r in rows}
    }


class Catalog(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def run_import(self, rows, *, directory="out", features=None, previous=None):
        output = self.root / directory
        stats = build.build(output, iter(rows), features or [], manifest(rows), previous)
        return output, stats

    def test_dates_and_names(self):
        self.assertEqual(build.irish_date("11/3/1982"), "1982-03-11")
        self.assertEqual(build.irish_date("March 1982"), "1982-03")
        self.assertEqual(build.irish_date("1982"), "1982")
        for d in ["Pre 1900", "1888-1910", "29/02/1901", "Unknown"]:
            self.assertEqual(build.irish_date(d), "")
        self.assertEqual(build.wiki_date({"section": "2 May", "year": "1888", "month": ""}), "1888-05-02")
        self.assertEqual(
            build.wiki_date({"section": "Unknown date", "year": "1888", "month": "4"}), "1888-04"
        )
        self.assertEqual(build.wiki_date({"section": "1701", "year": "", "month": ""}), "")
        self.assertEqual(build.search("HMS Étoile d’Or"), "etoile d or")

    def test_allowlisted_projection(self):
        for unsafe in (
            "Unknown",
            "Wreck",
            "MV",
            "Unidentified boat",
            "German landing craft",
            "Ship (UKHO 12345)",
            "Wreckage site",
            "West 12.344 N",
            "Unknown (SS)",
            "Name <b>x</b>",
            "Cargo (survey id 44)",
            "Unidentified",
            "Ship 12345",
        ):
            self.assertIsNone(build.normalized({"source": "ie", "name": unsafe}), unsafe)
        result = build.normalized(
            {
                "source": "ie",
                "name": "Harriet (SS) (possibly)",
                "status": "dead",
                "type": "Liner",
                "key": "PRIVATE",
                "notes": "PRIVATE",
            }
        )
        self.assertEqual(result[0], "SS Harriet (possibly)")
        self.assertEqual(result[-1]["status"], "dead, uncertain name")
        self.assertNotIn("PRIVATE", str(result))
        with self.assertRaisesRegex(ValueError, "Unapproved"):
            build.normalized({"source": "wiki", "name": "Harriet", "link": "https://example.com"})
        with self.assertRaisesRegex(ValueError, "region"):
            build.normalized({"source": "ie", "name": "Harriet", "region": "PRIVATE"})

    def test_source_projection_and_sql_restore(self):
        ie = self.root / "ie.csv"
        ie.write_text(
            "Wreck Name,Classification,Date of Loss,Description\nO'Brien,Steamship,11/3/1982,UKHO PRIVATE\n",
            encoding="utf-8-sig",
        )
        uk = self.root / "ukho.zip"
        with zipfile.ZipFile(uk, "w") as z:
            z.writestr(
                "Wrecks.txt",
                "name\ttype\tdate_sunk\tstatus\tflag\twreck_category\twreck_id\n"
                "Garúa\tliner\t19820311\tdead\tGB\t1\tPRIVATE\n"
                "Other\t\t\t\t\t\tPRIVATE\n",
            )
        wiki = self.root / "wiki.gz"
        with gzip.open(wiki, "wt", encoding="utf-8") as f:
            f.write(
                "ship,title,month,year,section,cause,flag,lat,lon\n"
                "Garua,List of shipwrecks in March 1982,3,1982,11 March,collision,France,PRIVATE,PRIVATE\n"
            )
        rows = [*build.irish(ie), *build.ukho(uk), *build.wiki(wiki)]
        self.assertEqual(len(rows), 3)
        output, stats = self.run_import(rows)
        self.assertEqual(stats["total"], 3)
        self.assertNotIn("INSERT INTO", (output / "fixture.sql").read_text())
        raw = (output / "catalog.sql").read_text()
        self.assertNotIn("PRIVATE", raw)
        self.assertIn("O''Brien", raw)
        self.assertIn("Garúa", raw)
        self.assertIn("List_of_shipwrecks_in_March_1982", raw)
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript(raw)
            matches = db.execute("SELECT slug,detail FROM wrecks WHERE search='garua'").fetchall()
            self.assertEqual(len(matches), 2)
            self.assertEqual(json.loads(matches[0][1])["possible"], [matches[1][0]])
            self.assertEqual(json.loads(matches[1][1])["possible"], [matches[0][0]])

    def test_ambiguous_dates_do_not_link(self):
        rows = [{"source": code, "name": "Unity", "date": "1815-02-01"} for code in ("ie", "ukho", "ukho")]
        rows += [{"source": code, "name": "Mary", "date": "1815"} for code in ("ie", "ukho")]
        folder, counts = self.run_import(rows)
        self.assertEqual(counts["total"], len(rows))
        self.assertNotIn("possible", (folder / "catalog.sql").read_text())

    def test_fixture_and_features(self):
        features = json.loads((build.HERE / "features.json").read_text())
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript((build.HERE / "fixture.sql").read_text())
            for f in features:
                row = db.execute(
                    "SELECT name,year,region,kind,detail FROM wrecks WHERE slug=?", (f["slug"],)
                ).fetchone()
                self.assertIsNotNone(row)
                self.assertEqual(list(row[:4]), [f[k] for k in ("name", "year", "region", "kind")])
                detail = json.loads(row[4])
                self.assertEqual(detail["aliases"], f["aliases"])
                self.assertEqual(
                    {(s["id"], s["name"], s.get("date", "")) for s in detail["sources"]},
                    {tuple(x) for x in f["match"]},
                )
            self.assertEqual(
                db.execute("SELECT count(*) FROM wrecks WHERE search='laurentic'").fetchone()[0], 2
            )
            self.assertEqual(
                db.execute("SELECT count(*) FROM wrecks WHERE search='curacoa'").fetchone()[0], 1
            )

    def test_replay_diff_and_release_gates(self):
        rows = [
            {"source": "ie", "name": "Nora", "date": "1900"},
            {"source": "ie", "name": "Sail", "date": "1910"},
        ]
        folder, _ = self.run_import(rows)
        snapshot = folder / "catalog.sqlite"
        second, _ = self.run_import(rows, directory="test", previous=snapshot)
        self.assertEqual(
            json.loads((second / "diff.json").read_text()), {"added": [], "removed": [], "changed": []}
        )
        self.assertEqual((folder / "catalog.sql").read_bytes(), (second / "catalog.sql").read_bytes())
        with self.assertRaisesRegex(ValueError, "disappeared"):
            self.run_import(rows[1:], previous=snapshot)
        corrected = [dict(rows[0], name="Norah"), rows[1]]
        with self.assertRaisesRegex(ValueError, "disappeared"):
            self.run_import(corrected, directory="test", previous=snapshot)
        changes = json.loads((second / "diff.json").read_text())
        old = changes["removed"][0]
        with patch.dict(build.KEEP_SLUG, {changes["added"][0]: old}):
            self.run_import(corrected, directory="test", previous=snapshot)
            self.assertEqual(
                json.loads((second / "diff.json").read_text()),
                {"added": [], "removed": [], "changed": [old]},
            )
        with self.assertRaisesRegex(ValueError, "terms"):
            build.build(folder, rows, [], {"ie": {"total": 2}})
        with self.assertRaisesRegex(ValueError, "count"):
            build.build(folder, rows[1:], [], manifest(rows))
        with self.assertRaisesRegex(ValueError, "link disappeared"):
            self.run_import(rows, features=[{"slug": "ghost", "match": [["ie", "Ghost", "1800"]]}])
        with closing(sqlite3.connect(snapshot)) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM wrecks").fetchone()[0], 2)


if __name__ == "__main__":
    unittest.main()
