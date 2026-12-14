"""Reproduce the 1976–85 study inputs, audit citations and measure OCR ambiguity."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import sqlite3
from urllib.parse import urlparse

HERE = Path(__file__).parent
OUTCOMES = ('supported', 'partial', 'conflict', 'inconclusive')
VOLUMES = json.loads((HERE / 'trial-volumes.json').read_text(encoding='utf-8'))
PILOT = 'a-regina-1985-f7475d6368d5'


def cohort(database):
    """Select from the public projection before consulting the casualty returns."""
    db = sqlite3.connect(Path(database).resolve().as_uri() + '?mode=ro', uri=True)
    rows = db.execute('SELECT slug, name, year, detail FROM wrecks WHERE year BETWEEN 1976 AND 1985 ORDER BY slug')
    records = {k: (n, y, json.loads(d)) for k, n, y, d in rows}
    db.close()
    pairs, single = [], []
    for slug, (name, year, data) in records.items():
        source = data['sources'][0] if data['sources'] else {}
        if source.get('id') != 'ukho':
            continue
        other = [records[s][2]['sources'][0] for s in data.get('possible', []) if s in records]
        wiki = next((s for s in other if s['id'] == 'wiki'), None)
        case = dict(slug=slug, name=name, year=year, opening=source, comparison=wiki,
                    scan=f'https://archive.org/download/HECCR1890/{year}.pdf')
        if wiki:
            pairs.append(case)
        elif (not other and source.get('type') in ('bulk carrier', 'ferry', 'roll on-roll off')
              and len(source.get('date', '')) == 10):
            single.append(case)
    if len(pairs) != 84 or len(single) < 16:
        raise ValueError('Cohort changed. Use the catalog snapshot described in TRIAL.md.')
    cases = sorted(pairs + single[:16], key=lambda c: (c['slug'] != PILOT, c['year'], c['slug']))
    return [dict(id=i, **c) for i, c in enumerate(cases, 1)]


def audit(rows, cases=None):
    """Check reproducibility and references. Historical conclusions require reading the scans."""
    if len(rows) != 100 or len({r['slug'] for r in rows}) != 100:
        raise ValueError('Expected 100 distinct cases')
    pages = set()
    counts = Counter()
    for i, row in enumerate(rows):
        if cases and any(cases[i][k] != row[k] for k in ['name', 'slug', 'year']):
            raise ValueError(f'Catalog mismatch in case {i + 1}')
        if row['outcome'] not in OUTCOMES or not row['question'].endswith('?') or not row['summary'].strip():
            raise ValueError(f'Incomplete case {i + 1}')
        counts[row['outcome']] += 1
        if not row['links'] and row['outcome'] != 'inconclusive':
            raise ValueError(f'Missing citation in case {i + 1}')
        for label, url in row['links']:
            parsed = urlparse(url)
            if not label or parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password:
                raise ValueError(f'Invalid citation in case {i + 1}')
            if parsed.hostname == 'archive.org' and '/HECCR1890/' in parsed.path:
                ref = re.fullmatch(r'https://archive\.org/download/HECCR1890/(\d{4})\.pdf#page=([1-9]\d*)', url)
                if not ref or int(ref[2]) > VOLUMES[ref[1]]['pages']:
                    raise ValueError(f'Invalid scan page in case {i + 1}')
                pages.add(url)
    return {'outcomes': dict(counts), 'distinct_cited_scan_pages': len(pages)}


def verify_scans(folder):
    for year, info in VOLUMES.items():
        content = (folder / f'{year}.pdf').read_bytes()
        if hashlib.sha256(content).hexdigest() != info['sha256']:
            raise ValueError(f'Scan changed in {year}')
    return len(VOLUMES)


def words(text):
    return ' ' + re.sub('[^a-z0-9]+', ' ', text.lower()).strip() + ' '


def probe(rows, folder):
    """Test whether a name alone also matches an earlier year. Never infer a loss from this."""
    hashes = dict(l.split() for l in (HERE / 'years.txt').read_text().splitlines())
    texts = {}
    for year in range(1975, 1986):
        content = (folder / f'{year}.txt').read_bytes()
        if hashlib.sha1(content).hexdigest() != hashes[str(year)]:
            raise ValueError(f'OCR file changed in {year}')
        texts[year] = words(content.decode())
    matched, previous = [], []
    for row in rows:
        name = words(row['name'].split(' (')[0].removeprefix('HMS '))
        for offset, group in [(0, matched), (1, previous)]:
            if name in texts[row['year'] - offset]:
                group.append(row['slug'])
    return {'same_year_exact_names': len(matched), 'previous_year_exact_names': previous}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog', type=Path, help='Catalog database used for selection')
    parser.add_argument('--briefs', action='store_true', help='Print inputs without results, requires --catalog')
    parser.add_argument('--scans', type=Path, help='Verify annual scan checksums in this folder')
    parser.add_argument('--ocr', type=Path, help='Probe exact names in annual OCR files in this folder')
    args = parser.parse_args()
    cases = cohort(args.catalog) if args.catalog else None
    if args.briefs:
        if not cases:
            parser.error('--briefs requires --catalog')
        report = cases
    else:
        results = json.loads((HERE / 'trial.json').read_text(encoding='utf-8'))
        report = audit(results, cases)
        if args.scans:
            report['verified_scans'] = verify_scans(args.scans)
        if args.ocr:
            report.update(probe(results, args.ocr))
    print(json.dumps(report, indent=2, ensure_ascii=False))
