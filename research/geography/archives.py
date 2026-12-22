"""Offline reading leads only. Never attach a location from a name match."""

import argparse
import csv
import gzip
import json
import re
from collections import Counter, defaultdict

from common import (
    ROOT,
    Path,
    build,
    catalog,
    check,
    output_dir,
    read,
    rows,
    save,
    sha,
    writer,
)


def key(row):
    return row["year"], build.search(row["name"])


def names(cell):
    """Allow marginal numbers and OCR initials. Reject a prefix like Avanti in Avanti Savoia."""
    words = re.findall("[a-z0-9]+", cell.lower())
    for i in range(min(len(words), 4)):
        if any(w.isalpha() and len(w) > 1 for w in words[:i]):
            break
        for n in range(1, min(4, len(words) - i) + 1):
            if i + n == len(words) or words[i + n][0].isdigit():
                yield " ".join(words[i : i + n])


def lookup(index, wanted):
    volumes = read(ROOT / "research/archive/volumes.json")
    with gzip.open(index) as f:
        data = json.load(f)["data"]
    hits = defaultdict(set)
    check({v["year"] for v in data} == set(volumes), "Volume list")
    for v in data:
        y = v["year"]
        check(v["sha256"] == volumes[y]["sha256"] and len(v["pages"]) == volumes[y]["pages"], y)
        for page, p in enumerate(v["pages"], 1):
            if p["directory"]:
                continue
            for line in [cell for row in p["rows"] for cell in row] + p.get("alternate", []):
                for name in names(line):
                    if (y, name) in wanted:
                        hits[y, name].add(page)
    return {
        k: f"https://archive.org/download/HECCR1890/{k[0]}.pdf#page={min(pages)}"
        for k, pages in hits.items()
        if len(pages) == 1
    }


def run(index, mapped, out):
    output_dir(out)
    blocked = {
        r["slug"] for c in ("wa", "sa") for r in rows(out / (c + ".csv.gz")) if r["reason"] == "withheld"
    }
    c = Counter(key(r) for _, path in catalog() for r in rows(path))
    unique = {k for k, n in c.items() if n == 1 and len(k[1]) >= 6 and k[0]}
    archive = lookup(index, unique)
    check(
        sha(mapped) == "4e0e2c6fdb965000831026fb69ea671dc67e9c5233e17ecdd8183ba0d10c55a4",
        "Supplement changed",
    )
    with mapped.open(encoding="utf-8-sig") as f:
        matches = Counter(
            key(r)
            for r in csv.DictReader(f)
            if r["year_method"].startswith(("AWOIS:", "Wikidata: date of the shipwrecking"))
        )
    counts = Counter()
    mapped_slugs = {r["slug"] for p in (ROOT / "public/data/atlas").glob("*.csv.gz") for r in rows(p)}
    with writer(out / "leads.csv.gz", ["slug", "scan"]) as w:
        for code, path in catalog():
            for r in rows(path):
                k = key(r)
                if k in unique and matches[k] == 1:
                    counts[code + ("_located" if r["slug"] in mapped_slugs else "_gap")] += 1
                if k in archive and r["slug"] not in mapped_slugs and r["slug"] not in blocked:
                    w.writerow(dict(slug=r["slug"], scan=archive[k]))
    save(
        out / "archive.json", dict(ocr=sha(index), supplement=sha(mapped), supplement_unique_name_year=counts)
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["index", "mapped", "out"]:
        parser.add_argument(name, type=Path)
    run(**vars(parser.parse_args()))
