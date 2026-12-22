"""Build private staging citation shards from the offline library. No register text is exported."""
import gzip
import hashlib
import json
import re
import sqlite3
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / '.staging' / 'guide'
PREFIX = re.compile(r'^(?:HMS|USS|SS|SV|RMS|MV|HMT|HMAS|SMS) ')


def key(value):
    text = ''.join(ch for ch in unicodedata.normalize('NFKD', value) if not unicodedata.combining(ch))
    return re.sub('[^A-Z0-9]+', ' ', text.upper()).strip()


def encode(v):
    return json.dumps(v, ensure_ascii=False, separators=(',', ':')).encode()


def build(folder):
    db = sqlite3.connect((folder / 'library.sqlite').resolve().as_uri() + '?mode=ro', uri=True)
    db.execute('PRAGMA cache_size=-192000')
    if db.execute('PRAGMA user_version').fetchone()[0] != 2:
        raise ValueError('Rebuild the private library')
    begin, end, count = db.execute("SELECT min(id),max(id),count(*) FROM documents WHERE source='register'").fetchone()
    assert count == 680287 and end - begin + 1 == count
    OUT.mkdir(exist_ok=True, parents=True, mode=0o700)
    names = {}
    notices = []
    for src, label, url, year, detail in db.execute('SELECT source,label,url,start,detail FROM documents WHERE id<? ORDER BY id', (begin,)):
        detail = json.loads(detail)
        if src == 'maib':
            assert url.startswith('https://www.gov.uk/maib-reports/')
            notices.append([key(label), year, url, detail['published']])
            # Distinctive capitalized words provide additional search keys for registers.
            for word in re.findall(r'\b[A-Z][a-z]{3,}\b', label):
                names.setdefault(key(word), {})
            continue
        name = key(label)
        if len(name) < 2 or not re.search('[A-Z]', name):
            continue
        if src == 'das':
            record = [year, detail['voyage'], sorted({int(d[-4:]) for d in detail.get('datesInNotes', [])})]
        elif src == 'mupc':
            record = [year, label]
        else:
            assert url.startswith('https://everylostship.com/wrecks/')
            record = [year, url.split('/')[-1]]
        for alias in dict.fromkeys([name, PREFIX.sub('', name)]):
            item = names.setdefault(alias, {})
            item.setdefault('name', label if alias == name else alias)
            item.setdefault(src, []).append(record)
    print('Names', len(names), flush=True)
    # FTS returns rowids in order. Only keep the item identifier and leaf or line range.
    # Never copy raw register OCR or complete source records into Worker assets.
    editions = []
    locators = []
    prev = None
    for year, last, detail in db.execute('SELECT start,end,detail FROM documents WHERE id>=? ORDER BY id', (begin,)):
        v = json.loads(detail)
        if v['item'] != prev:
            prev = v['item']
            editions.append([prev, year, last])
        locators.append((len(editions)-1, v.get('leaf') if 'leaf' in v else v['lines']))
    assert len(editions) == 301
    hits = 0
    for n, name in enumerate(sorted(names)):
        if len(name.replace(' ', '')) < 3 or not re.search('[A-Z]',name):
            continue
        found = []
        last = -1
        for (row,) in db.execute('SELECT rowid FROM words WHERE words MATCH ? AND rowid>=? LIMIT 20001',
                                 ('"' + name + '"', begin)):
            edition, page = locators[row - begin]
            if last != edition:
                last, kept = edition, 0
            if kept < 3:
                found.append([edition, page])
                kept += 1
        if found:
            names[name]['register'] = found
            hits += len(found)
        if n % 10000 == 0:
            print(n, hits, flush=True)
    db.close()
    print('Register citations', hits, flush=True)
    markers = {'editions': editions, 'reports': notices}
    # Intermediate output only for a restartable local build.
    with gzip.open(OUT.parent / 'roster.json.gz', 'wb') as f:
        f.write(encode([names, markers]))


