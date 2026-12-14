"""Select a deterministic blinded cohort without opening any Lloyd’s documents."""
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
import sys
import zipfile

HERE = Path(__file__).resolve().parent


def dump(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def norm(name):
    return re.sub('[^A-Z0-9]', '', name.upper())


def eligible(register, catalog):
    exclude = {r['slug'] for r in json.loads((HERE.parent / 'trial.json').read_text())}
    db = sqlite3.connect(catalog.resolve().as_uri() + '?mode=ro', uri=True)
    reviewed = {}
    for slug, raw in db.execute('SELECT slug, detail FROM wrecks WHERE year BETWEEN 1976 AND 1985'):
        detail = json.loads(raw)
        if slug in exclude or detail.get('possible') or len(detail['sources']) != 1:
            continue
        row = detail['sources'][0]
        if row['id'] == 'ukho' and row.get('date') and not row.get('status'):
            reviewed[(row['name'], row['date'].replace('-', ''))] = slug
    db.close()
    manifest = json.loads((HERE.parents[1] / 'catalog/manifest.json').read_text())
    if sha256(register.read_bytes()).hexdigest() != manifest['ukho']['sha256']:
        raise ValueError('Need October 2026 UKHO edition')
    rows = []
    with zipfile.ZipFile(register) as archive, archive.open('Wrecks.txt') as f:
        keys = f.readline().decode().strip().split('\t')
        for line in f:
            d = dict(zip(keys, [s.strip('" ') for s in line.decode().rstrip('\r\n').split('\t')]))
            name, date = d['name'], d['date_sunk']
            slug = reviewed.get((name, date))
            if not slug or not re.fullmatch(r'[A-Za-z][A-Za-z .\'-]{3,40}', name):
                continue
            if not (d['wreck_category'] and d['type'] and re.fullmatch(r'\d{8}', date)
                    and d['tonnage_type'] == 'gross' and re.fullmatch('[0-9]+', d['tonnage'])
                    and int(d['tonnage']) >= 100 and re.fullmatch('[A-Z]{2}', d['flag'])):
                continue
            if any('LLOYD' in d[k].upper() for k in ['original_source', 'circumstances_of_loss',
                                                     'surveying_details', 'general_comments']):
                continue
            rows.append(dict(name=name, slug=slug, date=f'{date[:4]}-{date[4:6]}-{date[6:]}',
                             flag=d['flag'], gross=int(d['tonnage']), type=d['type']))
    freq = Counter(norm(r['name']) for r in rows)
    return [r for r in rows if freq[norm(r['name'])] == 1]


def freeze(register, catalog, out):
    rows = eligible(register, catalog)
    if len(rows) < 50:
        raise ValueError(f'Only {len(rows)} eligible records')
    chosen = sorted(rows, key=lambda r: sha256(('cross-check-01|' + r['slug']).encode()).hexdigest())[:50]
    questions = []
    labels = []
    for i, row in enumerate(chosen, 1):
        labels.append(dict(id=i, slug=row.pop('slug'), name=row.pop('name')))
        questions.append(dict(id=i, **row))
    out.mkdir(exist_ok=True)
    dump(out / 'questions.json', questions)
    dump(out / 'labels.json', labels)
    print(len(rows), 'eligible')
    for path in (out / 'questions.json', out / 'labels.json', HERE / 'protocol.md', HERE / 'freeze.py'):
        print(path.name, sha256(path.read_bytes()).hexdigest())


if __name__ == '__main__':
    freeze(*map(Path, sys.argv[1:]))
