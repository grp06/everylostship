"""Candidate return pages, with optional double-read date hints for research only."""
import datetime
import hashlib
import json
from pathlib import Path
import sqlite3
from contextlib import closing

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUTPUT = HERE / 'returns.json'


def _candidates():
    volumes = json.loads((ROOT / 'research/archive/volumes.json').read_text())
    with closing(sqlite3.connect((ROOT / 'index.sqlite').as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('ATTACH DATABASE ? AS charts', ((ROOT / 'Atlas.sqlite').as_uri() + '?mode=ro',))
        result = {}
        for slug, name, year, page, url, digest in db.execute("""
            SELECT s.slug, a.name, s.year, c.number, d.original, e.digest
            FROM charts.atlas a JOIN subject s ON a.slug=s.slug
            JOIN citation c ON c.subject=s.id
            JOIN edition e ON c.edition=e.id
            JOIN document d ON e.document=d.id
            WHERE a.source='ukho' AND s.kind='catalog' AND s.mapped=1 AND a.year=s.year
              AND c.basis='ocr_candidate' AND d.collection='returns'
            ORDER BY s.year,c.number,s.slug
        """):
            v = volumes[str(year)]
            if (slug in result or not 1 <= page <= v['pages'] or digest != v['sha256']
                    or url != f'https://archive.org/download/HECCR1890/{year}.pdf'):
                raise ValueError(f'Review changed citation for {slug}')
            result[slug] = [name, year, page]
    return result


def _digest(candidates):
    data = json.dumps(candidates, sort_keys=True, separators=(',', ':')).encode()
    return hashlib.sha256(data).hexdigest()


def load():
    rows = _candidates()
    hints = json.loads(OUTPUT.read_text())
    if hints['sha256'] != _digest(rows) or not hints['days'].keys() <= rows.keys():
        raise ValueError('Recheck the casualty returns against this edition')
    for day in hints['days'].values():
        datetime.date.fromisoformat('2000-' + day)
    return {slug: {'year': year, 'page': page, 'day': hints['days'].get(slug)}
            for slug, (_, year, page) in rows.items()}


if __name__ == '__main__':
    import argparse
    import subprocess
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('volumes', type=Path)
    parser.add_argument('vision', type=Path)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    candidates = _candidates()
    run = subprocess.run(
        ['node', HERE / 'returns.mjs', args.volumes.resolve(), args.vision.resolve()],
        input=json.dumps(candidates), text=True, stdout=subprocess.PIPE, check=True)
    days = json.loads(run.stdout)
    output = json.dumps({'sha256': _digest(candidates), 'days': days}, sort_keys=True, indent=2) + '\n'
    if args.write:
        OUTPUT.write_text(output)
    elif OUTPUT.read_text() != output:
        raise ValueError('OCR hints changed. Inspect the differences before regenerating.')
    print(len(load()), 'page candidates,', len(days), 'paired date readings')
