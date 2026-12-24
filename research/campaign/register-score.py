"""Blind transcription score. Requires local material, not a live service.

Independent of the application reader and its normalization functions.
Read original museum cells without access to any location column.
"""

import argparse
import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LABELS = {
    "grounding": {"Stranded", "Grounded", "Ashore", "Grounding", "Went ashore"},
    "sinking": {"Foundered", "Sank", "Sunk"},
    "collision": {"Collision", "Collided"},
    "capsizing": {"Capsized"},
    "abandonment": {"Abandoned"},
    "fire": {"Burnt", "Burned", "Fire"},
}
PRIOR = {0, 1, 2, 3, 4, 7, 14, 20, 46, 68}
READER = "ce077453d3156260ae0465cde5f547b48040e19d26c6d1ec3c3d43324b4aff1e"


def sha(b):
    return hashlib.sha256(b).hexdigest()


def require(condition, what):
    if not condition:
        raise ValueError(what)


def decode(path):
    pinned = json.loads((ROOT / "catalog/manifest.json").read_text())["ns"]
    require(sha(path.read_bytes()) == pinned["sha256"], "Unexpected raw source")
    by_name = defaultdict(set)
    answers = {}
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for n, r in enumerate(csv.DictReader(handle), 1):
            label = r["Vessel Name"].strip().replace("`", "'")
            title = re.sub(r"\s+-\s*[0-9]{0,4}\Z", "", label).strip()
            try:
                d = date.fromisoformat(r["Date of Wreck"])
            except ValueError:
                continue
            if (d.month, d.day) == (1, 1):
                continue
            code = next((t for t, terms in LABELS.items() if r["Event"] in terms), None)
            by_name[title, d.year].add(n)
            answers[n] = (title, d.isoformat(), r["Event"], r["Vessel Type"], code)
    return answers, by_name


def measure(packets, source, write=False):
    require(
        sha((HERE / "registers.py").read_bytes()) == READER, "Reader version changed"
    )
    keys = json.loads((HERE / "fixed.json").read_text())["museum"]
    require(len(keys) == len(set(keys)) == 70, "Cohort drift")
    originals, aliases = decode(source)
    projection = json.loads((ROOT / "worker/campaign-tables.json").read_text())[
        "records"
    ]
    results = []
    for idx, key in enumerate(keys):
        raw = (packets / f"register-{idx}.sealed").read_bytes()
        p = json.loads(raw)
        typed = json.loads((packets / f"printed-ref-{idx}.typed").read_text())
        require(
            sha(raw) == typed["digest"]
            and re.fullmatch("[a-f0-9]{64}", typed["publicTask"]),
            "Unbound packet",
        )
        label = typed["reference"]
        subject, day, term, craft, event = originals[p["row"]]
        candidates = aliases[subject, int(day[:4])]
        require(
            p["row"] in candidates
            and (subject, day, term, craft)
            == (p["name"], p["date"], p["field"], p["craft"] or ""),
            f"Wrong transcription at index {idx}",
        )
        row = projection.get(key)
        literal = bool(
            row
            and row[0] == "ns"
            and row[2:5] == [p["row"], subject, day]
            and (row[5] is None or row[5] == term)
        )
        checked = (
            label["subject"] == subject
            and not label["generic"]
            and label["day"] == day
            and label["stage"] == event
            and event is not None
        )
        supported = bool(row and row[6])
        correct = bool(checked and literal and row[6] == event)
        results.append(
            {
                "index": idx,
                "key": key,
                "prior": idx in PRIOR,
                "repeat": len(candidates) > 1,
                "literal": literal,
                "register": event,
                "reader": label["stage"],
                "readerDay": label["day"] == day,
                "subject": label["subject"] == subject,
                "specific": not label["generic"],
                "reference": checked,
                "claim": row and row[6],
                "proposed": supported,
                "paired": correct,
                "broad": bool(row and row[7]),
                "packet": sha(raw),
                "task": typed["publicTask"],
            }
        )
    for cohort, rows in (
        ("all", results),
        ("first", [r for r in results if not r["prior"]]),
        ("earlier", [r for r in results if r["prior"]]),
    ):
        total = Counter()
        for row in rows:
            total.update([k for k, v in row.items() if v is True and k != "index"])
        print(cohort, len(rows), dict(total))
    print("stage counts", Counter(r["claim"] for r in results))
    print(
        "misses",
        [
            (r["index"], r["register"], r["reader"], r["readerDay"], r["specific"])
            for r in results
            if r["proposed"] and not r["paired"]
        ],
    )
    dest = HERE / "museum-readings.json"
    if write:
        with dest.open("x") as h:
            h.write(json.dumps(results, ensure_ascii=False, indent=2) + "\n")
    else:
        require(results == json.loads(dest.read_text()), "Reference result changed")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("packets", type=Path)
    ap.add_argument("original", type=Path)
    ap.add_argument("--record", action="store_true")
    args = ap.parse_args()
    measure(args.packets, args.original, args.record)
