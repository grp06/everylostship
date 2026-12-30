"""Optional, sequential extension to the pinned dated list sample. No redirects
to other services, no raw HTML in git. Use Python 3 with -B from project root.
    python3 -B research/coastal/town-links-fetch.py .staging/town-links-cache 322 835
Observed revision and digest live next to the raw input until build/review.
"""
from collections import Counter, defaultdict
import csv
import gzip
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import time

sys.path.insert(0, 'research/geography')
from narrative import parse

PREFIX = 'https://en.wikipedia.org/wiki/List_of_shipwrecks_in_'


def sample():
    original = json.loads(Path('research/geography/manifests/lists.json').read_text())
    with gzip.open('public/data/wiki.csv.gz', 'rt') as stream:
        counts = Counter(r['list_url'] for r in csv.DictReader(stream) if len(r['date']) == 10)
    decades = defaultdict(list)
    for url in sorted(counts, key=lambda url: (-counts[url], url)):
        if url in original or not url.startswith(PREFIX) or counts[url] < 50:
            continue
        title = url[len(PREFIX):]
        if not re.fullmatch(r'(?:[A-Za-z]+_)?[12]\d{3}', title):
            continue
        decades[int(title[-4:]) // 10].append(url)
    # Balance volume and time period without looking at geographic outcomes.

    def rank():
        for decade, articles in decades.items():
            for i, article in enumerate(articles):
                yield ((i + 1) / counts[article], decade, article)

    return [url for _, _, url in sorted(rank())]


def download(cache, count, seconds):
    if Path('.staging').resolve() not in cache.resolve().parents:
        raise ValueError('Use an ignored .staging subdirectory')
    cache.mkdir(parents=True, exist_ok=True)
    receipt = cache / 'receipts.json'
    completed = json.loads(receipt.read_text()) if receipt.exists() else {}
    deadline = time.monotonic() + min(seconds, 895)
    for url in sample()[:count]:
        if url in completed:
            continue
        left = int(deadline - time.monotonic()) - 2
        if left < 5:
            break
        time.sleep(1.7)
        proc = subprocess.run([
            'curl', '--compressed', '--max-time', str(min(25, left)), '--max-filesize', '12000000',
            '-fsS', '-A', 'EveryLostShipCoastal/1.0 (https://everylostship.com/sources; research pilot)',
            '-w', '%{http_code}', url,
        ], capture_output=True)
        body, status = proc.stdout[:-3], proc.stdout[-3:].decode('ascii', 'replace')
        if status in ('429', '403', '401', '503'):
            print('Stop', status, flush=True)
            return
        if proc.returncode or status != '200':
            print('Skip', status, proc.returncode, url, flush=True)
            continue
        rev = re.search(rb'"wgRevisionId":(\d{8,12})', body)
        title = url[len(PREFIX):]
        if not rev or (b'List of shipwrecks in ' + title.replace('_', ' ').encode()) not in body:
            print('No revision or title', url, flush=True)
            continue
        if not next(parse(body.decode()), None):
            print('No dated rows', url, flush=True)
            continue
        (cache / (title + '.html.gz')).write_bytes(gzip.compress(body, compresslevel=3, mtime=0))
        completed[url] = {'revision': int(rev[1]), 'sha256': hashlib.sha256(body).hexdigest()}
        receipt.write_text(json.dumps(completed, indent=2) + '\n')
        print(len(completed), title, rev[1].decode(), flush=True)


if __name__ == '__main__':
    download(Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]))
