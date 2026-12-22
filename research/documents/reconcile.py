"""Compare a full build to the previous, independently exported geographic queues."""

import argparse
import csv
import json
from collections import Counter
from pathlib import Path

from indexer import archive_db, check, rows, snapshot

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("index", type=Path)
parser.add_argument("bundle", type=Path)
args = parser.parse_args()
db = archive_db(args.index)
_, withheld, _ = snapshot(args.bundle / "replay")
check(
    not any(db.execute("SELECT 1 FROM subject WHERE slug=?", (s,)).fetchone() for s in withheld),
    "Restricted slug present",
)
expected = Counter()
for file in (args.bundle / "release").glob("*.csv.gz"):
    for r in rows(file):
        expected[r["slug"], file.name.split(".")[0], r["priority"], r["reason"]] += 1
actual = Counter()
for slug, code, priority, reason, info in db.execute("""
    SELECT s.slug,o.collection,o.priority,o.reason,o.info FROM opportunity o
    JOIN subject s ON s.id=o.subject WHERE o.priority IS NOT NULL"""):
    actual[slug, code, priority, reason] += 1
    for alt in json.loads(info).get("alsoQueued", []):
        check(priority <= alt["priority"], "Lower priority won")
        actual[slug, alt["collection"], alt["priority"], alt["reason"]] += 1
check(actual == expected and actual.total() == 225012, "Queue mismatch")
priority = set()
for file in (args.bundle / "priority").glob("*.csv"):
    with file.open(encoding="utf-8-sig", newline="") as f:
        priority.update((r["slug"], r["scan"]) for r in csv.DictReader(f))
pairs = set(
    db.execute("""SELECT s.slug,d.original||'#page='||c.number FROM opportunity o
    JOIN subject s ON o.subject=s.id JOIN citation c ON s.id=c.subject AND c.basis='ocr_candidate'
    JOIN edition e ON e.id=c.edition JOIN document d ON d.id=e.document WHERE o.priority='A'""")
)
check(len(priority) == 877 and priority == pairs, "Changed priority page")
print(f"Matched {actual.total()} observations, {len(pairs)} priority references, {len(withheld)} exclusions")
