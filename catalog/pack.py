"""Pack an immutable edition for D1. Each ordered block is one database write.
Never run on private inputs. Expects only build.py's public projection.
"""
import json
from pathlib import Path
import re
import sqlite3
import sys
from build import compact, search, quote

# A block fits under the 100KB SQL limit even for long multi-byte names.
def groups(rows, size):
    part = []
    for row in rows:
        part.append(row)
        if len(part) == size:
            yield part
            part = []
    if part:
        yield part


def pack(directory):
    db = sqlite3.connect('file:' + str(directory.resolve()/'catalog.sqlite') + '?mode=ro',uri=True)
    names = []
    subjects = []
    pairs = {}
    for slug, name, year, region, kind, folded, raw in db.execute(
            'SELECT slug,name,year,region,kind,search,detail FROM wrecks ORDER BY slug'):
        assert re.fullmatch('[a-z0-9-]+', slug)
        detail = json.loads(raw)
        src = detail['sources']
        if region == 'French waters':
            region = 'France'
        card = [slug, name, year, region, kind, src[0]['id'] if src else '', len(src)]
        subjects.append([slug, name, year, region, kind, folded, detail])
        if detail.get('possible'):
            group = tuple(sorted([slug]+detail['possible']))
            pairs.setdefault(group, []).append((card,detail))
        if not folded:
            raise ValueError('empty search key')
        for term in {folded, *[search(s) for s in detail.get('aliases',[]) if s]}:
            key = term + '!' + slug
            names.append(('n|'+key, card))
            if year:
                names.append(('y|'+str(year)+'|'+key,card))
            if region:
                names.append(('r|'+region+'|'+key,card))
                if year:
                    names.append(('t|'+region+'|'+str(year)+'|'+key,card))
        if ' ' in folded:
            for suffix in set(' '.join(folded.split()[i:]) for i in range(1,len(folded.split()))):
                if len(suffix) >= 3:
                    names.append(('w|'+suffix+'!'+slug,card))
    db.close()
    # One comparative page per unambiguous group with an exact day, a typed
    # vessel, and another account of the incident. Preserve the separate records.
    compare = []
    for group, rows in pairs.items():
        if len(group)!=len(rows):
            raise ValueError('Broken link in public records')
        records = [r[1]['sources'][0] for r in rows]
        by_type = [r for r in rows if r[0][4] and r[0][5]!='wiki']
        if not by_type or not any(s.get('cause') and s.get('link') for s in records):
            continue
        if any(s.get('status') or '?' in s['name'] for s in records):
            continue
        lead,detail = sorted(by_type, key=lambda r: (not r[0][3],r[0][0]))[0]
        if len(search(lead[1])) < 5:
            continue
        detail['comparison'] = True
        compare.append([*lead,records[0]['date']])
    compare.sort(key=lambda row:(row[-1],row[0]))
    output = directory/'edition.sqlite.tmp'
    output.unlink(missing_ok=True)
    packed = sqlite3.connect(output)
    table = 'CREATE TABLE blocks(hi TEXT PRIMARY KEY,payload TEXT NOT NULL) WITHOUT ROWID;'
    packed.execute(table)
    number = 0
    def write(hi, value):
        nonlocal number
        raw = compact(value)
        if len(quote(raw).encode()) > 93000:
            raise ValueError('oversized block '+hi)
        number += 1
        packed.execute('INSERT INTO blocks VALUES (?,?)',(hi,raw))
    for chunk in groups(subjects,64):
        write('s|'+chunk[-1][0],chunk)
    for chunk in groups(sorted(names),112):
        write(chunk[-1][0],chunk)
    for n,chunk in enumerate(groups(compare,36)):
        write('comparisons|'+str(n+1),chunk)
    for n,chunk in enumerate(groups(compare,800)):
        write('sitemap|'+str(n+1),[r[0] for r in chunk])
    counts = json.loads((directory/'counts.json').read_text())
    assert len(subjects)==counts['total']
    if 'French waters' in counts['regions']:
        counts['regions']['France'] = counts['regions'].get('France',0)+counts['regions'].pop('French waters')
    counts['comparisons'] = len(compare)
    counts['indexes'] = len(names)
    counts['blocks'] = number + 1
    write('stats',counts)
    packed.commit()
    assert packed.execute('PRAGMA quick_check').fetchone()[0]=='ok'
    files = []
    out = None
    # Independent files stay small enough for CLI import and retry.
    for hi,raw in packed.execute('SELECT hi,payload FROM blocks ORDER BY hi'):
        if out is None or out.tell()>22000000:
            if out:
                out.close()
            file = 'edition-%02d.sql'%len(files)
            files.append(file)
            out = (directory/file).open('w',encoding='utf-8',newline='\n')
            if len(files)==1:
                out.write(table+'\n')
        out.write("INSERT INTO blocks VALUES("+quote(hi)+","+quote(raw)+");\n")
    out.close()
    packed.close()
    output.replace(directory/'edition.sqlite')
    (directory/'files.txt').write_text('\n'.join(files)+'\n')
    print(len(subjects),'records',len(compare),'comparisons',number,'blocks',len(files),'files')


if __name__ == '__main__':
    pack(Path(sys.argv[1]))
