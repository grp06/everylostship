"""Generate reading suggestions, never incident geometry. Offline from the project root.

python3 -B research/coastal/town-links.py "$GEO_LISTS" .staging/town-links-cache [--write]
python3 -B research/coastal/town-links.py "$GEO_LISTS" .staging/town-links-cache --review

Keep HTML and unreleased candidates out of version control. The supplemental
receipts track article revisions and hashes independently of the catalog; replay
a retained cache only. See research/geography/README.md for the original pins.
Wikipedia contributors via Tristan Hotham's World Shipwrecks, adapted date/name
and town associations CC BY-SA 4.0. GeoNames cities5000 CC BY 4.0.
See public/data/README.txt and public/data/world/index.json.
"""
from collections import Counter, defaultdict
from datetime import date
import csv
import gzip
import hashlib
import json
import re
import sqlite3
import sys
from pathlib import Path
from urllib.parse import unquote

sys.path.insert(0, 'research/geography')
from narrative import clean, fold, parse, incident, LINK

HERE = Path('research/coastal')
BASE = Path('research/geography/manifests/lists.json')
EXTRA = HERE / 'town-links-revisions.json'
TARGET = Path('worker/coastal-town-links.json')
WIKI = 'https://en.wikipedia.org/wiki/List_of_shipwrecks_in_'
ROLE_ORDER = ('account', 'departure', 'destination')
MONTHS = 'January February March April May June July August September October November December'.split()
DEPARTURE = re.compile(r'\b(?:voyage|passage|departed|sailed) from$')
DESTINATION = re.compile(r"\b(?:bound for|en route to|(?:voyage|passage) from [\w ,’'-]{2,50} to)$")
REJECT = re.compile(r'\b(?:towed|taken|rescued|driven|carried|returned|diverted|survivors|crew|landed|picked up)\b')


# Only use dated incident clauses. The first linked place must follow a
# completed casualty verb (e.g. "struck a reef and sank off"), with no
# voyage, negation, uncertainty, rescue or recovery in between.
LOSS = re.compile(
    r'\b(?:foundered|wrecked|grounded|stranded|sank|sunk|capsized|burnt|destroyed|scuttled|'
    r'beached|driven (?:ashore|aground)|ran (?:aground|ashore)|went ashore|broke (?:up|in two)|'
    r'caught fire|collided with|abandoned|lost|sprang a leak|sprung a leak)\b'
)
STOP = re.compile(
    r'\b(?:from|bound|passage|voyage|route|heading|sailed|reported|possibly|'
    r'probably|may|unknown|believed|supposed|not|or|either|rescued|taken|landed|towed|'
    r'diverted|returned|survivors|refloated|floated|carried|crew|whilst|while|master)\b'
)
LOCAL = re.compile(r'\b(?:at|in|off|outside|near|close to|ashore at|in the harbour of|in the port of)$')


def references(desc):
    # Prefer the established opening-clause test. Extend only to the same
    # sentence with a plain casualty verb, never to an unlinked phrase.
    relation, label, target = incident(desc)
    if target and relation in ('at', 'off', 'near', 'in', 'outside', 'close to', 'ashore at'):
        yield 'account', target, label
    for link in LINK.finditer(desc):
        prefix = clean(desc[:link.start()]).lower()
        clause = re.split(r'[.;]\s+', prefix)[-1]
        if not clause or re.search(r'\b(?:possibly|probably|believed|reportedly|perhaps|expected to be|either|may have)\b', clause):
            continue
        if len(clause) < 125 and LOCAL.search(clause) and LOSS.search(clause) and not STOP.search(clause):
            role = 'account'
        elif REJECT.search(clause):
            continue
        elif DEPARTURE.search(clause):
            role = 'departure'
        elif DESTINATION.search(clause):
            role = 'destination'
        else:
            continue
        yield role, unquote(link[1]).replace('_', ' '), clean(link[2])


def base(title):
    # A disambiguation suffix is removed for the spelling check only.
    # The complete linked title is mandatory for the exact ID crosswalk.
    return fold(title.split(',')[0].split(' (')[0])


