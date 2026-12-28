import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import evidence
import replay
from collect import PREFIX
from parse_lists import match, section
from snapshot import HERE, checked_json


class Recovery(unittest.TestCase):
    def test_dates_stay_at_source_precision(self):
        url = PREFIX + "November_1890"
        self.assertIsNone(section("31 November 1890", url))
        self.assertIsNone(section("6 October 1890", url))
        self.assertEqual(section("Unknown date", url), ("1890-11", "1890-11"))

    def test_no_namesake_or_date_inference(self):
        row = ["Flora Ross", "1890-11-06", "1890-11-06", 1, 1, "6 November", None, []]
        one = ("Flora Ross", "1890-11-06")
        self.assertEqual(len(match({"a": one}, [row])[0]), 1)
        self.assertFalse(match({"a": one, "b": one}, [row])[0])
        self.assertFalse(match({"a": one}, [row, row])[0])
        self.assertFalse(match({"a": ("Flora Ross", "1890-11-07")}, [row])[0])

    def test_review_files_match_checkpoint(self):
        self.assertEqual(evidence.pinned(), checked_json(HERE / "replay.json")["pinnedStudies"])

    def test_reject_other_index_before_writing(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            index, target = root / "index", root / "new"
            index.write_bytes(b"wrong edition")
            with self.assertRaisesRegex(ValueError, "Document index differs"):
                replay.replay(index, root, target)
            self.assertFalse(target.exists())
            self.assertEqual(index.read_bytes(), b"wrong edition")

    def test_detect_missing_ocr(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "loc").mkdir()
            before = replay.cache_key(root)
            (root / "loc" / "loc-1.ocr").write_bytes(b"test")
            self.assertNotEqual(before, replay.cache_key(root))


if __name__ == "__main__":
    unittest.main()
