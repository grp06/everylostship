"""Run with python3 -B -m unittest catalog.test_export."""
import csv
import gzip
import hashlib
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

if __package__:
    from .export import SOURCES, cell, export, observation
else:
    from export import SOURCES, cell, export, observation


class ReleaseTests(unittest.TestCase):
    def test_released_downloads_match_catalog(self):
        catalog = Path(__file__).resolve().parent
        data = catalog.parent / 'public' / 'data'
        manifest = json.loads((catalog / 'manifest.json').read_text(encoding='utf-8'))
        index = json.loads((data / 'index.json').read_text(encoding='utf-8'))
        self.assertEqual(set(manifest), {item['id'] for item in index['files']})
        for item in index['files']:
            with self.subTest(source=item['id']):
                meta = manifest[item['id']]
                self.assertEqual(item['rows'], meta['accepted'])
                self.assertEqual(item['total'], meta['total'])
                self.assertEqual(item['licenseUrl'], meta['licenseUrl'])
                self.assertEqual(item['attribution'], meta['credit'])
                self.assertEqual(item['source'], meta['url'])
                self.assertEqual(item['url'], f"/data/{item['id']}.csv.gz")
                file = data / Path(item['url']).name
                self.assertEqual(file.stat().st_size, item['bytes'])
                self.assertEqual(hashlib.sha256(file.read_bytes()).hexdigest(), item['sha256'])
                with gzip.open(file, 'rt', encoding='utf-8', newline='') as stream:
                    self.assertEqual(sum(1 for line in stream) - 1, item['rows'])


class DownloadTests(unittest.TestCase):
    def setUp(self):
        db = sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)
        self.db = db
        db.executescript((Path(__file__).parent / 'schema.sql').read_text())
        detail = {
            'sources': [
                {'id': 'ie', 'date': '1918-07-19', 'name': 'Justicia (SS)',
                 'type': 'Steamship', 'notes': 'WITHHELD', 'site': 'WITHHELD'},
                {'id': 'ukho', 'date': '1918-07-20', 'name': 'JUSTICIA', 'flag': 'GB'},
            ],
            'aliases': ['WITHHELD'],
            'freeText': 'WITHHELD',
        }
        db.execute('INSERT INTO wrecks VALUES (?,?,?,?,?,?,?)',
                   ('ss-justicia-1918', 'SS Justicia', 1918, 'Ireland', 'Ocean liner',
                    'justicia', json.dumps(detail)))
        self.manifest = {key: dict(SOURCES[key], accepted=int(key != 'wiki'))
                         for key in ('ie', 'ukho', 'wiki')}

    def generate(self):
        return export(self.db, self.folder, '2026-12-14', self.manifest)

    def test_separate_records_attribution_and_integrity(self):
        index = self.generate()
        self.assertEqual(self.generate(), index)
        self.assertEqual(index, json.loads((self.folder / 'index.json').read_text()))
        records = {}
        for item in index['files']:
            data = (self.folder / Path(item['url']).name).read_bytes()
            self.assertEqual(len(data), item['bytes'])
            self.assertEqual(hashlib.sha256(data).hexdigest(), item['sha256'])
            text = gzip.decompress(data).decode()
            self.assertNotIn('WITHHELD', text)
            rows = records[item['id']] = list(csv.DictReader(text.splitlines()))
            self.assertEqual(len(rows), item['rows'])
            self.assertIn(item['licenseUrl'], (self.folder / 'README.txt').read_text())
            for row in rows:
                self.assertIn(item['attribution'], row['attribution'])
                self.assertEqual(row['source_url'], item['source'])
                self.assertEqual(row['license_url'], item['licenseUrl'])
        self.assertEqual(records['ie'][0]['date'], '1918-07-19')
        self.assertEqual(records['ukho'][0]['date'], '1918-07-20')
        self.assertEqual(records['ie'][0]['flag'], '')
        self.assertEqual(records['ukho'][0]['type'], '')
        self.assertEqual(records['wiki'], [])

    def test_failures_do_not_replace_previous_data(self):
        self.generate()
        original = {f.name:f.read_bytes() for f in self.folder.iterdir()}
        for bad in ({'accepted': 2}, {'license': ''}, {'sha256': 'incorrect'}):
            self.manifest['ukho'] = {**SOURCES['ukho'], 'accepted': 1, **bad}
            with self.assertRaises(ValueError):
                self.generate()
        self.assertEqual(original, {f.name:f.read_bytes() for f in self.folder.iterdir()})

    def test_unsafe_input(self):
        for value in ('=2+2', ' +5', ' -5', '＠demo', '@sum'):
            self.assertTrue(cell(value).startswith("'"))
        for value in ('alpha\nnew row', 'Position 55.5555', '12° 5', 'Wreck ID 11',
                      'Latitude 12', 'https://invalid.example', 'a@example.invalid'):
            with self.assertRaises(ValueError):
                cell(value)
        for bad in ({'link':'https://example.org'}, {'id':'not-an-archive'},
                    {'date':'2023-02-29'}):
            with self.assertRaises(ValueError):
                observation('ship', '', {'id':'ie', 'name':'Vessel', **bad})
        self.assertEqual(observation('ship', 'WITHHELD', {'id':'ie','name':'Vessel'})[4], '')


if __name__ == '__main__':
    unittest.main()
