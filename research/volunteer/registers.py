"""Build the licensed sailing-register excerpts from pinned archive JPEGs."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import sqlite3
import subprocess
import time

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
VOLUME = 'HECROS1906SV'
BOOK = f'https://archive.org/details/{VOLUME}'
LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/'


def source(cache, leaf, digest, fetch):
    path = cache / f'reg-{leaf}.jpg'
    if fetch and not path.exists():
        url = f'https://archive.org/download/{VOLUME}/ROS1906SV/page/n{leaf}.jpg'
        data = subprocess.check_output([
            'curl', '-fsSL', '--proto', '=https', '--proto-redir', '=https',
            '--max-time', '75', '--max-filesize', '5000000', url,
        ])
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f'Archive changed at {url}. Recheck the scan before using it.')
        path.write_bytes(data)
        time.sleep(1)
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f'Different scan at {path}')
    return Image.open(io.BytesIO(data), formats=['JPEG'])


def excerpt(page, field, x, header, baseline, offset):
    # Locations use a 1200-high reference image. Preserve the original pixels
    # until WebP encoding. White space separates nonadjacent strips of print.
    scale = page.height / 1200
    columns = {
        'number': [(-40, 202)],
        'tons': [(-3, 259)],
        'year': [(-3, 202), (368, 532)],
    }[field]
    gap = round(6 * scale)
    strips = []
    for start, end in columns:
        left, right = (round((x + point) * scale) for point in (start, end))
        def section(top, bottom, dx=0):
            shift = round(dx * scale)
            return page.crop((left + shift, round(top * scale), right + shift, round(bottom * scale)))
        head = section(header - 5, header + 94)
        row = section(baseline - 7, baseline + 18, offset)
        strips.append((head, row))
    height = head.height + gap + row.height
    width = sum(h.width for h, _ in strips) + gap * (len(strips) - 1)
    view = Image.new('RGB', (width, height), '#faf7ee')
    cursor = 0
    for heading, line in strips:
        view.paste(heading, (cursor, 0))
        view.paste(line, (cursor, heading.height + gap))
        cursor += heading.width + gap
    return view, round(1000 * (head.height + gap + 8 * scale) / height)


def build(cache, fetch, index, output):
    manifest = json.loads(Path(__file__).with_suffix('.json').read_text())
    library = json.loads((ROOT / 'public/data/library.json').read_text())
    book = next(v for v in library['registers'] if v['url'] == BOOK)
    if book['license'] != LICENSE:
        raise ValueError('Recheck the source license')
    db = sqlite3.connect(index.resolve().as_uri() + '?mode=ro', uri=True)
    directory = output / 'public/volunteer/registers'
    directory.mkdir(parents=True, exist_ok=True)
    records = []
    for slug, (leaf, kind, x, top, y, dx) in manifest['rows'].items():
        # Keep only the catalog's exact candidate and physical leaf. A match
        # is a reason to read this page, never a confirmed casualty identity.
        match = db.execute("""
            SELECT s.name FROM subject s JOIN citation c ON c.subject=s.id
            JOIN edition e ON c.edition=e.id JOIN document d ON e.document=d.id
            JOIN leaf l ON l.edition=e.id AND l.number=c.number
            WHERE s.slug=? AND c.number=? AND d.original=? AND e.rights=?
              AND c.basis='register_candidate' AND l.system='ia-leaf'
        """, (slug, leaf, BOOK, LICENSE)).fetchall()
        if len(match) != 1:
            raise ValueError(f'Missing or ambiguous candidate for {slug}')
        with source(cache, leaf, manifest['sha256'][str(leaf)], fetch) as page:
            pic, row = excerpt(page, kind, x, top, y, dx)
        key = 'reg-' + slug
        name = key + '.webp'
        pic.save(directory / name, quality=89, method=6)
        records.append(dict(id=key, slug=slug, vessel=match[0][0], year=book['years'][-1],
                            kind=kind, source='register', volume=VOLUME, page=leaf,
                            row=row, image='/volunteer/registers/' + name))
    db.close()
    tasks = output / 'worker/volunteer/registers.json'
    tasks.parent.mkdir(parents=True, exist_ok=True)
    tasks.write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n')
    print(f'{len(records)} excerpts from {len(manifest["sha256"])} leaves')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    parser.add_argument('--fetch', action='store_true', help='Download missing originals from Internet Archive')
    parser.add_argument('--index', type=Path, default=ROOT / 'index.sqlite')
    parser.add_argument('--output', type=Path, default=ROOT)
    args = parser.parse_args()
    if args.fetch:
        args.cache.mkdir(parents=True, exist_ok=True)
    build(args.cache, args.fetch, args.index, args.output)
