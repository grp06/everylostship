"""Optional, bounded Wikimedia discovery. Keep HTML outside Git."""

import argparse
import collections
import csv
import gzip
import hashlib
import json
import re
import subprocess
import time
from pathlib import Path

from common import output_dir

HERE = Path(__file__).resolve().parent
PREFIX = "https://en.wikipedia.org/wiki/List_of_shipwrecks_in_"


def selection():
    counts = collections.Counter()
    with gzip.open(HERE.parents[1] / "public/data/wiki.csv.gz", "rt") as f:
        for r in csv.DictReader(f):
            if len(r["date"]) == 10:
                counts[r["list_url"]] += 1
    for lo, hi, n in [
        (1, 1800, 4),
        (1800, 1820, 17),
        (1820, 1850, 10),
        (1850, 1890, 10),
        (1890, 1914, 12),
        (1914, 1946, 12),
        (1946, 2030, 7),
    ]:
        options = [
            url for url in counts if re.search(r"\d{4}", url) and lo <= int(re.search(r"\d{4}", url)[0]) < hi
        ]
        yield from sorted(options, key=lambda url: (-counts[url], url))[:n]


def filename(folder, url):
    if not url.startswith(PREFIX) or not re.fullmatch(r"[\w%()_-]+", url[len(PREFIX) :]):
        raise ValueError(url)
    return folder / (url[len(PREFIX) :] + ".html.gz")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def download(folder, pins):
    output_dir(folder)
    log = {}
    for url in pins or selection():
        expected = pins.get(url, {})
        if pins and "sha256" not in expected:
            continue
        path = filename(folder, url)
        if path.exists():
            data = gzip.decompress(path.read_bytes())
        else:
            time.sleep(1.5)
            target = (
                "https://en.wikipedia.org/w/index.php?oldid=" + str(expected["revision"])
                if expected.get("revision")
                else url
            )
            proc = subprocess.run(
                [
                    "curl",
                    "--compressed",
                    "--max-time",
                    "28",
                    "--max-filesize",
                    "12000000",
                    "-fsSL",
                    "-A",
                    "EveryLostShipGeoAudit/0.1 (https://everylostship.com/sources; research pilot)",
                    "-w",
                    "%{http_code}",
                    target,
                ],
                capture_output=True,
            )
            data, status = proc.stdout[:-3], proc.stdout[-3:].decode("ascii", "replace")
            if proc.returncode or b"<tr" not in data or b"List of shipwrecks" not in data:
                log[url] = {"http": status, "exit": proc.returncode}
                print(url, status, proc.returncode, flush=True)
                if status in ("429", "403") or pins:
                    break
                continue
            if not pins or digest(data) == expected["sha256"]:
                path.write_bytes(gzip.compress(data, compresslevel=3, mtime=0))
        if pins and digest(data) != expected["sha256"]:
            raise ValueError("Snapshot changed. Supply the matching private cache or run a fresh discovery.")
        revision = re.search(rb'"wgRevisionId":(\d+)', data)
        log[url] = {"sha256": digest(data), "revision": int(revision[1]) if revision else None}
        print(path.stem, log[url]["revision"], flush=True)
    (folder / "sources.json").write_text(json.dumps(log, indent=2) + "\n")
    if pins and {k: v for k, v in pins.items() if "sha256" in v} != log:
        raise ValueError("Incomplete replay")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--replay", type=Path)
    args = parser.parse_args()
    download(args.cache, json.loads(args.replay.read_text()) if args.replay else {})
