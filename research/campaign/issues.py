"""Project a register's named newspaper references, without any raw site fields.

Input is the CC BY Irish release already used by catalog/build.py. Use only
facts from a single reference. Repeat neither its prose nor any locations.
No network, OCR, model or inference about the accuracy of the record.
"""

import argparse
import csv
import datetime as dt
import gzip
import hashlib
import json
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT))
from catalog import build

PIN = json.loads((ROOT / "catalog/manifest.json").read_text())["ie"]
PUBLIC = ROOT / "public/data/ie.csv.gz"
RELEASE = ROOT / "worker/campaign-issues.json"
TITLE = r"(?<!\w)lloyd['’]s list\b"
MONTH = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?"
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()
WEEK = "mon tue wed thu fri sat sun".split()
WEEKDAY = r"mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?"
ISSUE = r"([1-9]\d?, *\d{3}|[1-9]\d{3,4})"
DAY = r"(0?[1-9]|[12]\d|3[01])(st|nd|rd|th)?"
REF = re.compile(
    TITLE + r"[ ,.:]+(?:no[. ]+)?" + ISSUE
    + r"[, .]+(?:(" + WEEKDAY + r")[., ]+)?"
    + r"(?:" + DAY + r" +(" + MONTH + r")|(" + MONTH + r") +" + DAY
    + r")[ .,]+(18\d{2})(?![\w/])"
)
SKIP = re.compile(
    r"\b(?:possibly|also|according to|or perhaps|presumably|allegedly|probably|incorrect|suspected|not certain|doubt|questionable|uncertain|unclear|disputed|either|unconfirmed)\b"
)
NAMED = re.compile(r"[A-Za-z][A-Za-z'’ -]{2,64}")
REJECT = re.compile(r"\b(?:unknown|unidentified|unidentified vessel|uncertain|various|others?|unrecorded|unconfirmed|unnamed|none|unregistered|unspecified|vessel|boat|ship|schooner|smack|barque|brig|steamer|brigantine|cargo|sloop|derelict|several|possibly|un-named|wreckage|fragments|three|two)\b", re.I)
FIRST = dt.date(1827, 1, 1)
LAST = dt.date(1869, 12, 31)


