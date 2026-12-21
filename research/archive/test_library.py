import gzip
import hashlib
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from library import SCHEMA, pages, register


class RegisterTests(unittest.TestCase):
    def test_unicode_and_blank_leaf(self):
        self.assertEqual(list(pages('Été船', [[0, 3], [3, 3], [3, 4]])),
                         [(1, 'Été'), (2, ''), (3, '船')])
        for offsets in ([[0, 2]], [[0, 2], [1, 3]], [[0, 4]]):
            with self.assertRaises(ValueError):
                list(pages('abc', offsets))

    def test_paged_and_unpaged_registers(self):
        db = sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        db.executescript(SCHEMA)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)

            def save(name, data):
                (root / name).write_bytes(data)
                return [name, hashlib.sha256(data).hexdigest()]

            volume = dict(years=[1911, 1912], title='Steamers')
            files = [save('A_hocr_searchtext.txt.gz', gzip.compress('Été Ship'.encode())),
                     save('A_hocr_pageindex.json.gz', gzip.compress(b'[[0,4],[4,8]]'))]
            register(db, root, 'A', dict(volume, files=files))
            files = [save('B_djvu.txt', b'\n' * 100 + b'Ship')]
            register(db, root, 'B', dict(volume, files=files))
            records = db.execute("""SELECT url,detail FROM documents JOIN words ON id=words.rowid
                                    WHERE words MATCH 'ship' ORDER BY id""").fetchall()
            self.assertEqual(len(records), 2)
            self.assertTrue(records[0][0].endswith('/page/n1'))
            self.assertEqual(json.loads(records[1][1])['lines'], [101, 101])
            self.assertNotIn('/page/', records[1][0])
            (root / 'B_djvu.txt').write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'Unexpected edition'):
                register(db, root, 'B', dict(volume, files=files))