def eligible():
    # index.sqlite omits restricted pages. The map is a second hard exclusion.
    index = sqlite3.connect('file:index.sqlite?mode=ro', uri=True)
    atlas = sqlite3.connect('file:Atlas.sqlite?mode=ro', uri=True)
    try:
        rows = index.execute("""
            SELECT s.slug, s.name, s.date, d.original, e.version FROM subject s
            JOIN citation c ON c.subject=s.id JOIN edition e ON e.id=c.edition
            JOIN document d ON d.id=e.document
            WHERE s.kind='catalog' AND s.mapped=0 AND length(s.date)=10
            AND d.kind='shipwreck_list' AND c.basis='list'
            AND NOT EXISTS (SELECT 1 FROM interpretation WHERE subject=s.id AND role='review')
        """)
        ships = {slug: (name, day, url, edition) for slug, name, day, url, edition in rows}
        for slug, in atlas.execute("SELECT DISTINCT slug FROM atlas"):
            ships.pop(slug, None)
    finally:
        index.close()
        atlas.close()
    mentions = json.loads(Path('worker/coastal-mentions.json').read_text())
    regions = json.loads(Path('worker/coastal-regions.json').read_text())
    seas = json.loads(Path('worker/coastal-water-links.json').read_text())
    for lead in [
        *mentions.values(), *regions['towns'].values(), *regions['seas'].values(),
        *regions['archives'], *seas.values(),
    ]:
        ships.pop(lead['slug'], None)
    return ships, set(mentions) | set(regions['towns'])


def cities():
    db = sqlite3.connect('file:World.sqlite?mode=ro', uri=True)
    try:
        ports = defaultdict(list)
        for tid, name, cc, admin in db.execute("SELECT id,name,country,admin FROM gazetteer WHERE kind='city' ORDER BY id"):
            ports[fold(name)].append((tid, name, cc, admin))
        return ports
    finally:
        db.close()


def dated_rows(caches, reference_pins, *, keep_references=False):
    catalog = defaultdict(list)
    with gzip.open('public/data/wiki.csv.gz', 'rt') as stream:
        for row in csv.DictReader(stream):
            if row['list_url'] in reference_pins:
                identity = (fold(row['name']), row['date'])
                catalog[row['list_url']].append((identity, row['slug']))
    for article, source in sorted(reference_pins.items()):
        if not article.startswith(WIKI) or not re.fullmatch(
            r'(?:[A-Za-z]+_)?[12]\d{3}(?:_\([A-Za-z]+%E2%80%93[A-Za-z]+\))?', article[len(WIKI):]
        ):
            raise ValueError('Unexpected source title ' + article)
        filename = article[len(WIKI):] + '.html.gz'
        page = next(path / filename for path in caches if (path / filename).is_file())
        data = gzip.decompress(page.read_bytes())
        if hashlib.sha256(data).hexdigest() != source['sha256']:
            raise ValueError('Source drift: ' + article)
        if not re.search(rb'"wgRevisionId":' + str(source['revision']).encode() + rb'\b', data):
            raise ValueError('Different revision: ' + article)
        anchors = set(re.findall(rb'\bid="(\d{1,2}_[A-Z][a-z]+)"', data))
        rows = defaultdict(list)
        for key, desc in parse(data.decode(), keep_references=keep_references):
            rows[key].append(desc)
        identity_counts = Counter(key for key, slug in catalog[article])
        for key, slug in catalog[article]:
            if len(key[1]) != 10 or identity_counts[key] != 1 or len(rows[key]) != 1:
                continue
            day = date.fromisoformat(key[1])
            if f'{day.day}_{MONTHS[day.month - 1]}'.encode() not in anchors:
                continue
            yield slug, key, article, source['revision'], rows[key][0]


