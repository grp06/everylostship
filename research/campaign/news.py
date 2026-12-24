"""Offline pointers from pinned list rows to the printed issue. Never distribute row prose or links to the vendor."""

import argparse
import datetime as dt
import gzip
import hashlib
import json
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from html import unescape
from pathlib import Path
from urllib.parse import parse_qs

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
GEO = HERE.parent / "geography"
sys.path.insert(0, str(GEO))
from narrative import CELL, ROW, TABLE, clean, fold

QUERY = """SELECT s.name,s.slug,s.year,s.date,s.cause,s.status,d.original,e.version,e.id edition,e.digest,coalesce(o.key,'record-'||s.slug) key, o.priority FROM subject s JOIN citation c ON s.id=c.subject JOIN edition e ON c.edition=e.id JOIN document d ON d.id=e.document LEFT JOIN opportunity o on s.id=o.subject WHERE c.basis='list' and d.collection='wiki' and e.version!='unversioned' and length(s.date)=10 AND o.priority='A' ORDER BY o.key"""
NOTE = re.compile(r'<li\b[^>]*\bid="(cite_note-[^"]+)"[^>]*>(.*?)</li>', re.DOTALL)
CITE = re.compile(r'<cite [^>]*class="citation news cs1"[^>]*>(.*?)</cite>', re.DOTALL)
FIELDS = re.compile(r'<span title="(ctx_ver=[^"]+)" class="Z3988"', re.DOTALL)
NOTE_ID = re.compile(r'<a\b[^>]*\bhref="#(cite_note-[^"]+)"')
SECTION = re.compile(r'<h[2-5]\b[^>]*\bid="([0-9]{1,2}_[A-Za-z_0-9]+)"')
KIND = re.compile(
    r"^(?:The )?(?:(?:[a-z]+[- ]masted|[0-9]+[- ]ton|sailing|cargo|wooden|auxiliary|fishing|iron|steel|full[- ]rigged|passenger|British|Norwegian|screw|steam|paddle|motor|American) ){0,3}"
    r"(ship|steamship|barque|brig|brigantine|steamer|barquentine|corvette|schooner|cutter|barge|trawler|sloop|smack|ketch|tug|yacht|whaler|lugger|ferry|sailing vessel|tanker|liner|freighter|destroyer|dredger|launch|tugboat|sailboat|gunboat|bark|fishing vessel|vessel|liner|brigantine)\b",
    re.IGNORECASE,
)
PREFIX = re.compile(
    r"^(?:was (?:driven ashore|driven aground|wrecked|lost|stranded|abandoned|sunk|capsized|grounded|torpedoed|burnt|destroyed|beached|scuttled)|ran (?:aground|ashore)|went (?:ashore|aground)|grounded|foundered|sank|sunk|capsized|stranded|burnt|caught fire|collided|sprang a leak|scuttled|disappeared)\b",
    re.IGNORECASE,
)
FLAG = re.compile(
    r"\b(?:probably|possibly|presumably|allegedly|either|according to|reported|feared|uncertain|unconfirmed|possibly|believed|between|by this date|prior to|some time|may have|had been|on or before)\b",
    re.IGNORECASE,
)
MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
]


def display(raw):
    return clean(re.sub(r"<sup\b.*?</sup>", "", raw, flags=re.DOTALL))


def rows(html):
    anchors = set(SECTION.findall(html))
    for cap, table in TABLE.findall(html):
        hit = re.fullmatch(r"List of shipwrecks: (\d{1,2} [A-Za-z]+ \d{4})", clean(cap))
        if not hit:
            continue
        try:
            day = dt.datetime.strptime(hit[1], "%d %B %Y").date()
        except ValueError:
            continue
        short, full = (
            hit[1].rsplit(" ", 1)[0].replace(" ", "_"),
            hit[1].replace(" ", "_"),
        )
        anchor = next((x for x in (full, short) if x in anchors), "")
        for n, row in enumerate(ROW.findall(table)):
            cells = CELL.findall(row)
            if len(cells) != 3:
                continue
            yield (
                (fold(display(cells[0])), day.isoformat()),
                (n, anchor, display(cells[0]), cells[2], row),
            )


