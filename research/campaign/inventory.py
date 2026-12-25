"""Index possible printed references in one dated government compilation.

Use pdfplumber 0.11.9 with the pinned file on a private machine. Only the
first four columns are inspected. Do not write raw text, site or person
data, incident narratives, row ordinals or any unlinked subjects to disk.
The list may derive from this same table. A pointer cannot make a vote.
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
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from catalog import build

DIGEST = "38e4df55e5fc31b940b53d84e918030048063326ce3d930241f492168257b157"
CATALOG = "d7b84362bd68aba2eb03d6fc54dc112b43039324baa24d2f673455b7a5bf9285"
EXCLUDE = re.compile(
    r"\b(?:unnamed|unknown|unidentified|unnumbered|boat|vessel|craft|barge|wreck|tug|"
    r"platform|dredge|and|with|u[ ]?s|fv|f v|uss|uscg\w*|usn\w*|hms\w*|navy|"
    r"military|army|naval|hmcs|hm\w{1,2}s|warship|gunboat|carrier|destroyer|"
    r"aircraft|submarine|defense|survey|patrol|helicopter|escort)\b", re.I,
)
CIVIL = re.compile(
    r"(?:[pf]/v|fishing(?: (?:vessel|boat))?|gillnetter|seiner|skiff|cabin cruiser|"
    r"longliner(?: halibut)?|salmon (?:tender|seiner)|crabber|trawler|shrimp(?:er| boat)|"
    r"pleasure(?: boat)?|dive boat|tender|troller|crab boat|yacht|freighter|"
    r"power boat|private pleasure|sailboat|wooden seiner|fishing boat|processor|"
    r"fishing trawler|fish tender|halibut (?:boat|schooner)|charter boat|"
    r"crab (?:fishing|vessel)|longline|schooner|salmon (?:boat|troller))", re.I,
)
CAUSES = {"foundered", "wrecked/aground", "fire/explosion", "collision"}
RELEASE = ROOT / "worker/campaign-inventory.json"


def check(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def rows(path):
    import pdfplumber
    check(digest(path) == DIGEST, "Unexpected PDF version")
    with pdfplumber.open(path) as doc:
        check(len(doc.pages) == 610, "Different PDF page count")
        # Bound the input by column geometry. No text outside this strip
        # participates. Damaged columns and wrapped names are omissions.
        for idx in range(411, 610):
            page = doc.pages[idx]
            check((page.width, page.height) == (1008, 612), "Unexpected page size")
            words = page.within_bbox((30, 7, 371, 579)).extract_words()
            header = [(round(w["x0"]), w["text"]) for w in words if w["top"] < 40]
            if header != [(86, "Vessel"), (181, "Type"), (246, "Length/"), (317, "Date"), (252, "Tons")]:
                page.close()
                continue
            for w in words:
                if w["top"] < 40 or w["x0"] < 302 or not (357 < w["x1"] < 359):
                    continue
                if not re.fullmatch(r"\d{1,2}/\d{1,2}/(?:19\d\d|2000)", w["text"]):
                    continue
                try:
                    stamp = datetime.strptime(w["text"], "%m/%d/%Y").date()
                except ValueError:
                    continue
                line = [g for g in words if abs(g["top"] - w["top"]) < 1.7]
                names = [g for g in line if g["x0"] < 152]
                if not names or abs(names[0]["x0"] - 55) > 1 or names[-1]["x1"] >= 154:
                    continue
                name = " ".join(g["text"] for g in names)
                if not re.fullmatch(r"[A-Z][a-zA-Z ]{4,35}", name) or EXCLUDE.search(name):
                    continue
                types = " ".join(g["text"] for g in line if 153 <= g["x0"] < 248)
                # A second name on the next printed line might be a
                # qualifier. Don't bridge page or cell boundaries.
                if any(g["x0"] < 152 and 2 < g["top"] - w["top"] < 13 for g in words):
                    continue
                yield idx + 1, name, stamp, bool(CIVIL.fullmatch(types))
            page.close()


def catalog():
    path = ROOT / "public/data/wiki.csv.gz"
    check(digest(path) == CATALOG, "Catalog projection changed")
    with gzip.open(path, "rt") as file:
        allowed = set(row["slug"] for row in csv.DictReader(file))
    db = sqlite3.connect((ROOT / "index.sqlite").as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    try:
        names = {(r[0], r[1]): r[2] for r in db.execute(
            "SELECT lower(name),year,count(*) FROM subject WHERE kind='catalog' GROUP BY lower(name),year"
        )}
        for row in db.execute("""
            SELECT s.name,s.year,s.date,s.slug,s.cause,s.status,e.id edition,e.digest,
              coalesce(o.key,'record-'||s.slug) key
            FROM subject s JOIN citation c ON c.subject=s.id JOIN edition e ON e.id=c.edition
            JOIN document d ON d.id=e.document LEFT JOIN opportunity o ON o.subject=s.id
            WHERE s.kind='catalog' AND c.basis='catalog' AND d.collection='wiki'
              AND s.year BETWEEN 1978 AND 2000
              AND EXISTS(SELECT 1 FROM interpretation i WHERE i.subject=s.id AND i.area='North Pacific')
            ORDER BY s.slug
        """):
            if row["digest"] != CATALOG or row["slug"] not in allowed:
                continue
            name = row["name"]
            if (row["status"] or not row["date"] or not re.fullmatch(r"\d{4}-\d\d-\d\d",row["date"])
                    or row["date"].endswith("-01-01") or row["cause"] not in CAUSES):
                continue
            if (not re.fullmatch(r"[A-Z][a-zA-Z ]{4,35}",name) or EXCLUDE.search(name)
                    or build.SENSITIVE.search(name) or build.EMPTY_NAME.fullmatch(name) or build.GENERIC.search(name)):
                continue
            if names.get((name.lower(),row["year"])) == 1:
                yield dict(row)
    finally:
        db.close()


def lookup(entries, records):
    roster = collections.defaultdict(list)
    for page, name, stamp, civil in entries:
        roster[name.lower(), stamp.year].append((page,name,stamp,civil))
    matches = {}
    for rec in records:
        hits = roster[rec["name"].lower(),rec["year"]]
        if len(hits) != 1:
            continue
        page, name, stamp, civil = hits[0]
        if (not civil or name != rec["name"] or stamp.isoformat() != rec["date"]
                or not 412 <= page <= 610 or not 1978 <= stamp.year <= 2000):
            continue
        check(rec["key"] not in matches, "Duplicate question")
        matches[rec["key"]] = [rec["name"],rec["date"],rec["edition"],page]
    return dict(sorted(matches.items()))


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    cases = list(catalog())
    cells = list(rows(args.pdf))
    release = lookup(cells,cases)
    packed = json.dumps({"pdf": DIGEST, "catalog": CATALOG, "rows": release}, indent=2) + "\n"
    check(len(release) > 0, "No usable rows")
    if args.write:
        RELEASE.write_text(packed)
    else:
        check(packed == RELEASE.read_text(), "Pointer set changed")
    print(len(cases), "eligible records,", len(release), "navigable pages by question")


if __name__ == "__main__":
    run()

