"""Rebuild the public, field-limited register projection from the licensed pinned files.

Run with python3 -B. Locations pass into an in-memory classifier only.
Do not include any raw files, site identifiers or extended notes in a release.
"""

import argparse
import collections
import csv
import gzip
import hashlib
import json
import re
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT))
from catalog import build, export, extra

MANIFEST = json.loads((ROOT / "catalog/manifest.json").read_text())
TABLES = {
    "ns": ("Vessel Name", "Date of Wreck", "Event", "Vessel Type", "Location of wreck"),
    "ie": ("Wreck Name", "Date of Loss", "Classification", "Place of Loss"),
}
POOL = """SELECT s.name, s.slug, s.date, s.year, s.status, s.craft, s.cause,
       o.key, c.locator, d.collection, e.id edition, e.digest, e.version
       FROM subject s JOIN citation c ON s.id=c.subject JOIN edition e ON c.edition=e.id
       JOIN document d ON d.id=e.document JOIN opportunity o ON s.id=o.subject
       WHERE c.basis='catalog' AND d.collection IN ('ns','ie') AND o.priority='A'
       ORDER BY o.key"""


def check(v, msg):
    if not v:
        raise ValueError(msg)


def joined(folder):
    """Recreate row identities, count repeats and fail closed on edition or subject drift."""
    extras = folder / "extras"
    paths = {"ie": folder / "catalog-review/ie", "ns": extras / "ns.csv"}
    for c, path in paths.items():
        check(hashlib.sha256(path.read_bytes()).hexdigest() == MANIFEST[c]["sha256"], c)
    references = collections.defaultdict(list)
    with paths["ns"].open(encoding="utf-8-sig", newline="") as f:
        for n, row in enumerate(csv.DictReader(f), 1):
            key = "|".join(row[v] for v in TABLES["ns"][:4])
            h = hashlib.sha256(("ns:" + key).encode()).hexdigest()[:24]
            references[h].append((n, row[TABLES["ns"][-1]]))
    observed = collections.Counter()
    ids = collections.defaultdict(list)
    compressed = {}
    for c in paths:
        page = ROOT / "public/data" / (c + ".csv.gz")
        compressed[c] = hashlib.sha256(page.read_bytes()).hexdigest()
        with gzip.open(page, "rt", encoding="utf-8", newline="") as f:
            for i, row in enumerate(csv.DictReader(f), 1):
                observed[c, row["slug"], row["name"], row["date"]] += 1
                ids[c, row["slug"]].append(i)
    redirects = json.loads((ROOT / "catalog/redirects.json").read_text())
    fields = collections.defaultdict(list)

    def note(slug, raw, src):
        c = src["id"]
        slug = redirects.get(slug, slug)
        observed[c, slug, export.cell(src["name"]), src.get("date", "")] -= 1
        if not raw.get("_point"):
            fields[slug].append((src, raw["_ref"]))

    def records():
        with paths["ie"].open(encoding="utf-8-sig", newline="") as f:
            for n, (r, text) in enumerate(
                zip(build.irish(paths["ie"]), csv.DictReader(f), strict=True), 1
            ):
                # Mark incident role privately. Do not echo text or recover site values.
                yield dict(r, _ref=[(n, text["Place of Loss"])])
        for r in extra.extra(extras):
            if r["source"] == "ns":
                check(references[r["key"]], "Untraceable museum key")
                yield dict(r, _ref=references[r["key"]])

    features = json.loads((ROOT / "catalog/features.json").read_text())
    for _ in build.generate(
        records(), features, collections.defaultdict(collections.Counter), {}, note
    ):
        pass
    check(not any(observed.values()), "Public identity drift")
    with sqlite3.connect(f"file:{ROOT}/index.sqlite?immutable=1", uri=True) as db:
        db.row_factory = sqlite3.Row
        pool = list(db.execute(POOL))
    check(len(pool) == len({r["key"] for r in pool}) == 315, "Unexpected first wave")
    for case in pool:
        slug = case["slug"]
        hits = fields.get(slug, [])
        check(len(hits) == 1, "Repeated public subject")
        src, links = hits[0]
        c = case["collection"]
        check(
            src["id"] == c and case["version"] == MANIFEST[c]["edition"],
            "Wrong regional edition",
        )
        check(
            src.get("date", "") == case["date"]
            and export.cell(src["name"]) == case["name"],
            "Identity changed",
        )
        check(
            src.get("cause") == case["cause"] and src.get("type") == case["craft"],
            "Publication change",
        )
        check(case["digest"] == compressed[c], "Unpinned public edition")
        check(
            len(ids[c, slug]) == 1 and case["locator"] == "row-" + str(ids[c, slug][0]),
            "Public reference row changed",
        )
        yield dict(case), links


