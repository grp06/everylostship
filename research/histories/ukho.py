"""Offline adapter. Never serialize the returned dictionaries: note and origin are private."""

import csv
import gzip
import hashlib
import json
import re
import sys
import zipfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from catalog import build

PUBLIC = ROOT / 'public/data'
# Separate parts of a vessel can each have an entry for the same casualty.
# Restrict broad words to annotations. Bow Reidun and HMS Forward are names.
_FRAGMENT = re.compile(
    r'\(.*\b(?:sections?|sect|parts?|stern|bows?|half|aft|after|fore|portion|midships?|'
    r'forward|amidships|hull|fragments?|pieces?|debris|engine room|remains|foreship|'
    r'forepart|afterpart)\b|\b(?:hull fragment|propeller shaft)\b', re.I
)
UNITS = {'gross', 'net', 'displacement', "builders' measurement"}
# Reviewed categories only. Keep the publisher’s broad classes and omit
# armaments and potentially hazardous material. Never publish a partial list.
CARGO = frozenset("""
aircraft
animals (land & sea) and birds
ballast
bauxite
cement
clay products
coal
coke
construction materials
containers
electronics
ferrous elements and ores: unrefined and refined
fertiliser: natural and products
fish
foodstuffs: liquid
foodstuffs: preserved
foodstuffs: solid
general and mixed goods
grain
granular or powdery material
iron ingots
machinery and mechanical parts
metal: concentrate and products
milk
minerals
natural fibres and materials in general: unprocessed and products
non-ferrous elements and ores: unrefined and refined
oil
ore
plastic
portable buildings
railway: stock and construction materials
refuse and waste
rubber
salt
sand
sawdust/wood chips
scrap metal
shellfish and crustaceans
solid fuel
stone
timber
vehicles
water
wine
wood: unprocessed and products
""".strip().splitlines())


def _checked(path, digest):
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f'Unexpected UKHO edition or modified file: {path.name}')


def _extra(path):
    # Same physical lines and category filter as build.ukho, never a fuzzy
    # join on vessel names. Reject a shifted field or a changed row order.
    with zipfile.ZipFile(path) as archive, archive.open('Wrecks.txt') as stream:
        header = stream.readline().decode().strip().split('\t')
        indices = [header.index(k) for k in (
            'wreck_category', 'name', 'cargo', 'tonnage', 'tonnage_type',
            'circumstances_of_loss', 'original_source',
        )]
        for line in stream:
            values = line.decode().rstrip('\r\n').split('\t')
            if len(values) != len(header):
                raise ValueError('Unexpected UKHO field count')
            category, name, cargo, tons, unit, note, origin = (values[i].strip('" ') for i in indices)
            if not category:
                continue
            kinds = cargo.split(',')
            value = int(tons) if unit in UNITS and re.fullmatch('[1-9][0-9]{0,5}', tons) else None
            yield name, {
                'cargo': ', '.join(kinds) if set(kinds) <= CARGO else '',
                'tons': value,
                'unit': unit if value else '',
                'note': note,
                'origin': origin,
            }


def _observations(path):
    for row, (name, fields) in zip(build.ukho(path), _extra(path), strict=True):
        if name != row['name']:
            raise ValueError('UKHO line mismatch')
        yield dict(row, fields=fields)


def _public(folder, index_key, digest_key):
    index = json.loads((folder / 'index.json').read_text())
    info = next(item for item in index[index_key] if item['id'] == 'ukho')
    path = folder / 'ukho.csv.gz'
    _checked(path, info[digest_key])
    with gzip.open(path, 'rt', encoding='utf-8-sig', newline='') as stream:
        return list(csv.DictReader(stream))


def _prefer(r):
    # Never stitch fields across catalog rows. Retain a single source row
    # with more useful clues, preferring a typed tonnage to a long note.
    return (sum(bool(r[k]) for k in ('tons', 'cargo', 'kind', 'flag', 'note')),
            bool(r['tons']), bool(r['cargo']), len(r['note']))


def rows(path):
    """Yield unique mapped catalog observations for private local analysis only."""
    path = Path(path)
    config = ROOT / 'catalog'
    source = json.loads((config / 'manifest.json').read_text())['ukho']
    _checked(path, source['sha256'])
    features = json.loads((config / 'features.json').read_text())
    redirects = json.loads((config / 'redirects.json').read_text())
    public = _public(PUBLIC, 'files', 'sha256')
    atlas = _public(PUBLIC / 'atlas', 'sources', 'mapSha256')
    slug_counts = Counter(r['slug'] for r in public)
    mapped = Counter((r['slug'], r['name'], r['year'], r['type']) for r in atlas)
    observations = {}

    def capture(slug, row, src):
        slug = redirects.get(slug, slug)
        if row.get('_point'):
            mapped[slug, src['name'], src.get('date', '')[:4], src.get('type', '')] -= 1
        if slug_counts[slug] == 1:
            if slug in observations:
                raise ValueError('Unexpected UKHO duplicate')
            observations[slug] = src, bool(row.get('_point')), row['fields']

    counts = {'ukho': Counter()}
    for _ in build.generate(_observations(path), features, counts, {}, capture):
        pass
    if (any(mapped.values()) or counts['ukho']['seen'] != source['total']
            or counts['ukho']['accepted'] != len(public)):
        raise ValueError('UKHO atlas or catalog coverage changed')

    def identity(r):
        return tuple(r[k] for k in ('name', 'date', 'type', 'region', 'flag'))

    keys = Counter(map(identity, public))
    selected = {}
    for r in public:
        slug = r['slug']
        if slug_counts[slug] != 1:
            continue
        src, located, fields = observations.pop(slug)
        if any(src.get(k, '') != r[k] for k in ('name', 'date', 'type', 'flag', 'status')):
            raise ValueError('UKHO fields differ from public catalog')
        if not located or keys[identity(r)] != 1:
            continue
        if 'uncertain name' in r['status'] or 'existence doubtful' in r['status']:
            continue
        if _FRAGMENT.search(r['name']):
            continue
        normalized = build.search(re.sub(r'\([^)]*\)', '', r['name'])).replace(' ', '')
        if not normalized:
            continue
        key = (normalized, r['date'])
        item = dict(slug=slug, name=r['name'], date=r['date'], kind=r['type'],
                    flag=r['flag'], status=r['status'], region=r['region'], **fields)
        if key not in selected or _prefer(item) > _prefer(selected[key]):
            selected[key] = item
    if observations:
        raise ValueError('Unmatched UKHO observations')
    yield from sorted(selected.values(), key=lambda r: r['slug'])