def project(folder):
    from collections import defaultdict
    with gzip.open(OUT.parent / 'roster.json.gz') as f:
        names, markers = json.load(f)
    # Dates help distinguish namesakes. Keep the role of every date explicit.
    db = sqlite3.connect((folder / 'library.sqlite').resolve().as_uri() + '?mode=ro', uri=True)
    details = {}
    for source, label, url, raw in db.execute("SELECT source,label,url,detail FROM documents WHERE source!='register'"):
        row = json.loads(raw)
        if source == 'das':
            details[row['voyage']] = row.get('departure')
        elif source == 'maib':
            details[url] = row.get('occurrence')
        else:
            details[(source, url.split('/')[-1])] = row.get('date')
    # An index can point to a ship without describing it. Record only the
    # matching leaf numbers. These are hints, not a page classification.
    index_leaves = defaultdict(list)
    for (raw,) in db.execute("""SELECT detail FROM documents WHERE source='register'
            AND id IN (SELECT rowid FROM words WHERE words MATCH ?)""",
            ('"index to" OR "index of" OR "index des" OR "alphabetical index"',)):
        row = json.loads(raw)
        if 'leaf' in row:
            index_leaves[row['item']].append(row['leaf'])
    markers['indexLeaves'] = index_leaves
    db.close()
    for entry in names.values():
        for source, records in entry.items():
            if source in ('name', 'register', 'mupc'):
                continue
            for rec in records:
                date = details.get(rec[1] if source == 'das' else (source, rec[1]))
                if date and re.fullmatch(r'[0-9-]{4,10}',date):
                    rec.append(date)
    for rec in markers['reports']:
        rec.append(details.get(rec[2]))
    registers = json.loads((ROOT / 'research/archive/registers.json').read_text())
    markers['titles'] = {k: item['title'] for k, item in registers.items()}
    for edition in markers['editions']:
        files = registers[edition[0]]['files']
        if len(files)==1:
            edition.append(files[0][0])
    # Some catalogs place the vessel prefix in parentheses after the name.
    # Keep the source intact, also look it up under the shorter form.
    for name, entry in list(names.items()):
        short = re.sub(r' (HMS|USS|SS|SV|RMS|MV|HMT|HMAS|SMS)$', '', name)
        if short != name:
            alternate = names.setdefault(short, {'name': short})
            for source, records in entry.items():
                if source not in ('name', 'register'):
                    alternate.setdefault(source, []).extend(records)
    compact = defaultdict(list)
    for name in names:
        if len(name.replace(' ', '')) >= 3:
            compact[name.replace(' ', '')].append(name)
    volumes = json.loads((ROOT / 'research/archive/volumes.json').read_text())
    with gzip.open(folder / 'lloyds-index.json.gz') as f:
        data = json.load(f)
    assert data['version'] == 2 and len(data['data']) == len(volumes)

    def phrases(group):
        tokens = group.split()
        for i in range(len(tokens)):
            part = ''
            for token in tokens[i:i+8]:
                part += token
                if len(part) > 64:
                    break
                if part in compact:
                    yield from compact[part]

    for volume in data['data']:
        year = volume['year']
        pages = volume['pages']
        assert volume['sha256'] == volumes[year]['sha256'] and len(pages) == volumes[year]['pages']
        refs = defaultdict(list)
        for page, p in enumerate(pages, 1):
            if p.get('printed'):
                refs[p['printed']].append(page)
        for page, p in enumerate(pages, 1):
            best = {}
            for line in p.get('alternate', []):
                for name in phrases(line):
                    best[name] = 'OCR'
            for row in p['rows']:
                for i, group in enumerate(row):
                    for name in phrases(group):
                        best[name] = 'line'
                        if not p.get('directory') or int(year) > 1983 or i+1 == len(row):
                            continue
                        folio = row[i+1]
                        if not re.fullmatch('[1-9][0-9]{0,2}', folio) or len(refs[int(folio)]) != 1:
                            continue
                        dest = refs[int(folio)][0]
                        if not pages[dest-1].get('directory') and any(
                            0 < dest+j <= len(pages) and pages[dest+j-1].get('printed') == int(folio)+j
                            for j in (-2, -1, 1, 2)):
                            names[name].setdefault('returns', []).append([int(year), dest, 'index'])
            for name, match in best.items():
                names[name].setdefault('returns', []).append([int(year), page, 'directory' if p.get('directory') else match])
    del data
    shards = [{} for _ in range(256)]
    for name, entry in names.items():
        if not entry:
            continue
        if 'name' not in entry:
            entry['name'] = name
        # Avoid returning page text or the user's input as a vessel name.
        code = hashlib.sha256(name.encode()).hexdigest()
        shards[int(code[:2], 16)][code[2:26]] = entry
    files = {}
    for i, content in enumerate([*shards, markers]):
        name = f'{i:02x}' if i < 256 else 'sources'
        body = encode(content)
        assert len(body) < 8_000_000
        compressed = gzip.compress(body, compresslevel=5, mtime=0)
        (OUT / name).write_bytes(compressed)
        files[name] = hashlib.sha256(compressed).hexdigest()
    (OUT / 'manifest.json').write_bytes(encode(files))
    print('Built', len(shards), 'shards and collection metadata', sum((OUT / f).stat().st_size for f in files))


if __name__ == '__main__':
    if '--reuse' not in sys.argv:
        build(Path(sys.argv[1]))
    project(Path(sys.argv[1]))
