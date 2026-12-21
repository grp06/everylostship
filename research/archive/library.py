"""Build the private cross-reference index from public collection files."""
import csv
import gzip
import hashlib
import json
import os
import re
import sqlite3
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PUBLIC = ROOT / 'public/data'
DAS = 'https://resources.huygens.knaw.nl/das/voyages_with_details.csv'
GOV = ('https://www.gov.uk/api/search.json?filter_content_store_document_type=maib_report'
       '&count=1500&fields=title,link,date_of_occurrence,public_timestamp')
MICHIGAN = 'https://services3.arcgis.com/Jdnp1TjADvSDxMAX/arcgis/rest/services/MUPC_Shipwreck_Locations_2020_view/FeatureServer/0/query?where=1%3D1&outFields=Vessel,VesselType,Built,Gross,LostYR,LossType&returnGeometry=false&orderByFields=OBJECTID&f=json'
FEEDS = {'voyages.csv': DAS, 'maib-list.json': GOV, 'michigan.json': MICHIGAN}
SCHEMA = """
CREATE TABLE documents (id INTEGER PRIMARY KEY, source TEXT, start INTEGER, end INTEGER,
                        label TEXT, url TEXT, detail TEXT);
CREATE VIRTUAL TABLE words USING fts5(text, content='', tokenize='unicode61 remove_diacritics 2');
CREATE TABLE mentions (id INTEGER, year INTEGER, PRIMARY KEY(id, year));
CREATE TABLE imports (file TEXT PRIMARY KEY, sha256 TEXT);
PRAGMA user_version = 2;
"""


def verified(db, path, expected=None):
    data = path.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if expected and digest != expected:
        raise ValueError(f'Unexpected edition of {path.name}')
    db.execute('INSERT INTO imports VALUES (?,?)', (path.name, digest))
    return data


def add(db, source, text, year, label, url, detail=None, end=None):
    if not text.strip():
        return
    row = db.execute('INSERT INTO documents VALUES (NULL,?,?,?,?,?,?)',
                     (source, year, end or year, label, url, json.dumps(detail or {}, ensure_ascii=False)))
    db.execute('INSERT INTO words(rowid,text) VALUES (?,?)', (row.lastrowid, text))
    return row.lastrowid


def catalog(db):
    for source in json.loads((PUBLIC / 'index.json').read_text())['files']:
        code = source['id']
        path = PUBLIC / (code + '.csv.gz')
        verified(db, path, source['sha256'])
        with gzip.open(path, 'rt', encoding='utf-8-sig', newline='') as stream:
            count = 0
            for row in csv.DictReader(stream):
                count += 1
                year = int(row['year']) if row['year'].isdigit() else None
                url = 'https://everylostship.com/wrecks/' + quote(row['slug'])
                info = {k: row[k] for k in ('date', 'type', 'flag', 'cause', 'status', 'list_url') if row[k]}
                add(db, code, row['name'], year, row['name'], url, info)
            if count != source['rows']:
                raise ValueError('Incomplete catalog file: ' + code)


def feeds(db, folder):
    for name in FEEDS:
        verified(db, folder / name)
    with (folder / 'voyages.csv').open(encoding='utf-8-sig', newline='') as stream:
        for row in csv.DictReader(stream, delimiter=';'):
            date = row['Date of departure']
            year = int(date[-4:]) if date[-4:].isdigit() else None
            info = {'voyage': row['Number'], 'departure': date, 'tonnage': row['Tonnage']}
            if year is None or not 1595 <= year <= 1795:
                info['warning'] = 'Missing, uncertain or outside the departure series. Check the original.'
                year = None
            # Index dates without copying the narrative or attributing an
            # event to this ship. A passage can also describe a companion.
            dates = sorted(set(re.findall(r'\b\d{2}-\d{2}-(?:15|16|17|18)\d{2}\b', row['Particulars'])))
            if dates:
                info['datesInNotes'] = dates
            key = add(db, 'das', row['Name of ship'], year, row['Name of ship'], DAS, info)
            db.executemany('INSERT INTO mentions VALUES (?,?)',
                           [(key, y) for y in {int(date[-4:]) for date in dates}])
    reports = json.loads((folder / 'maib-list.json').read_text())
    if reports['total'] != len(reports['results']):
        raise ValueError('Incomplete MAIB response')
    for row in reports['results']:
        if not row['link'].startswith('/maib-reports/'):
            raise ValueError('Unexpected report URL')
        date = row['date_of_occurrence']
        add(db, 'maib', row['title'], int(date[:4]), row['title'], 'https://www.gov.uk' + row['link'],
            {'occurrence': date, 'published': row['public_timestamp'][:10]})
    dataset = json.loads((folder / 'michigan.json').read_text())
    if dataset.get('exceededTransferLimit'):
        raise ValueError('Incomplete Michigan response')
    for feature in dataset['features']:
        row = feature['attributes']
        year = str(row['LostYR']).strip()
        add(db, 'mupc', row['Vessel'], int(year) if re.fullmatch(r'\d{4}', year) else None,
            row['Vessel'], MICHIGAN, {k: row[k] for k in ('Built', 'Gross', 'LossType', 'VesselType')})


