"""Follow a dated list row to a shipping paper, never to an incident position.

Offline replay from the repository root, using the town-links receipts and caches.
python3 -B research/coastal/shipping-notices.py "$GEO_LISTS" .staging/town-links-cache [--write]
"""
from datetime import date, datetime
import gzip
import json
import re
import runpy
import sys
from pathlib import Path

source = runpy.run_path("research/coastal/town-links.py")
fold, clean = source["fold"], source["clean"]
FILE = Path("worker/coastal-notices.json")


def notice(html):
    # Only reproduce factual, searchable publication details. Preserve the
    # scan sequence (not necessarily the printed page) or a stable document ID.
    text = clean(html)
    if not re.search(r'\b\d{1,2} [A-Z][a-z]+ [12]\d{3}\b', text):
        return
    scan = re.search(r'href="https?://babel\.hathitrust\.org/cgi/pt\?id=([a-z]+\.\d+);view=1up;seq=(\d+)"', html)
    issue = re.search(r"((?:New )?Lloyd's List) \((\d+[A-Za-z]?(?: \(Supplement\))?)\)[^.]*\. (\d{1,2} [A-Z][a-z]+ [12]\d{3})", text)
    if scan and issue:
        return [f'{issue[1]} · {issue[3]} · no. {issue[2]} · scan {scan[2]}', scan[1], int(scan[2])]
    paper = re.search(r'href="https://link\.gale\.com/apps/doc/([A-Z]{2}\d+)/(TTDA|BNCN)\?', html)
    # Keep an issue and a short article heading even when there is no
    # digital copy. Never invent a page, a link or an archive membership.
    printed = re.search(
        r'"([^"<>]{2,98})"\. ([^."<]{2,88})\. No\. (\d+)\. (?:[\w -]{2,40}\. )?'
        r'(\d{1,2} [A-Z][a-z]+ [12]\d{3})\.(?: (?:col\. [A-Z], )?p\. (\d+)\.)?', text)
    if not printed:
        return
    title, name, number, published, page = printed.groups()
    label = f'{name} · {published} · no. {number}'
    if page:
        label += ' · p. ' + page
    if paper and page:
        # Drop any institutional parameters from the link.
        return [label, paper[1], paper[2]]
    return [f'{label} · “{title}”']


def build(caches):
    pins = {**json.loads(source['BASE'].read_text()), **json.loads(source['EXTRA'].read_text())}
    towns = {**json.loads(source["TARGET"].read_text()), **json.loads(Path('worker/coastal-mentions.json').read_text())}
    accounts = {r['slug']: r for r in towns.values()}
    # Reviewed scans take precedence over a list citation.
    returns = json.loads(Path('worker/coastal-returns.json').read_text())
    article_id = None
    notes = {}
    result = {}
    for slug, identity, article, revision, desc in source['dated_rows'](caches, pins, keep_references=True):
        lead = accounts.get(slug)
        if not lead or slug in returns or revision != lead['revision'] or identity != (fold(lead['name']), lead['date']):
            continue
        # Use only a citation attached to this description in the exact
        # revision. The nearest footnote or another ship that day is unsafe.
        ids = [key for ref in re.findall(r'<sup\b[^>]*>(.*?)</sup>', desc, re.S)
               for key in re.findall(r'href="[^"]*?#(cite_note-[\w.:-]+)"', ref)]
        if not ids:
            continue
        if article != article_id:
            name = article[len(source["WIKI"]):] + '.html.gz'
            page = next(p / name for p in caches if (p / name).is_file())
            text = gzip.decompress(page.read_bytes()).decode()
            article_id = article
            notes = {k: v for k, v in re.findall(r'<li\b[^>]*\bid="(cite_note-[\w.:-]+)"[^>]*>(.*?)</li>', text, re.S)}
        hits = [notice(notes.get(k, '')) for k in ids]
        # Prefer an indexed scan, then an article ID, then a print locator.
        for hit in sorted(filter(None, hits), key=lambda v: (len(v), isinstance(v[-1], int)), reverse=True):
            try:
                published = datetime.strptime(hit[0].split(' · ')[1], '%d %B %Y').date()
            except ValueError:
                continue
            if 0 <= (published - date.fromisoformat(lead['date'])).days <= 366:
                result[slug] = hit
                break
    return dict(sorted(result.items()))


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[3:] not in ([], ['--write']):
        raise SystemExit(__doc__)
    leads = build([Path(p) for p in sys.argv[1:3]])
    encoded = json.dumps(leads, ensure_ascii=False, separators=(',', ':')) + '\n'
    if '--write' in sys.argv:
        FILE.write_text(encoded)
    elif FILE.read_text() != encoded:
        raise ValueError('Archive references changed')
    linked = sum(len(v) == 3 for v in leads.values())
    print(len(leads), 'dated citations,', linked, 'archive links,', len(leads) - linked, 'print only')