def number_suffix(n):
    if 11 <= n <= 13:
        return "th"
    return {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")


def locate(text):
    """One complete newspaper, number and date in the same citation span."""
    s = " ".join(text.lower().split())
    for m in REF.finditer(s):
        issue, weekday, left, suffix1, first, second, right, suffix2, yr = m.groups()
        n = int(issue.replace(",", "").replace(" ", ""))
        d = int(left or right)
        if not 5000 <= n < 20000:
            continue
        if (suffix1 or suffix2) and (suffix1 or suffix2) != number_suffix(d):
            continue
        try:
            day = dt.date(int(yr), MONTHS.index((first or second)[:3]) + 1, d)
        except ValueError:
            continue
        if weekday and WEEK[day.weekday()] != weekday[:3]:
            continue
        # A Saturday edition is ordinary. Reject Sunday and out of range.
        if FIRST <= day <= LAST and day.weekday() != 6:
            yield n, day


def pool(raw):
    """Join the exact public projection, never a stripped or guessed name."""
    if hashlib.sha256(raw.read_bytes()).hexdigest() != PIN["sha256"]:
        raise ValueError("Unexpected Irish register edition")
    observed = defaultdict(list)
    with raw.open(encoding="utf-8-sig", newline="") as f:
        for entry in csv.DictReader(f):
            day = build.irish_date(entry["Date of Loss"])
            if len(day) != 10:
                continue
            name = entry["Wreck Name"]
            k = (name, day)
            label = entry["Record Source"]
            citations = sorted(set(locate(label)))
            if SKIP.search(label.lower()) or "?" in label:
                citations = []
            observed[k].append(citations)
    pub = []
    with gzip.open(PUBLIC, "rt", encoding="utf-8-sig", newline="") as f:
        pub = list(csv.DictReader(f))
    frequencies = Counter((row["name"], row["year"]) for row in pub)
    slugs = Counter(row["slug"] for row in pub)
    for line, row in enumerate(pub, 1):
        hits = observed[row["name"], row["date"]]
        name = row["name"]
        if (
            len(hits) != 1
            or not hits[0]
            or slugs[row["slug"]] != 1
            or row["status"]
            or not NAMED.fullmatch(name)
            or REJECT.search(name)
            or frequencies[name, row["year"]] != 1
            or not row["date"].startswith(row["year"] + "-")
        ):
            continue
        loss = dt.date.fromisoformat(row["date"])
        for num, day in hits[0]:
            if 0 <= (day - loss).days <= 62:
                yield row["slug"], line, name, row["date"], num, day.isoformat()


def eligible(cases):
    # Incorrect dates and transposed digits occur. Ambiguous locators can
    # still be read in the register itself. Suppress them in the shortcut.
    by_id, by_day = defaultdict(set), defaultdict(set)
    for _, _, _, _, num, day in cases:
        by_id[num].add(day)
        by_day[day].add(num)
    return sorted(
        case
        for case in cases
        if len(by_id[case[4]]) == 1 and len(by_day[case[5]]) == 1
    )


def pinned(raw):
    cases = list(pool(raw))
    refs = eligible(cases)
    report = Counter(d[:4] for *_, d in refs)
    return refs, {
        "candidate": len(cases),
        "retained": len(refs),
        "questions": len(set(r[0] for r in refs)),
        "issues": len(set(r[4] for r in refs)),
        "years": len(report),
    }


def selection(refs):
    # Group by edition, so another question on the same printed page cannot
    # move between development and transfer. Keep a sparse comparison too.
    by_ship = Counter(item[0] for item in refs)
    by_day = defaultdict(list)
    for slug, _, name, _, _, day in refs:
        if by_ship[slug] <= 3 and len(re.sub("[^a-z]", "", name.lower())) >= 5:
            by_day[day].append(slug)

    def rank(day):
        return hashlib.sha256(("compositor/v1/" + day).encode()).hexdigest()

    # Pilot includes all its rows, also short labels and known challenges.
    data = {"pilot": {}, "crowded": {}, "solo": {}}
    seen = {item[0] for item in refs if item[-1].startswith("1861-02")}
    data["pilot"]["1861-02-12"] = sorted(r[0] for r in refs if r[-1] == "1861-02-12")
    for kind, quota in (("crowded", 14), ("solo", 12)):
        for date in sorted(by_day, key=rank):
            vals = sorted(set(by_day[date]))
            if (
                date.startswith("1861-02")
                or (len(vals) < 5 if kind == "crowded" else len(vals) != 1)
                or seen.intersection(vals)
            ):
                continue
            data[kind][date] = vals
            seen.update(vals)
            if len(data[kind]) == quota:
                break
        if len(data[kind]) != quota:
            raise ValueError("Transfer frame changed")
    return data


def body(data):
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode()


def publish(refs, index=ROOT / "index.sqlite"):
    """Materialize literal citations as questions. Never emit names from private data."""
    slip = json.loads((ROOT / "worker/campaign-tables.json").read_text())["publications"]["ie"]
    raw = PIN["sha256"]
    if (
        slip["rawSha256"] != raw
        or slip["url"] != PIN["url"]
        or slip["version"] != PIN["edition"]
        or slip["licence"] != PIN["licenseUrl"]
        or slip["sha256"] != hashlib.sha256(PUBLIC.read_bytes()).hexdigest()
    ):
        raise ValueError("Pinned register changed")

    eligible_slugs = {r[0] for r in refs}
    notes = {}
    with sqlite3.connect(f"file:{index}?mode=ro", uri=True) as db:
        query = """
            SELECT s.slug,s.name,s.date,s.year,s.status,d.original,c.locator,
              e.id,coalesce(o.key,'record-'||s.slug) k, e.digest
            FROM citation c JOIN subject s ON c.subject=s.id
            JOIN edition e ON c.edition=e.id JOIN document d ON d.id=e.document
            LEFT JOIN opportunity o ON s.id=o.subject
            WHERE s.kind='catalog' AND d.collection='ie' AND c.basis='catalog'
        """
        for slug, name, loss, year, caution, url, row, edition, key, digest in db.execute(query):
            if slug not in eligible_slugs:
                continue
            expected = (slip["edition"], slip["url"], slip["sha256"])
            if slug in notes or (edition, url, digest) != expected:
                raise ValueError("Repeated row or edition")
            notes[slug] = (name, loss, year, caution, row, key)

    work = {}
    for slug, line, name, loss, issue, day in refs:
        n, date, yr, warning, ref, key = notes[slug]
        if (
            (n, date, yr, warning, ref) != (name, loss, int(loss[:4]), None, "row-" + str(line))
            or key not in ("gap-" + slug, "record-" + slug)
        ):
            raise ValueError("Catalog binding drift")
        work.setdefault(key, [line, n, loss, []])[3].append([issue, day])
    return {
        "edition": slip["edition"],
        "raw": raw,
        "digest": slip["sha256"],
        "subjects": {k: v for k, v in work.items() if len(v[-1]) <= 3},
    }


def compact(tree):
    return (json.dumps(tree, separators=(",", ":"), ensure_ascii=False, sort_keys=True) + "\n").encode()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("raw", type=Path)
    parser.add_argument("--show", action="store_true")
    parser.add_argument("--lock", action="store_true")
    parser.add_argument("--check-lock", action="store_true")
    parser.add_argument("--emit", action="store_true")
    parser.add_argument("--audit", action="store_true")
    args = parser.parse_args()
    refs, measures = pinned(args.raw)
    print(measures)
    if args.lock or args.check_lock:
        release = selection(refs)
        where = HERE / "issue-sample.json"
        if args.lock:
            with where.open("xb") as out:
                out.write(body(release))
        if body(release) != where.read_bytes():
            raise ValueError("Transfer frame changed")
        print(hashlib.sha256(where.read_bytes()).hexdigest())
        print({k: sum(map(len, v.values())) for k, v in release.items()})
    if args.audit or args.emit:
        data = publish(refs)
        payload = compact(data)
        if args.emit:
            RELEASE.write_bytes(payload)
        if RELEASE.read_bytes() != payload:
            raise ValueError("Projection changed")
        records = data["subjects"]
        print("references", sum(len(v[3]) for v in records.values()), "before identity check", len(records))
    if args.show:
        print(Counter(y[:4] for *_, y in refs).most_common(8))
        print(Counter(Counter(y for *_, y in refs).values()).most_common(10))


if __name__ == "__main__":
    main()