def is_day(d):
    return bool(d and len(d) == 10)


def public_input(case, links):
    """A public, non-locating input for a reader. Do not include a draft answer."""
    return {
        "collection": case["collection"],
        "edition": case["edition"],
        "name": case["name"],
        "date": case["date"],
        "field": case["cause"],
        "craft": case["craft"],
        "row": links[0][0] if len(links) == 1 else None,
    }


# Only closed-vocabulary labels leave the reader. A museum's jurisdiction,
# a port on an itinerary and a county guess have no value here.
NS = {
    "Nova Scotia",
    "New Brunswick",
    "Newfoundland",
    "Labrador Sea",
    "Gulf of St Lawrence",
    "Bay of Fundy",
    "Prince Edward Island",
    "North Atlantic",
    "Irish Sea",
    "English Channel",
    "Gulf of Mexico",
    "Labrador",
    "Atlantic Ocean",
    "South Atlantic",
    "Quebec",
    "British Columbia",
}
IE = {
    "Wexford",
    "Cork",
    "Kerry",
    "Donegal",
    "Galway",
    "Waterford",
    "Mayo",
    "Clare",
    "Wicklow",
    "Louth",
    "Down",
    "Antrim",
}
UNSAFE = re.compile(
    r"[^a-zA-Z ,.'()-]|\b(?:voyage|from|bound|passage|return|route|sailing|between|to|or|possibly|"
    r"probably|presumed|believed|reported|not|unclear|confirmed|approx(?:imate|imately)?|formerly|"
    r"uncertain|via|could|last|depart\w*|rescue|recovery|towed|registered|destin\w*|towards|"
    r"leave|left|port of|home|named|likely|cargo|might|claimed|alleged|departure|reported|unknown)\b",
    re.IGNORECASE,
)
TERMS = {
    "Stranded": "grounding",
    "Grounded": "grounding",
    "Ashore": "grounding",
    "Foundered": "sinking",
    "Sank": "sinking",
    "Collision": "collision",
    "Abandoned": "abandonment",
    "Burnt": "fire",
    "Capsized": "capsizing",
}


def broad(c, text):
    s = " ".join(text.split())
    if not s or len(s) > 110 or UNSAFE.search(s) or s.count("(") != s.count(")"):
        return
    if re.search(
        r"\b(?:allegedly|rather|wrong|error|disputed|correction|unless|if|later|during|believe|dubious|either|believed|possibly|exported|doubt|noted|as per|and|elsewhere)\b",
        s,
        re.IGNORECASE,
    ):
        return
    if c == "ie":
        hit = re.search(r"(?:, |^| \()Co(?:unty)?\.? ([A-Z][a-z]{3,12})[.)]?$", s)
        if (
            hit
            and hit[1] in IE
            and len(re.findall(r"\bCo(?:unty)?\.?\s", s, re.IGNORECASE)) == 1
        ):
            return "County " + hit[1]
        if s.rstrip(".") in (
            "Irish Sea",
            "Celtic Sea",
            "North Atlantic",
            "Atlantic Ocean",
            "English Channel",
        ):
            return s.rstrip(".")
    if c == "ns":
        last = (
            s.replace("Gulf of St. Lawrence", "Gulf of St Lawrence")
            .rstrip(".")
            .split(", ")[-1]
        )
        if last not in NS or re.search(
            r"\b(?:east|west|north|south|round|off|near|between|distance|toward|across)\b",
            s[: -len(last)],
            re.IGNORECASE,
        ):
            return
        references = {v for v in NS if v in s}
        if len(references) == 1:
            return last


