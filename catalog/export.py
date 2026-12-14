"""Build the downloadable, separately licensed CSV files from a catalog snapshot.

    python3 catalog/export.py ../catalog-out/catalog.sqlite --edition 2026-12-14

No access to the submissions database or private import files is needed.
"""
import argparse
import csv
import datetime
import gzip
import hashlib
import io
import json
import re
import sqlite3
import tempfile
import unicodedata
from contextlib import ExitStack, closing
from pathlib import Path

if __package__:
    from .build import SOURCES as BASE, stamp
    from .extra import SOURCES as EXTRA
    from .geography import REGIONS
else:
    from build import SOURCES as BASE, stamp
    from extra import SOURCES as EXTRA
    from geography import REGIONS

SOURCES = {**BASE, **EXTRA}

DESTINATION = Path(__file__).resolve().parents[1] / 'public' / 'data'
FIELDS = ('slug', 'name', 'year', 'date', 'region', 'type', 'flag', 'cause', 'status',
          'source', 'source_url', 'list_url', 'attribution', 'license', 'license_url')
UNSAFE = re.compile(
    r'[°′″<>]|\d\s*º|\b(?:latitude|longitude|coordinates?|gps|(?:lat|lon|easting|northing)(?=[ -]*[0-9])|'
    r'chart (?:id|no)|wreck (?:id|no)|site (?:id|no)|survey (?:id|no)|ukho|waypoint)\b|'
    r'\d[.,]\d{3,}|\d+[.,]\d+\s*[,/ ]\s*-?\d+[.,]\d+|\d\s*\d+[.,]\d+\s*[nsew]\b|'
    r'\d{1,3}[ \-]\d{1,2}[ .\-]\d{1,4}\s*[nsew]\b|\w@\w|://|[\x00-\x1f\x7f]',
    re.I,
)


def cell(value):
    """Single-line short catalog fields only. Neutralize spreadsheet formulas."""
    if value is None:
        return ''
    if not isinstance(value, str) or len(value) > 128 or UNSAFE.search(value):
        raise ValueError('Unsafe or invalid catalog field')
    value = value.strip()
    if unicodedata.normalize('NFKC', value).lstrip().startswith(('=', '+', '-', '@')):
        return "'" + value
    return value


def observation(slug, region, source):
    """A row belongs to one source. Never fill gaps from a different archive."""
    source_id = source['id']
    if source_id not in SOURCES:
        raise ValueError('Register the collection and its reuse terms before exporting')
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,119}', slug) or UNSAFE.search(slug):
        raise ValueError('Invalid catalog slug')
    info = SOURCES[source_id]
    link = source.get('link', '')
    if link and (source_id != 'wiki' or not re.fullmatch(
            r'https://en\.wikipedia\.org/wiki/List_of_shipwrecks_in_[A-Za-z0-9_()%]+', link)):
        raise ValueError('Unexpected source link')
    date = str(source.get('date') or source.get('year') or '')
    if date and (not re.fullmatch(r'[0-9]{4}(?:-[0-9]{2}(?:-[0-9]{2})?)?', date)
                 or stamp(*date.split('-')) != date):
        raise ValueError('Expected a year or ISO date')
    return (
        slug, cell(source.get('name')), date[:4], date,
        region if region in REGIONS else '',
        *(cell(source.get(key)) for key in ('type', 'flag', 'cause', 'status')),
        info['title'], info['url'], link, 'Adapted by Every Lost Ship. ' + info['credit'],
        info['license'], info['licenseUrl'],
    )


def download_writer(stack, file):
    raw = stack.enter_context(file.open('wb'))
    gz = gzip.GzipFile(filename='', fileobj=raw, mode='wb', compresslevel=6, mtime=0)
    writer = csv.writer(stack.enter_context(io.TextIOWrapper(gz, encoding='utf-8', newline='')))
    writer.writerow(FIELDS)
    return writer


