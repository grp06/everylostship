"""Render a single cited casualty page from a pinned local volume to stdout."""
import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

VOLUMES = json.loads(Path(__file__).with_name('volumes.json').read_text())


def page(folder, citation):
    hit = re.fullmatch(r'https://archive\.org/download/HECCR1890/([0-9]{4})\.pdf#page=([1-9][0-9]{0,2})', citation)
    if not hit or hit[1] not in VOLUMES or int(hit[2]) > VOLUMES[hit[1]]['pages']:
        raise ValueError('Use the exact casualty PDF page link from a lookup')
    year, number = hit.groups()
    pdf = (folder / (year + '.pdf')).read_bytes()
    if hashlib.sha256(pdf).hexdigest() != VOLUMES[year]['sha256']:
        raise ValueError('Volume checksum mismatch')
    # Render only the verified bytes, never an arbitrary URL or file from a tool call.
    png = subprocess.run(
        ['pdftoppm', '-f', number, '-l', number, '-singlefile', '-scale-to', '1900', '-png', '-'],
        input=pdf, stdout=subprocess.PIPE, timeout=25, check=True,
    ).stdout
    if not png.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError('No page rendered')
    return png


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources', type=Path)
    parser.add_argument('citation')
    args = parser.parse_args()
    if sys.stdout.isatty():
        parser.error('Redirect stdout to a private PNG file')
    sys.stdout.buffer.write(page(args.sources, args.citation))
