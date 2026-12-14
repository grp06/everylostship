"""Check that edited stories, release downloads and links still agree."""
import csv
import gzip
import json
from pathlib import Path
import unittest
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
STORIES = json.loads((HERE / 'features.json').read_text(encoding='utf-8'))


class FeatureTests(unittest.TestCase):
    def test_public_stories(self):
        slugs = set()
        for story in STORIES:
            slug = story['slug']
            with self.subTest(slug=slug):
                self.assertNotIn(slug, slugs)
                slugs.add(slug)
                self.assertRegex(slug, r'^[a-z0-9-]+-\d{4}$')
                self.assertTrue(slug.endswith(str(story['year'])))
                self.assertGreaterEqual(len(story['timeline']), 2)
                self.assertTrue(story['links'])
                self.assertTrue(story['match'])
                self.assertIn('?', story['question'])
                parts = [story[k] for k in ['name', 'region', 'kind', 'summary', 'insight', 'question']]
                for date, text in story['timeline']:
                    parts.extend([date, text])
                for title, href in story['links']:
                    parts.append(title)
                    url = urlsplit(href)
                    self.assertEqual(url.scheme, 'https')
                    self.assertTrue(url.hostname)
                    self.assertIsNone(url.username)
                for text in parts:
                    self.assertTrue(text.strip())
                    self.assertNotRegex(text, r'[°º′″]|\d{1,3}\.\d{4,}|\b(?:latitude|longitude|waypoint|GPS|UTM)\b')

    def test_published_source_links(self):
        # One event can have many source rows, including two parts of a wreck.
        expected = {}
        for story in STORIES:
            for link in story['match']:
                key = tuple(link)
                self.assertNotIn(key, expected)
                expected[key] = story['slug']
        actual = {}
        slugs = {s['slug'] for s in STORIES}
        for source in {s for s, _, _ in expected}:
            with gzip.open(HERE.parent / 'public' / 'data' / (source + '.csv.gz'), 'rt', encoding='utf-8') as f:
                for row in csv.DictReader(f):
                    if row['slug'] in slugs:
                        actual[source, row['name'], row['date']] = row['slug']
        self.assertDictEqual(actual, expected)
