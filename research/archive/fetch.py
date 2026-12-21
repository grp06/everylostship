"""Resume a private build from publisher downloads. No credentials required."""
import argparse
import hashlib
import json
import os
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

from library import FEEDS, HERE, ROOT, register_paths


def downloads(root, include_register):
    sources = root / 'sources'
    for year, info in json.loads((HERE / 'volumes.json').read_text()).items():
        for suffix, digest in zip(('.pdf', '_hocr_searchtext.txt.gz', '_hocr_pageindex.json.gz'),
                                  [info['sha256'], *info['ocr']], strict=True):
            name = year + suffix
            yield sources / name, 'https://archive.org/download/HECCR1890/' + name, digest
    for name, url in FEEDS.items():
        yield sources / name, url, None
    if include_register:
        for key, volume in json.loads((HERE / 'registers.json').read_text()).items():
            paths = register_paths(root / 'register', key, volume)
            for path, (name, digest) in zip(paths, volume['files'], strict=True):
                yield path, 'https://archive.org/download/' + quote(key) + '/' + quote(name), digest


def fetch(job):
    path, url, digest = job
    if path.exists():
        if digest and hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f'Existing file differs from manifest: {path}')
        return
    path.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        part = Path(tmp.name)
    try:
        subprocess.run(['curl', '-fsSL', '--proto', '=https', '--proto-redir', '=https',
                        '--max-time', '180', '--retry', '2', '--retry-delay', '60',
                        '--max-filesize', '64000000', '-o', str(part), url], check=True)
        if digest and hashlib.sha256(part.read_bytes()).hexdigest() != digest:
            raise ValueError(f'Publisher file changed: {url}')
        os.replace(part, path)
        time.sleep(0.5)
    finally:
        part.unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--register', action='store_true', help='also download register OCR')
    args = parser.parse_args()
    if args.folder.resolve().is_relative_to(ROOT):
        parser.error('Use a private folder outside the checkout')
    with ThreadPoolExecutor(max_workers=3) as pool:
        for n, _ in enumerate(pool.map(fetch, downloads(args.folder, args.register)), 1):
            if n % 25 == 0:
                print(f'{n} files verified or cached', flush=True)
    print('Downloads complete')
