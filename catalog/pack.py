"""Pack an immutable edition for D1. Each ordered block is one database write.
Never run on private inputs. Expects only build.py's public projection.
"""
from collections import defaultdict
from hashlib import sha256
import json
from itertools import groupby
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


def first_difference(a, b):
    for i, (x, y) in enumerate(zip(a, b)):
        if x != y:
            return i + 1
    return min(len(a), len(b)) + 1


def terms(folded, detail):
    """Each ship has one winning key per prefix, even across cursor boundaries."""
    # Register names outrank later words. Include alternate names and all of
    # their suffixes, e.g. "Fitzgerald" for "Edmund Fitzgerald", in every filter.
    primary = [folded]
    for name in detail.get('aliases', []):
        alias = search(name)
        if alias and alias not in primary:
            primary.append(alias)
    dotted = re.sub(r'^(?:s s|r m s|h m s) ', '', folded)
    if dotted != folded and dotted not in primary:
        primary.append(dotted)
    suffixes = set()
    for name in primary:
        words = name.split()
        for i in range(1, len(words)):
            suffix = ' '.join(words[i:])
            if len(suffix) >= 3:
                suffixes.add(suffix)
    prior = []
    for term in primary + sorted(suffixes.difference(primary)):
        # A partial query matching an earlier form already returns this ship.
        # Store the shortest useful query length so a later page never repeats it.
        minimum = max((first_difference(term, old) for old in prior), default=0)
        prior.append(term)
        suffix = term not in primary
        if suffix:
            minimum = max(3, minimum)
        if minimum <= len(term):
            yield term, minimum, suffix


def index_keys(card, folded, detail):
    slug, _, year, region, _, _, records = card
    scopes = ['n|']
    if year:
        scopes.append(f'y|{year}|')
    if region:
        scopes.append(f'r|{region}|')
        if year:
            scopes.append(f't|{region}|{year}|')
    featured = 'aliases' in detail
    rank = 0 if featured else 1 if records > 1 else 2
    for term, minimum, suffix in terms(folded, detail):
        # "!" sorts before "_", so Victoria precedes Victoria Castle. Featured
        # surnames share the main stream, before potentially many partial hits.
        key = term.replace(' ', '_') + f'!{rank}-{slug}'
        stream = 'w|' if suffix and not featured else ''
        for scope in scopes:
            yield (stream + scope + key, card, minimum) if minimum else (stream + scope + key, card)


def pools(subjects):
    """Keep research selection bounded and reproducible, with varied dates."""
    buckets = defaultdict(lambda: defaultdict(list))
    for slug, _, year, region, _, folded, detail in subjects:
        if region:
            buckets[region]
        if 'aliases' in detail or 'redirect' in detail or len(folded) < 3:
            continue
        priority = 0 if detail.get('comparison') else 1 if len(detail['sources']) > 1 else 2
        entry = priority, sha256(slug.encode()).digest(), slug
        buckets['any'][year].append(entry)
        if region:
            buckets[region][year].append(entry)
    for area, years in buckets.items():
        # Take each year's strongest candidate before its second. The digest
        # keeps ties from systematically favoring the start of the alphabet.
        picks = [(n, row) for group in years.values() for n, row in enumerate(sorted(group)[:400])]
        yield 'pool|' + area, [row[2] for _, row in sorted(picks)[:400]]


def pack(directory):
    db = sqlite3.connect('file:' + str(directory.resolve()/'catalog.sqlite') + '?mode=ro',uri=True)
    names = []
    subjects = []
    pairs = {}
    compare = []
    for slug, name, year, region, kind, folded, raw in db.execute(
            'SELECT slug,name,year,region,kind,search,detail FROM wrecks ORDER BY slug'):
        assert re.fullmatch('[a-z0-9-]+', slug)
        detail = json.loads(raw)
        src = detail['sources']
        if region == 'French waters':
            region = 'France'
        card = [slug, name, year, region, kind, src[0]['id'] if src else '', len(src)]
        subjects.append([slug, name, year, region, kind, folded, detail])
        if detail.get('redirect'):
            continue
        if (detail.get('grouped') and kind and len(folded) >= 5
                and any(s.get('cause') and s.get('link') for s in src)):
            detail['comparison'] = True
            compare.append([*card, src[0]['date']])
        elif detail.get('possible'):
            group = tuple(sorted([slug]+detail['possible']))
            pairs.setdefault(group, []).append((card,detail))
        if not folded:
            raise ValueError('empty search key')
        names.extend(index_keys(card, folded, detail))
    db.close()
    # One comparative page per unambiguous group with an exact day, a typed
    # vessel, and another account of the incident. Preserve the separate records.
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
    # Never straddle namespaces. A lookup for the last N key must stay
    # below the adjacent pool blocks, including names outside the Latin alphabet.
    for _, rows in groupby(sorted(names), key=lambda row: row[0][0]):
        for chunk in groups(rows, 112):
            write(chunk[-1][0], chunk)
    for n,chunk in enumerate(groups(compare,36)):
        write('comparisons|'+str(n+1),chunk)
    for n,chunk in enumerate(groups(compare,800)):
        write('sitemap|'+str(n+1),[r[0] for r in chunk])
    for key, slugs in pools(subjects):
        write(key, slugs)
    counts = json.loads((directory/'counts.json').read_text())
    assert len(subjects)==counts['total'] + counts.get('redirects', 0)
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
    print(counts['total'],'records',len(compare),'comparisons',number,'blocks',len(files),'files')


if __name__ == '__main__':
    pack(Path(sys.argv[1]))
