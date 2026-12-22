import sqlite3
import tempfile
import unittest
from pathlib import Path

from enrich import contexts
from indexer import SCHEMA, Index, build, pdf_page, token, vessel


class Model(unittest.TestCase):
    def setUp(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("PRAGMA foreign_keys=ON;" + SCHEMA)
        self.index = Index(db)
        self.index.collection("returns", name="Test", license="Links only")
        self.sid = self.index.subject("test", "catalog", "Test", "1906")

    def test_editions_and_references(self):
        index = self.index
        first, second = [
            index.work("a", "returns", "Return", "https://example.org/a", "book", v)
            for v in ("original", "revised")
        ]
        self.assertNotEqual(first, second)
        for edition in (first, first, second):
            index.leaf(edition, 14)
            index.cite(self.sid, edition, "ocr_candidate", 14)
        index.cite(self.sid, first, "review_source", 14)
        index.reading(self.sid, first, "date", None, None, "disputed", "column", page=14)
        for name, total in (
            ("document", 1),
            ("edition", 2),
            ("leaf", 2),
            ("citation", 3),
            ("interpretation", 1),
        ):
            self.assertEqual(index.exec("SELECT count(*) FROM " + name).fetchone()[0], total)
        self.assertRaises(ValueError, index.cite, self.sid, first, "ocr_candidate", 15)
        self.assertRaises(sqlite3.IntegrityError, index.leaf, first, 0)
        self.assertRaises(
            ValueError, index.work, "b", "returns", "Alias", "https://example.org/a", "book", "1"
        )

    def test_queue_priority_independent_of_source_order(self):
        for ordering in (("B", "C"), ("C", "B")):
            self.index.tasks.clear()
            for rank in ordering:
                self.index.task(
                    "test",
                    "ns" if rank == "B" else "wiki",
                    "Test",
                    1906,
                    rank,
                    "location",
                    "standard",
                    "incident_field",
                    {},
                )
            self.index.combine_queues()
            (row,) = self.index.tasks
            self.assertEqual((row[3], row[6]), ("ns", "B"))
            self.assertIn('"priority":"C"', row[-1])

    def test_identifiers_and_page_systems(self):
        self.assertEqual(vessel("S.S. São João"), "sao joao")
        self.assertNotEqual(token("pg", "ed", "ia-leaf", 1), token("pg", "ed", "pdf", 1))
        base = "https://archive.org/download/HECCR1890/1906.pdf#page="
        self.assertEqual(pdf_page(base + "14", self.index.volumes), ("1906", 14))
        for bad in ("0", "9999", "-2", "14&next=5", "1.5"):
            self.assertRaises(ValueError, pdf_page, base + bad, self.index.volumes)

    def test_wrong_replay_and_no_clobber(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            output = root / "index.sqlite"
            self.assertRaises(FileNotFoundError, build, root, output)
            self.assertFalse(output.exists())
            output.write_text("original")
            self.assertRaises(ValueError, build, root, output)
            self.assertEqual(output.read_text(), "original")


class Roles(unittest.TestCase):
    def test_roles_stay_separate(self):
        line = (
            'The ship sank near <a href="./Islay">Islay</a>. She was on a voyage from '
            '<a href="./Dublin">Dublin</a> to <a href="./Liverpool">Liverpool</a>. '
            'She was registered at <a href="./Swansea">Swansea</a>.'
        )
        self.assertEqual(
            [r[:3] for r in contexts(line)],
            [
                ("incident", "Scotland", "GB"),
                ("departure", "Ireland", "IE"),
                ("destination", "England", "GB"),
                ("registration", "Wales", "GB"),
            ],
        )

    def test_misleading_or_ambiguous_link(self):
        for clause in (
            'The ship probably sank near <a href="./Hamburg">Hamburg</a>.',
            'The vessel stranded at <a href="./Liverpool">New York</a>.',
            'The ship was lost at <a href="./Portland">Portland</a>.',
            'She sank in a gale near <a href="./Swansea">Swansea</a>.',
            'She was towed to <a href="./Islay">Islay</a>.',
        ):
            self.assertEqual(list(contexts(clause)), [], clause)
        line = 'She was lost on a voyage from <a href="./Dublin">Dublin</a>.'
        self.assertEqual([r[0] for r in contexts(line)], ["departure"])


if __name__ == "__main__":
    unittest.main()