def issues(html):
    found = defaultdict(list)
    for note, body in NOTE.findall(html):
        cites = CITE.findall(body)
        fields = FIELDS.findall(body)
        if len(cites) != 1 or len(fields) != 1:
            continue
        query = parse_qs(unescape(fields[0]))

        def first(key, query=query):
            opts = query.get("rft." + key, [])
            return opts[0] if len(opts) == 1 else ""

        if first("genre") != "article":
            continue
        title, date, page, number = map(first, ("jtitle", "date", "pages", "issue"))
        if not re.fullmatch(r"[A-Za-z'’ .,&()-]{4,66}", title) or not re.fullmatch(
            r"\d{4}-\d\d-\d\d", date
        ):
            continue
        try:
            printed = dt.date.fromisoformat(date)
        except ValueError:
            continue
        line = clean(cites[0])
        if (
            title + ". " not in line
            or f"{printed.day} {MONTHS[printed.month - 1]} {printed.year}." not in line
        ):
            continue
        col = re.fullmatch(r"col\. ([A-I]), p\.-(\d{1,3})", page)
        if col and f"col. {col[1]}, p. {col[2]}." in line:
            page = col[2]
        if not re.fullmatch(r"[0-9]{1,4}", page) or not re.search(
            r"\bp\. " + page + r"\.(?: |$)", line
        ):
            continue
        number = (
            number
            if re.fullmatch(r"[0-9]{2,6}", number) and "No. " + number + "." in line
            else None
        )
        found[note].append([title, date, page, number])
    return {k: v[0] for k, v in found.items() if len(v) == 1}


def reader(r, row, notes):
    n, anchor, name, desc, raw = row
    if clean(name).casefold() != r["name"].casefold():
        return
    sentence = display(desc).split(". ")[0].rstrip(".")
    craft = KIND.match(sentence)
    verb = PREFIX.match(sentence[craft.end() :].lstrip()) if craft else None
    if FLAG.search(sentence) or "?" in sentence:
        craft = verb = None
    issues = []
    for note in NOTE_ID.findall(desc):
        if note not in notes or notes[note] in issues:
            continue
        diff = (
            dt.date.fromisoformat(notes[note][1]) - dt.date.fromisoformat(r["date"])
        ).days
        if 0 <= diff <= 60:
            issues.append(notes[note])
    rowHash = hashlib.sha256(raw.encode()).hexdigest()
    return [
        r["edition"],
        r["version"],
        r["name"],
        r["date"],
        anchor,
        n,
        rowHash,
        craft[1].lower() if craft and verb else None,
        verb[0].lower() if verb else None,
        issues[:3],
    ]


def collect(folder, master=False):
    manifest = json.loads((GEO / "manifests/lists.json").read_text())
    sql = QUERY if not master else QUERY.replace("AND o.priority='A' ", "")
    groups = defaultdict(list)
    with sqlite3.connect(f"file:{ROOT}/index.sqlite?immutable=1", uri=True) as db:
        db.row_factory = sqlite3.Row
        for r in db.execute(sql):
            groups[r["original"]].append(r)
    rows_by_key = {}
    stats = Counter()
    for url, subjects in groups.items():
        assert url in manifest
        path = folder / (url.split("List_of_shipwrecks_in_")[1] + ".html.gz")
        data = gzip.decompress(path.read_bytes())
        sha = hashlib.sha256(data).hexdigest()
        if sha != manifest[url]["sha256"]:
            raise ValueError("List digest changed")
        html = data.decode()
        matches = defaultdict(list)
        for k, v in rows(html):
            matches[k].append(v)
        notes = issues(html)
        for r in subjects:
            stats["questions"] += 1
            if sha != r["digest"] or int(r["version"]) != manifest[url]["revision"]:
                raise ValueError("List edition drift")
            options = matches[fold(r["name"]), r["date"]]
            if len(options) != 1:
                stats["absent or non-unique"] += 1
                continue
            hint = reader(r, options[0], notes)
            if not hint:
                stats["other spelling"] += 1
                continue
            stats["row"] += 1
            stats["anchor"] += bool(hint[4])
            stats["craft + verb"] += bool(hint[-2])
            stats["news"] += bool(hint[-1])
            stats["both"] += bool(hint[-2] and hint[-1])
            assert r["key"] not in rows_by_key
            rows_by_key[r["key"]] = hint
    return rows_by_key, dict(stats)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path, help="Verified list cache")
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--all", action="store_true")
    args = cli.parse_args()
    output, stats = collect(args.directory, args.all)
    print(stats)
    print(Counter(x[0] for h in output.values() for x in h[-1]).most_common(28))
    where = ROOT / "worker/campaign-news.json"
    if args.write and not args.all:
        assert stats["questions"] == 562
        where.write_text(
            json.dumps(
                output, sort_keys=True, ensure_ascii=False, separators=(",", ":")
            )
            + "\n"
        )
    elif not args.all:
        assert output == json.loads(where.read_text())