def register_paths(folder, key, volume):
    suffixes = ['_hocr_searchtext.txt.gz', '_hocr_pageindex.json.gz'] if len(volume['files']) == 2 else ['_djvu.txt']
    return [folder / (key + suffix) for suffix in suffixes]


def pages(text, offsets):
    last = 0
    for page, (start, stop, *_) in enumerate(offsets, 1):
        if not last == start <= stop <= len(text):
            raise ValueError('Invalid register page boundaries')
        yield page, text[start:stop]
        last = stop
    if last != len(text):
        raise ValueError('Incomplete register page offsets')


def register(db, folder, key, volume):
    parts = [verified(db, path, digest) for path, (_, digest) in
             zip(register_paths(folder, key, volume), volume['files'], strict=True)]
    url = 'https://archive.org/details/' + key
    start, end = volume['years']
    if len(parts) == 2:
        text = gzip.decompress(parts[0]).decode()
        if not text.strip():
            raise ValueError('Empty OCR for ' + key)
        for page, body in pages(text, json.loads(gzip.decompress(parts[1]))):
            add(db, 'register', body, start, volume['title'], url + '/page/n' + str(page - 1),
                {'leaf': page - 1, 'item': key}, end)
    else:
        # The plain transcript has no page boundaries. Give a line range,
        # never a guessed reader page or PDF citation.
        if not parts[0].strip():
            raise ValueError('Empty transcript for ' + key)
        lines = parts[0].decode().splitlines()
        link = 'https://archive.org/download/' + key + '/' + quote(volume['files'][0][0])
        for i in range(0, len(lines), 100):
            add(db, 'register', '\n'.join(lines[i:i+100]), start, volume['title'], link,
                {'lines': [i+1, min(i+100, len(lines))], 'item': key, 'scan': url}, end)


def build(sources, registers, folder):
    if folder.resolve().is_relative_to(ROOT):
        raise ValueError('Keep the index outside the repository')
    with tempfile.NamedTemporaryFile(dir=folder, delete=False) as temp:
        path = Path(temp.name)
    db = sqlite3.connect(path)
    try:
        db.executescript(SCHEMA)
        catalog(db)
        feeds(db, sources)
        db.commit()
        if registers:
            for key, volume in json.loads((HERE / 'registers.json').read_text()).items():
                register(db, registers, key, volume)
                db.commit()
        db.execute("INSERT INTO words(words) VALUES('integrity-check')")
        db.commit()
        print(db.execute('SELECT source,count(*),min(start),max(end) FROM documents GROUP BY source').fetchall())
        db.close()
        os.replace(path, folder / 'library.sqlite')
    finally:
        db.close()
        path.unlink(missing_ok=True)


if __name__ == '__main__':
    if len(sys.argv) not in (3, 4):
        sys.exit('Usage: python3 library.py SOURCE_DIR INDEX_DIR [REGISTER_DIR]')
    build(Path(sys.argv[1]), Path(sys.argv[3]) if len(sys.argv) == 4 else None, Path(sys.argv[2]))
