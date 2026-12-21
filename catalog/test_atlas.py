import csv
import gzip
import hashlib
import json
import unittest
from pathlib import Path

if __package__:
    from .atlas import cell
else:
    from atlas import cell

DATA = Path(__file__).resolve().parents[1] / "public/data"


class AtlasTests(unittest.TestCase):
    def test_grid(self):
        self.assertEqual(cell(-0.01, -0.01), (-1, -1))
        self.assertEqual(cell(0, 180), (0, -720))
        self.assertEqual(cell(0, -180), (0, -720))
        self.assertEqual(cell(0, 179.99999), (0, 719))

    def test_all_published_cells_and_attribution(self):
        meta = json.loads((DATA / "atlas/index.json").read_text())
        pages, cells, count = set(), set(), 0
        for src in meta["sources"]:
            if not src["indexed"]:
                self.assertEqual(src["located"], 0)
                continue
            path = DATA / 'atlas' / (src['id'] + '.csv.gz')
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), src['mapSha256'])
            with gzip.open(DATA / (src['id'] + '.csv.gz'), 'rt', encoding='utf-8') as f:
                records = {(r['slug'], r['name'], r['year']) for r in csv.DictReader(f)}
            before = count
            with gzip.open(path, 'rt', encoding='utf-8') as f:
                for row in csv.DictReader(f):
                    self.assertEqual(set(row), set('slug source name year type south west cell_degrees citation attribution license license_url'.split()))
                    self.assertIn((row['slug'], row['name'], row['year']), records)
                    self.assertEqual(row['source'], src['id'])
                    self.assertIn(src['attribution'], row['attribution'])
                    self.assertEqual(row['license_url'], src['licenseUrl'])
                    self.assertTrue(row['citation'].startswith('https://'))
                    self.assertEqual(float(row['cell_degrees']), 0.25)
                    y, x = float(row['south']), float(row['west'])
                    self.assertTrue(-90 <= y < 90 and -180 <= x < 180)
                    self.assertTrue((x * 4).is_integer() and (y * 4).is_integer())
                    count += 1
                    pages.add(row['slug'])
                    cells.add((y, x))
            self.assertEqual(count - before, src['located'])
        self.assertEqual(len(pages), meta['mappedPages'])
        self.assertEqual(len(cells), meta['cells'])
        self.assertEqual(count, meta['mappedRecords'])
