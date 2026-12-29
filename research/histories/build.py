"""Derive the position-free public supplement from the pinned local snapshot."""
import json
import re
import sqlite3
import subprocess
import sys
from collections import Counter
from pathlib import Path

from . import events, returns, ukho, voyage

HERE = Path(__file__).resolve().parent
OUTPUT = ukho.ROOT / 'public/histories'
COMMERCIAL = re.compile(r'^(steam ship|motor vessel|sailing vessel|barque|brig|schooner|cargo ship|merchant ship|tanker|trawler|fishing vessel|steamship)$', re.I)


def profile(row, scan, lead):
    year = int(row['date'][:4] or 0)
    facts = events.extract(row['note'])
    if facts.get('built', 0) > (year or 2026):
        del facts['built']
    if row['tons'] and (row['unit'] != 'displacement' or row['tons'] <= 110000):
        facts['tonnage'] = f"{row['tons']} {row['unit']}"
    if row['cargo']:
        facts['cargo'] = row['cargo']
    if 0 < year < 1970:
        passage = voyage.extract(row['note'])
        if not COMMERCIAL.fullmatch(row['kind']):
            passage.pop('route', None)
        facts.update(passage)
    if not (facts or lead):
        return
    data = {k: row[k] for k in ('name', 'date', 'kind', 'region')}
    data['facts'] = facts
    if scan:
        data['scan'] = dict(year=scan['year'], page=scan['page'])
        if scan['day'] and len(row['date']) == 10 and row['date'][5:] != scan['day']:
            data['scan']['checkDate'] = True
    if lead:
        data['lead'] = lead
    return data


def build(path):
    scans = returns.load()
    leads = json.loads((HERE / 'leads.json').read_text())
    with sqlite3.connect('file:index.sqlite?mode=ro', uri=True) as db:
        subjects = {s: (n, y) for s, n, y in db.execute(
            "SELECT slug,name,year FROM subject WHERE kind='catalog'")}
    shards = {f'{i:02x}': {} for i in range(256)}
    for row in ukho.rows(path):
        slug = row['slug']
        data = profile(row, scans.get(slug), leads.get(slug))
        if not data or not re.fullmatch(r'[a-z0-9-]+-[a-f0-9]{12}', slug):
            continue
        if subjects.get(slug) != (row['name'], int(row['date'][:4] or 0) or None):
            # Mixed-source records can have a different display name or date.
            continue
        shards[slug[-2:]][slug] = data
    if unmatched := leads.keys() - set().union(*shards.values()):
        raise ValueError(f'Unmatched leads: {unmatched}')
    print(Counter(k for shard in shards.values() for p in shard.values() for k in p['facts']))
    (OUTPUT / 'data').mkdir(parents=True, exist_ok=True)
    for key, shard in shards.items():
        (OUTPUT / 'data' / (key + '.json')).write_text(json.dumps(
            shard, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n')
    subprocess.run(['node', HERE / 'index.mjs'], check=True)


if __name__ == '__main__':
    build(sys.argv[1])