def extract(caches, pins):
    ships, skip = eligible()
    gaz = cities()
    possible = defaultdict(list)
    for slug, (identity, day), article, revision, desc in dated_rows(caches, pins):
        if slug not in ships:
            continue
        name, source_day, url, edition = ships[slug]
        if (day, article) != (source_day, url) or edition not in ('unversioned', str(revision)):
            continue
        if not re.fullmatch(r'[a-z0-9-]{1,100}', slug) or not name or not identity or not identity[0].isalpha():
            continue
        if name != name.strip() or len(name) < 3 or len(name) > 55 or not name[0].isupper():
            continue
        if re.search(r'[?;@<>=|]| or ', name, re.I):
            continue
        # The public list is not a safe sole basis for disputed identities,
        # protected sites or defense-sensitive casualties. Keep them out.
        if re.search(
            r'\b(?:HMS|HMT|HMAS|HMCS|HMSAS|USCGC|USNS|USS|IJN|SMS|unknown|unidentified|'
            r'unnamed|probably|possibly|uncertain|believed|either|unconfirmed|suspected|'
            r'mine|torpedo(?:es|ed)?|bomb(?:s|er|ed)?|aircraft|air raid|warship|navy|'
            r'military|naval|gunboat|destroyer|submarine|ammunition|protected site|war grave)\b',
            name + ' ' + clean(desc), re.I,
        ):
            continue
        for role, target, label in references(desc):
            if not re.fullmatch(r"[\w .(),’'-]{3,75}", target):
                continue
            key = base(target)
            if fold(label) != key or not any(p[0] not in skip for p in gaz.get(key, [])):
                continue
            possible[target].append((role, slug, name, day, revision))
    return possible, gaz, skip


def approve(path=HERE / 'town-links.tsv'):
    allowed = {}
    with path.open(encoding='utf8', newline='') as stream:
        for row in csv.DictReader(stream, delimiter='\t'):
            title = row['article']
            if title in allowed:
                raise ValueError('Duplicate title: ' + title)
            allowed[title] = (row['id'], row['town'], row['country'])
    return allowed


def build(caches, pins):
    pool, gaz, occupied = extract(caches, pins)
    by_id = defaultdict(set)
    towns = {}
    for title, (tid, town, country) in approve().items():
        key = base(title)
        if key != fold(town) or not any(p[:3] == (tid, town, country) for p in gaz.get(key, [])):
            raise ValueError('Check official name, spelling and country: ' + title)
        if tid in occupied:
            raise ValueError('Existing reading at ' + tid)
        towns[tid] = (town, country)
        by_id[tid].update(pool.get(title, []))

    # Assign the scarcest municipalities first within each evidence category.
    # At most one per city, one per ship and one per name/date combination.
    chosen, assigned, identities = {}, set(), set()
    for role in ROLE_ORDER:
        for tid in sorted(by_id, key=lambda tid: (len(by_id[tid]), tid)):
            if tid in chosen:
                continue
            for r, slug, name, day, edition in sorted(by_id[tid], key=lambda r: (r[3], r[1])):
                if r != role or slug in assigned or (fold(name), day) in identities:
                    continue
                town, country = towns[tid]
                chosen[tid] = {'town': town, 'country': country, 'role': role, 'slug': slug, 'name': name,
                               'revision': edition, 'date': day}
                assigned.add(slug)
                identities.add((fold(name), day))
                break
    return dict(sorted(chosen.items()))


def main():
    if len(sys.argv) < 3 or sys.argv[3:] not in ([], ['--write'], ['--review']):
        raise SystemExit(__doc__)
    caches = [Path(path) for path in sys.argv[1:3]]
    supplement = caches[1] / 'receipts.json' if '--review' in sys.argv else EXTRA
    extensions = json.loads(supplement.read_text())
    initial = json.loads(BASE.read_text())
    if initial.keys() & extensions.keys():
        raise ValueError('Supplement repeats an existing edition')
    pins = {**initial, **extensions}
    if '--review' in sys.argv:
        pool, gaz, occupied = extract(caches, pins)
        for title, options in sorted(pool.items()):
            candidates = [p for p in gaz[base(title)] if p[0] not in occupied]
            print(title, Counter(r[0] for r in options), candidates)
        return
    links = build(caches, pins)
    encoded = json.dumps(links, ensure_ascii=False, separators=(',', ':')) + '\n'
    if '--write' in sys.argv:
        TARGET.write_text(encoded)
    elif TARGET.read_text() != encoded:
        raise ValueError('Town leads changed. Review crosswalk or receipts and run --write.')
    print(len(links), 'new towns in', len({r['country'] for r in links.values()}), 'countries and territories')
    print('Roles:', dict(Counter(r['role'] for r in links.values())), 'source revisions:', len({r['revision'] for r in links.values()}))


if __name__ == '__main__':
    main()
