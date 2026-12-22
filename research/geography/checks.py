"""Aggregate checks only. No output positions or cross-source record links."""

import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from contextlib import closing

from boundaries import countries
from common import (
    PUBLIC,
    ROOT,
    Path,
    build,
    catalog,
    check,
    db,
    output_dir,
    read,
    rows,
    save,
    sha,
)


def contains(rings, x, y):
    parity = False
    for ring in rings:
        for (a, b), (c, d) in zip(ring, ring[1:]):
            if (b > y) != (d > y) and x < a + (y - b) * (c - a) / (d - b):
                parity = not parity
    return parity


def controls(world, derived):
    waters = defaultdict(list)
    for name, raw in world.execute("SELECT name,rings FROM waters JOIN gazetteer ON id=place"):
        label = re.sub(r"^(North|South) (Atlantic|Pacific) Ocean$", r"\2 Ocean", name)
        waters[label].append(json.loads(raw))
    proposals = {r["slug"]: r["area"] for r in rows(derived / "wiki.csv.gz") if r["method"] == "water"}
    totals = defaultdict(Counter)
    regions = {r["slug"]: r["region"] for r in rows(PUBLIC / "wiki.csv.gz") if r["slug"] in proposals}
    for r in rows(PUBLIC / "atlas/wiki.csv.gz"):
        label = proposals.get(r["slug"])
        if label:
            center = float(r["west"]) + 0.125, float(r["south"]) + 0.125
            if not waters[label]:
                status = "unavailable"
            elif any(contains(shape, *center) for shape in waters[label]):
                status = "inside"
            else:
                status = "outside / " + (regions[r["slug"]] or "unlabelled")
            totals[label][status] += 1
    return totals


def recife(path):
    expected = "01e9f6a45015d155171eda250fd16734836460ecee2a1dc885b916ecfa1868db"
    check(sha(path) == expected, "Recife edition changed")
    with path.open(encoding="utf-8-sig") as f:
        records = list(csv.DictReader(f, delimiter=";"))
    targets = {build.search(r["nome"]) for r in records}
    names = defaultdict(set)
    for code, file in catalog():
        for r in rows(file):
            key = build.search(r["name"])
            if key in targets:
                names[key].add(r["year"])
    result = Counter(rows=len(records), names=len(targets), same_name=len(names))
    for r in records:
        d = r["data_naufragio"]
        if re.fullmatch(r"\d\d\.\d\d\.\d{4}", d) and build.stamp(*reversed(d.split("."))):
            result["dated"] += 1
            result["same_name_year"] += int(d[-4:] in names[build.search(r["nome"])])
    return dict(result, sha256=expected)


def check_library(library):
    with closing(db(library)) as conn:
        counts = {
            s: dict(records=n, first=y, last=z)
            for s, n, y, z in conn.execute(
                "SELECT source,count(*),min(start),max(end) FROM documents GROUP BY source"
            )
        }
    public = read(PUBLIC / "library.json")
    check(all(counts[r["id"]]["records"] == r["rows"] for r in public["catalog"]), "Archive catalog")
    return dict(
        documents=counts, manifest={k: len(v) for k, v in public.items() if isinstance(v, (list, dict))}
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["main", "library", "recife", "boundaries", "derived"]:
        parser.add_argument(name, type=Path)
    a = parser.parse_args()
    output_dir(a.derived)
    with closing(db(a.main / "World.sqlite")) as world:
        bands = read(PUBLIC / "world/index.json")["charts"]["bands"]
        for b in bands:
            check(sha(ROOT / "public" / b["file"].lstrip("/")) == b["sha256"], "Chart hash")
            check(
                world.execute("SELECT sum(n) FROM chart_cells WHERE band=?", (b["band"],)).fetchone()[0]
                == b["features"],
                "Chart count",
            )
        save(
            a.derived / "checks.json",
            dict(
                cell_context=countries(a.boundaries),
                marine_controls=controls(world, a.derived),
                chart_observations=sum(b["features"] for b in bands),
                library=check_library(a.library),
                recife=recife(a.recife),
            ),
        )