def readme(index):
    lines = [
        'Every Lost Ship | Public records | ' + index['edition'],
        'https://everylostship.com/sources', '',
        'Each UTF-8 CSV is gzip-compressed and carries its own license and credit.',
        'Keep those credits and links when reusing the data. Share adaptations of',
        'CC BY-SA collections under the same or a compatible license.',
        'The project software license applies separately to code.',
        '',
        'One row describes one source entry. Multiple rows can concern the same loss,',
        'including within one file. Some ships survived a grounding. A shared name',
        'or date cannot confirm an identification. No publisher endorses this project.',
        'Historical research only. Do not use this data for navigation.',
        '',
        'Every Lost Ship selected and normalized short fields, omitted positions,',
        'identifiers and notes, and added a broad region where available and a page slug.',
        'Regions are approximate browsing areas. Some include nearby waters.',
        'Matching slugs can group reports of one event. This does not prove that',
        'a physical wreck was found or that the sources are independent.',
        'Page address = https://everylostship.com/wrecks/ followed by the slug.',
        'Dates are source readings with the available precision. Blank fields mean',
        'unavailable here. Status describes the source record or uncertain wording.',
        'A leading apostrophe protects formula-like cells in spreadsheets.',
        'index.json lists counts, byte sizes and SHA-256 hashes for compressed files.',
    ]
    if any(f['id'] == 'wiki' for f in index['files']):
        lines.extend(['', 'Wikipedia contributors, https://en.wikipedia.org/wiki/Lists_of_shipwrecks',
                      'Tristan Hotham (2026), https://doi.org/10.5281/zenodo.23850289'])
    for f in index['files']:
        lines.extend(['', f['name'], f['source'], f['attribution'],
                      f['license'] + ' · ' + f['licenseUrl'], f['notes'],
                      f"{f['rows']:,} rows · https://everylostship.com{f['url']}"])
    return '\n'.join(lines) + '\n'


def export(db, dest, edition, manifest):
    """Stage complete files and update the published index last."""
    dest.mkdir(parents=True, exist_ok=True)
    index = {'version': 1, 'edition': edition, 'files': []}
    if any(f.name[:-7] not in manifest for f in dest.glob('*.csv.gz')):
        raise ValueError('An older collection is missing. Check the inputs or use a new output folder.')
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
        folder = Path(temp)
        counts = {}
        with ExitStack() as stack:
            writers = {}
            for slug, region, detail in db.execute('SELECT slug,region,detail FROM wrecks ORDER BY slug'):
                data = json.loads(detail)
                if 'redirect' in data:
                    continue
                for src in data['sources']:
                    row = observation(slug, region, src)
                    key = src['id']
                    if key not in writers:
                        writers[key] = download_writer(stack, folder / (key + '.csv.gz'))
                        counts[key] = 0
                    writers[key].writerow(row)
                    counts[key] += 1
        if set(counts) - set(manifest):
            raise ValueError('Missing source metadata')
        for key, entry in manifest.items():
            info = SOURCES[key]
            if (entry['accepted'] != counts.get(key, 0)
                    or any(entry[field] != info[field] for field in ('sha256','url','license','licenseUrl'))):
                raise ValueError('Snapshot differs from the pinned collection or row count')
            file = folder / (key + '.csv.gz')
            if not file.exists():
                with ExitStack() as stack:
                    download_writer(stack, file)
            index['files'].append(dict(
                id=key, name=info['title'], source=info['url'], attribution=info['credit'],
                license=info['license'], licenseUrl=info['licenseUrl'], notes=info['scope'],
                edition=info['edition'], total=info['total'], rows=entry['accepted'],
                bytes=file.stat().st_size, sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
                url='/data/' + file.name,
            ))
        if not counts or sum(f['bytes'] for f in index['files']) > 18_000_000:
            raise ValueError('Empty export or static download budget exceeded')
        (folder / 'README.txt').write_text(readme(index), encoding='utf-8')
        (folder / 'index.json').write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        for file in sorted(folder.iterdir(), key=lambda f: f.name == 'index.json'):
            file.replace(dest / file.name)
    return index


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshot', type=Path)
    parser.add_argument('--edition', type=datetime.date.fromisoformat, required=True)
    parser.add_argument('--out', type=Path, default=DESTINATION)
    args = parser.parse_args()
    manifest = json.loads(args.snapshot.with_name('manifest.json').read_text(encoding='utf-8'))
    with closing(sqlite3.connect(args.snapshot.resolve().as_uri() + '?mode=ro', uri=True)) as db:
        for info in export(db, args.out, args.edition.isoformat(), manifest)['files']:
            print(info['id'], info['rows'], info['bytes'], info['sha256'])