def derive(case, links):
    if case.get("status") or len(links) != 1 or not is_day(case["date"]):
        return
    c = case["collection"]
    day = case["date"]
    check(day[0:4] == str(case["year"]), "Dates changed")
    if day[5:7] == "00" or day[-2:] == "00":
        return
    if (c == "ns" and day.endswith("-01-01")) or len(case["name"]) < 3:
        return
    row, clue = links[0]
    item = public_input(case, links)
    code = TERMS.get(item["field"]) if c == "ns" else None
    area = broad(c, clue)
    entry = [
        c,
        int(case["locator"][4:]),
        row,
        case["name"],
        day,
        item["field"] if code else None,
        code,
        area,
    ]
    return entry


def project(pool):
    observations = {r["key"]: derive(r, refs) for r, refs in pool}
    abbreviated = {k: v for k, v in observations.items() if v}
    headers = {}
    for r, refs in pool:
        c = r["collection"]
        manifest = MANIFEST[c]
        typed = {
            "version": r["version"],
            "edition": r["edition"],
            "sha256": r["digest"],
            "rawSha256": manifest["sha256"],
            "url": manifest["url"],
            "name": manifest["title"],
            "licence": manifest["licenseUrl"],
            "credit": manifest["credit"],
            "locator": TABLES[c][-1],
        }
        check(headers.setdefault(c, typed) == typed, "Mixed editions")
    return {"version": 1, "publications": headers, "records": abbreviated}


def stats(projection, cohort):
    out = collections.Counter()
    for key in cohort:
        row = projection["records"].get(key)
        if row:
            out["matched"] += 1
            out["typed"] += bool(row[6])
            out["coarse"] += bool(row[7])
            out["typed and coarse"] += bool(row[7] and row[6])
    return dict(out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_dir", type=Path)
    parser.add_argument("--packets", type=Path, help="Private blind reading output")
    parser.add_argument(
        "--emit",
        action="store_true",
        help="Write the projection after decoding the sealed sample",
    )
    parser.add_argument(
        "--audit", action="store_true", help="Check the complete transfer file"
    )
    args = parser.parse_args()
    pool = list(joined(args.source_dir))
    print(
        collections.Counter(
            (r["collection"], is_day(r["date"]), len(links)) for r, links in pool
        )
    )

    if args.packets:
        base = args.packets.resolve()
        check(
            not base.is_relative_to(ROOT) and base.is_dir(),
            "Private packets belong outside the checkout",
        )
        museum = json.loads((HERE / "fixed.json").read_text())["museum"]
        pinned = {r["key"]: (r, links) for r, links in pool}
        for i, key in enumerate(museum):
            r, links = pinned[key]
            check(r["collection"] == "ns" and is_day(r["date"]), "Reference drift")
            packet = public_input(r, links)
            with (base / f"register-{i}.sealed").open("x") as handle:
                json.dump(packet, handle, ensure_ascii=False)
    if args.packets:
        raise SystemExit(0)
    where = ROOT / "worker/campaign-tables.json"
    keys = set(json.loads((HERE / "fixed.json").read_text())["museum"])
    replay = args.emit or args.audit
    result = project([(r, refs) for r, refs in pool if r["key"] not in keys or replay])
    print(
        "development",
        stats(result, [r["key"] for r, l in pool if r["key"] not in keys]),
    )
    if replay:
        print("transfer", stats(result, keys))
        if args.emit:
            where.write_text(
                json.dumps(
                    result, sort_keys=True, ensure_ascii=False, separators=(",", ":")
                )
                + "\n"
            )
        else:
            check(result == json.loads(where.read_text()), "Register output changed")
