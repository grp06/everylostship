"""Build a safe catalog snapshot offline. The serving database never sees the source files."""

import argparse
import collections
import csv
import gzip
import hashlib
import itertools
import json
import re
import sqlite3
import unicodedata
import urllib.parse
import zipfile
from contextlib import closing
from datetime import date
from pathlib import Path

if __package__:
    from . import geography
else:
    import geography

HERE = Path(__file__).resolve().parent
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
MONTH = {name: i for i, name in enumerate(MONTHS, 1)}
PREFIX = re.compile(r"^(?:ss|rms|hms|mv|sv|fv|mfv|hmt|uss|hmcs|hmsas|hmas|uscg|usns|hmhs|hmsm) ")
POSTFIX = re.compile(r"^(.+?) \((SS|SV|HMS|RMS|MFV|MV|FV|HMCS)\)(.*)$")
UNCERTAIN = re.compile(
    r"\?|\b(?:poss\w*|probabl\w*|alternative|tentative|supposed|unconfirmed|or)\b", re.IGNORECASE
)
SENSITIVE = re.compile(
    r"\b(?:unknown|unidentified|unnamed|nameless|name unknown|no name|unspecified|wrecks?|"
    r"site|unidentified|shore|beach|charted?|coordinates?|position|co-?ords?|"
    r"co-ors|ukho|shom|noaa|latitude|longitude|gps|survey|surveyed by|"
    r"waypoint|bearing|metres?|kilometres?|miles?|nautical|depth|offshore|wreckage)\b"
    r"|\d{4,}|\d\s*[.,]\s*\d|\d\s*(?:[NSEW]|m|nm|km)\b|\b[NS]\s*\d+\s*[EW]"
    r"|\d+[ -]\d+[ -]\d+",
    re.IGNORECASE,
)
NAME = re.compile(r"[\w '’‘.()&/?,!–-]{2,78}")
DESCRIPTOR = re.compile(r"[\w '’.,()/&?–-]{1,64}")
WIKI_TITLE = re.compile(r"List of shipwrecks in [A-Za-z0-9 ()–]+")
EXCLUDE_TYPE = re.compile(
    r"^(?:aircraft|aeroplane|airplane|helicopter|structure|vehicle|lighthouse|anchor|"
    r"beacon|bridge|equipment|buoy|caisson|wellhead|reef|wood|light|platform|"
    r"metal|storage tank|container|aircraft wreck|explosives/.*|fishing farm/.*|boiler/.*)$",
    re.IGNORECASE,
)
EMPTY_NAME = re.compile(
    r"^(?:vessels?|ships?|steamship|boat|fishing vessel|sailing vessel|barge|"
    r"schooner|brig|trawler|barque|submarine|yacht|aircraft|ss|st|mv|fv|ms|"
    r"rms|hms|uss|hmt|sv|mfv|none|n/?a|un ?named.*|and|or|the)$",
    re.IGNORECASE,
)
GENERIC = re.compile(
    r"(?:\b(?:gunboat|ship|destroyer|frigate|battleship|dreadnought|cruiser|ironclad|cutter|trawler|"
    r"patrol craft|motorboat|boat|dinghy|corvette|carrier|escort|submarine|torpedo|vessel|"
    r"landing craft|drifter|oiler|minelayer|minesweeper|submarine chaser|tanker|barge|"
    r"transport|tug|schooner|lighter|trawler|ferry|sloop|auxiliary|sloop-of-war|brig)s?$"
    r"|^no\.? +\d+$|\b(?:template|several vessels|destroyer class|unnamed|incognito|"
    r"hospital ships|merchantmen)\b)"
)
SENSITIVE_METADATA = re.compile(
    r"\b(?:ukho|gps|survey id|site id|chart id|latitude|longitude|coordinates?|waypoint|"
    r"easting|northing|miles?|km|bearing)\b|\d[.,]\d|\d\s*[NSEW]\b",
    re.IGNORECASE,
)
DATE = re.compile(r"\d{4}(?:-\d\d(?:-\d\d)?)?")
# Reviewed exceptions when the source spelling or date changed for an existing event.
# Key by the newly generated public slug and keep the previous public slug as the value.
KEEP_SLUG = {}
CC = "https://creativecommons.org/licenses/"
SOURCES = {
    "ie": {
        "title": "Wreck Inventory of Ireland",
        "url": "https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland",
        "license": "CC BY 4.0",
        "licenseUrl": CC + "by/4.0/",
        "edition": "June 2024",
        "credit": "© Government of Ireland, National Monuments Service, Department of Housing, Local Government and Heritage. Names and dates normalized. Positions omitted.",
        "scope": "Irish inventory of recorded and potential losses. Some entries draw on UKHO.",
        "total": 17981,
        "sha256": "ad657d26eb8a43824976ea1751538226c1af34626f680715667f255f108f2f0d",
    },
    "ukho": {
        "title": "UK Hydrographic Office",
        "url": "https://www.admiralty.co.uk/access-data/marine-data",
        "license": "OGL v3.0",
        "licenseUrl": "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
        "edition": "October 2026",
        "credit": "Contains public sector information licensed under the Open Government Licence v3.0. UKHO does not endorse this project. Never use for navigation.",
        "scope": "Worldwide wreck-category rows in the wrecks and obstructions file. Regions are approximate and include approaches. Survey status describes the record, not the fate of the ship.",
        "total": 69426,
        "sha256": "9d02a418f08582dbd9eabd0b8821ec8a877649dfeb9c8a93f514491a01fa04cf",
    },
    "wiki": {
        "title": "Wikipedia shipwreck lists",
        "url": "https://github.com/Tristan-Hotham/world-shipwrecks",
        "license": "CC BY-SA 4.0",
        "licenseUrl": CC + "by-sa/4.0/",
        "edition": "1700–2025",
        "credit": "Wikipedia contributors, via Tristan Hotham’s World Shipwrecks extract. Names and dates normalized. Cause labels come from the extract.",
        "scope": "Historical incidents including groundings, with strong 19th-century British coverage. Only placeable entries get a broad region. Inclusion does not imply a total loss.",
        "total": 243071,
        "sha256": "8aae324cf67b1a2bdd7011ab09e9ef7834c0262047e82eb57450cd1cb40e29b8",
    },
}


def compact(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"))


def search(text):
    plain = "".join(
        c for c in unicodedata.normalize("NFKD", text) if not unicodedata.category(c).startswith("M")
    )
    return PREFIX.sub("", re.sub(r"[\W_]+", " ", plain.lower()).strip())


def stamp(year, month=None, day=None):
    """Use only the precision present in the source. Suppress malformed dates."""
    try:
        parsed = date(int(year), int(month) if month else 1, int(day) if day else 1)
        return parsed.isoformat()[: 10 if day else 7 if month else 4]
    except (ValueError, TypeError):
        return ""


def irish_date(text):
    match = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", text)
    if match:
        return stamp(*reversed(match.groups()))
    match = re.fullmatch(r"([A-Za-z]+) (\d{4})", text)
    if match and match[1] in MONTH:
        return stamp(match[2], MONTH[match[1]])
    return stamp(text) if re.fullmatch(r"\d{4}", text) else ""


def wiki_date(row):
    match = re.fullmatch(r"(\d{1,2}) ([A-Za-z]+)", row["section"])
    if match and match[2] in MONTH:
        return stamp(row["year"], MONTH[match[2]], match[1])
    return stamp(row["year"], row["month"])


def csv_rows(stream, required):
    reader = csv.DictReader(stream)
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("Source columns changed")
    for row in reader:
        if None in row or None in row.values():
            raise ValueError("Unexpected CSV row length")
        yield row


def irish(filename):
    with filename.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv_rows(stream, {"Wreck Name", "Date of Loss", "Classification"}):
            yield {
                "source": "ie",
                "_point": geography.point(row.get("DD_Lat"), row.get("DD_Long")),
                "name": row["Wreck Name"],
                "date": irish_date(row["Date of Loss"]),
                "status": "British hydrographic office cited"
                if "UKHO"
                in " ".join(
                    row.get(field, "")
                    for field in ("Source of Co-ordinate", "Record Source", "Description")
                ).upper()
                else "",
                "region": "Ireland",
                "type": row["Classification"],
            }


def ukho(filename):
    with zipfile.ZipFile(filename) as archive, archive.open("Wrecks.txt") as stream:
        keys = stream.readline().decode().strip().split("\t")
        wanted = ["wreck_category", "name", "date_sunk", "type", "status", "flag"]
        columns = [keys.index(k) for k in wanted]
        coords = [keys.index(k) for k in ("latitude", "longitude") if k in keys]
        for line in stream:
            values = line.decode("utf-8").rstrip("\r\n").split("\t")
            if len(values) != len(keys):
                raise ValueError("Unexpected UKHO column count")
            category, name, d, kind, status, flag = (values[i].strip('" ') for i in columns)
            if category:
                point = geography.point(*(values[i].strip('" ') for i in coords)) if len(coords) == 2 else None
                yield {
                    "_point": point,
                    "region": geography.region(point),
                    "source": "ukho",
                    "name": name,
                    "type": kind,
                    "status": status,
                    "flag": flag,
                    "date": stamp(d[:4], d[4:6], d[6:8]) if len(d) in (4, 6, 8) else "",
                }


def wiki(filename):
    with gzip.open(filename, "rt", encoding="utf-8-sig", newline="") as stream:
        for row in csv_rows(stream, {"title", "year", "section", "month", "ship", "flag", "cause"}):
            if not WIKI_TITLE.fullmatch(row["title"]):
                raise ValueError("Unexpected Wikipedia list title")
            slug = urllib.parse.quote(row["title"].replace(" ", "_"), safe="()")
            point = geography.point(row.get("lat"), row.get("lon"))
            yield {
                "_point": point,
                "region": geography.region(point),
                "source": "wiki",
                "name": row["ship"],
                "date": wiki_date(row),
                "flag": row["flag"],
                "cause": row["cause"],
                "link": "https://en.wikipedia.org/wiki/" + slug,
            }


def normalized(row):
    """Discard all fields except the narrow public projection. No free-text notes."""
    name = re.sub(r"<!--.*$", "", row["name"], flags=re.DOTALL)
    name = " ".join(name.split()).replace("Nº", "No.")
    kind = row.get("type", "")
    if not name or not NAME.fullmatch(name) or not name[0].isalpha() or SENSITIVE.search(name):
        return
    if EMPTY_NAME.fullmatch(name) or EXCLUDE_TYPE.fullmatch(kind) or GENERIC.search(name):
        return
    if (
        "_" in name
        or len(name.split()) > 11
        or not any(c.isalpha() for c in name[1:])
        and not re.fullmatch(r"[A-Z][ -]?\d{1,3}", name)
    ):
        return
    # Do not interpret alternate dates (e.g. "before 1900") as precise years.
    d = row.get("date", "")
    if d and (not DATE.fullmatch(d) or not stamp(*d.split("-"))):
        raise ValueError("Expected an ISO date or blank for " + row["source"])
    src = {"id": row["source"], "name": name}
    if d:
        src["date"] = d
    for key in ("type", "status", "cause", "flag"):
        value = row.get(key, "")
        if (
            value
            and not SENSITIVE_METADATA.search(value)
            and value.lower() not in ("unknown", "other/unknown", "not recorded")
            and DESCRIPTOR.fullmatch(value)
        ):
            src[key] = value
    if row["source"] == "wiki":
        if not re.fullmatch(
            r"https://en\.wikipedia\.org/wiki/List_of_shipwrecks_in_[A-Za-z0-9_()%]+", row["link"]
        ):
            raise ValueError("Unapproved Wikipedia list URL")
        src["link"] = row["link"]
    if UNCERTAIN.search(name) or "/" in name:
        src["status"] = ", ".join(filter(None, [src.get("status"), "uncertain name"]))
    display = POSTFIX.sub(r"\2 \1\3", name)
    region = row.get("region", "")
    if region and region not in geography.REGIONS:
        raise ValueError("Invalid region")
    return display, int(d[:4]) if d else None, region, kind if "type" in src else "", src


def generate(rows, features, counts, points, observation=None):
    """Only the allowlisted fields go into SQLite. Points stay in memory."""
    matched = {f["slug"]: [] for f in features}
    rules = {}
    for feature in features:
        for rule in feature.get("match", []):
            if tuple(rule) in rules:
                raise ValueError("A link is assigned twice")
            rules[tuple(rule)] = feature["slug"]
    identities = collections.Counter()
    used = set()
    for row in rows:
        code = row["source"]
        counts[code]["seen"] += 1
        parsed = normalized(row)
        if not parsed:
            continue
        name, year, region, kind, src = parsed
        counts[code]["accepted"] += 1
        key = (code, src["name"], src.get("date", ""))
        target = rules.get(key)
        if target:
            if observation:
                observation(target, row, src)
            matched[target].append(src)
            continue
        # Stable URLs depend on public metadata alone. Never hash a site identifier.
        # The launch edition hashed the register label. Preserve its value
        # across later improvements to the geographic classification.
        legacy = {"ukho": "", "wiki": "", "ns": "Nova Scotia"}.get(code, region)
        identity = (code, src["name"], src.get("date", ""), legacy)
        identities[identity] += 1
        token = hashlib.sha256(compact([*identity, identities[identity]]).encode()).hexdigest()[:12]
        folded = search(name)
        base = re.sub("[^a-z0-9]+", "-", folded)[:30].strip("-") or "record"
        slug = f"{base}-{year or 'undated'}-{token}"
        if slug in KEEP_SLUG:
            used.add(slug)
            slug = KEEP_SLUG[slug]
        if row.get("_point") and len(src.get("date", "")) == 10:
            points[slug] = row["_point"]
        if observation:
            observation(slug, row, src)
        yield slug, name, year, region, kind, folded, compact({"sources": [src]})
    if used != set(KEEP_SLUG):
        raise ValueError("Stale slug exception")
    observed = {
        (src["id"], src["name"], src.get("date", "")) for values in matched.values() for src in values
    }
    for key, target in rules.items():
        if key[0] in counts and key not in observed:
            raise ValueError("Curated source link disappeared for " + target)
    for f in features:
        detail = {"sources": matched[f["slug"]], "aliases": f.get("aliases", [])}
        for old in f.get("redirects", []):
            if not re.fullmatch("[a-z0-9-]{1,100}", old):
                raise ValueError("Invalid former slug")
            yield old, f["name"], f["year"], "", "", search(f["name"]), compact({"sources": [], "redirect": f["slug"]})
        yield (f["slug"], f["name"], f["year"], f["region"], f["kind"], search(f["name"]), compact(detail))


def quote(value):
    if value is None:
        return "NULL"
    if isinstance(value, int):
        return str(value)
    return "'" + value.replace("'", "''") + "'"


def write_sql(db, filename, sample=False):
    """Write a portable version of the readable SQLite snapshot."""
    with filename.open("w", encoding="utf-8", newline="\n") as out:
        if sample:
            out.write(
                "-- Dev sample of the safe historical projection. See catalog/manifest.json for source credits and license terms.\n"
            )
        out.write((HERE / "schema.sql").read_text())
        prefix = "INSERT INTO wrecks VALUES "
        size, batch = len(prefix), []
        query = "SELECT slug,name,year,region,kind,search,detail FROM wrecks"
        if sample:
            query += " WHERE json_type(detail,'$.aliases') IS NOT NULL OR search='rajputana'"
        for row in db.execute(query + " ORDER BY slug"):
            item = "(" + ",".join(map(quote, row)) + ")"
            length = len(item.encode()) + 1
            if length > 88000:
                raise ValueError("Oversized row")
            if size + length > 89000:
                out.write(prefix + ",".join(batch) + ";\n")
                size, batch = len(prefix), []
            batch.append(item)
            size += length
        if batch:
            out.write(prefix + ",".join(batch) + ";\n")
        out.write((HERE / "indexes.sql").read_text())


# The list extract and UKHO use different national flag vocabularies.
FLAGS = {
    "United Kingdom": "GB", "UK": "GB", "UKGBI": "GB", "United States": "US",
    "USA": "US", "Norway": "NO", "Kingdom of Greece": "GR", "Greece": "GR",
    "Netherlands": "NL", "Sweden": "SE", "Panama": "PA", "Belgium": "BE",
    "France": "FR", "Turkey": "TR", "Egypt": "EG", "Canada": "CA", "China": "CN",
    "Empire of Japan": "JP", "Argentina": "AR", "Finland": "FI", "Ireland": "IE",
    "Estonia": "EE", "Latvia": "LV", "Australia": "AU", "Italy": "IT",
    "Kingdom of Italy": "IT", "Brazil": "BR", "Liberia": "LR", "Malta": "MT",
}


def same_event(rows, points, repeats):
    """Group only two distinct catalog rows with unusually strong agreement.

    This associates reports of one incident. It makes no claim about who
    identified physical remains, or whether the accounts are independent.
    """
    if len(rows) != 2 or "ukho" not in rows:
        return False
    slug, office = rows["ukho"]
    if office.get("status") or not office.get("type"):
        return False
    if "wiki" in rows:
        other, source = rows["wiki"]
        if not office.get("flag") or FLAGS.get(source.get("flag")) != office["flag"]:
            return False
    elif "ie" in rows:
        other, source = rows["ie"]
        if source.get("status") != "British hydrographic office cited":
            return False
    else:
        return False
    a, b = points.get(slug), points.get(other)
    if not a or not b or repeats["ukho", a] > 1 or repeats[source["id"], b] > 1:
        return False
    # Exclude coarse/default readings. Round to the precision of a whole
    # minute to reject reports where both axes are minute-aligned.
    for pair in (a, b):
        if all(abs(n * 60 - round(n * 60)) < .0001 for n in pair):
            return False
    return all(abs(u - v) <= 0.0005 for u, v in zip(a, b))


def possible(db, points):
    """Only suggest one-to-one chains with a full date. Never treat them as proven."""
    matches = collections.defaultdict(list)
    repeats = collections.Counter()
    for slug, folded, detail in db.execute("SELECT slug,search,detail FROM wrecks"):
        data = json.loads(detail)
        if "aliases" in data or "redirect" in data or len(folded) < 3:
            continue
        src = data["sources"][0]
        d = src.get("date", "")
        if len(d) == 10 and "uncertain" not in src.get("status", ""):
            matches[folded, d].append((src["id"], slug))
            if slug in points:
                repeats[src["id"], points[slug]] += 1
    for rows in matches.values():
        if len(rows) < 2 or len({r[0] for r in rows}) != len(rows):
            continue
        if len(rows) == 2 and any(r[0] == "ukho" for r in rows):
            pair = {code: (slug, json.loads(db.execute(
                "SELECT detail FROM wrecks WHERE slug=?", (slug,)
            ).fetchone()[0])["sources"][0]) for code, slug in rows}
            if same_event(pair, points, repeats):
                target, office = pair.pop("ukho")
                other, source = next(iter(pair.values()))
                # Prefer the narrower Irish inventory label when the two
                # source rows agree. The primary UK record supplies the type.
                if source["id"] == "ie":
                    db.execute("UPDATE wrecks SET region='Ireland' WHERE slug=?", (target,))
                db.execute("UPDATE wrecks SET detail=? WHERE slug=?", (
                    compact({"sources": [office, source], "grouped": True}), target))
                db.execute("UPDATE wrecks SET detail=? WHERE slug=?", (
                    compact({"sources": [], "redirect": target}), other))
                continue
        for _, slug in rows:
            links = sorted(r[1] for r in rows if r[1] != slug)
            db.execute(
                "UPDATE wrecks SET detail=json_set(detail,'$.possible',json(?)) WHERE slug=?",
                (compact(links), slug),
            )


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")


def build(directory, rows, features, manifest, previous=None):
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / "catalog.sqlite.tmp"
    path.unlink(missing_ok=True)
    with closing(sqlite3.connect(path)) as db:
        stats = populate(db, rows, features, manifest)
        if previous is not None:
            diff = compare(db, previous)
            write_json(directory / "diff.json", diff)
            if diff["removed"]:
                raise ValueError("Published slugs disappeared. Review diff.json before a new release.")
        redirects = dict(db.execute("""
            SELECT slug,json_extract(detail,'$.redirect') FROM wrecks
            WHERE json_type(detail,'$.redirect') IS NOT NULL ORDER BY slug
        """))
        if set(redirects).intersection(redirects.values()):
            raise ValueError("Chained redirects detected")
        write_json(directory / "redirects.json", redirects)
        write_sql(db, directory / "catalog.sql.tmp")
        write_sql(db, directory / "fixture.sql", sample=True)
    path.replace(directory / "catalog.sqlite")
    (directory / "catalog.sql.tmp").replace(directory / "catalog.sql")
    write_json(directory / "manifest.json", manifest)
    write_json(directory / "counts.json", stats)
    return stats


def compare(db, previous):
    if not previous.is_file():
        raise ValueError("Previous catalog file missing")
    db.execute("ATTACH DATABASE ? AS previous", (str(previous),))
    delta = {}
    for operation, update, baseline in [("added", "main", "previous"), ("removed", "previous", "main")]:
        delta[operation] = [
            r[0]
            for r in db.execute(
                f"SELECT slug FROM {update}.wrecks EXCEPT SELECT slug FROM {baseline}.wrecks"
            )
        ]
    delta["changed"] = [
        r[0]
        for r in db.execute("""
        SELECT slug FROM main.wrecks JOIN previous.wrecks AS old USING(slug)
        WHERE wrecks.detail IS NOT old.detail OR wrecks.name IS NOT old.name
           OR wrecks.year IS NOT old.year OR wrecks.region IS NOT old.region
           OR wrecks.kind IS NOT old.kind OR wrecks.search IS NOT old.search
        ORDER BY slug""")
    ]
    return delta


def populate(db, rows, features, manifest):
    counts = {key: {"seen": 0, "accepted": 0} for key in manifest}
    db.executescript((HERE / "schema.sql").read_text())
    points = {}
    db.executemany("INSERT INTO wrecks VALUES (?,?,?,?,?,?,?)", generate(rows, features, counts, points))
    possible(db, points)
    db.executescript((HERE / "indexes.sql").read_text())
    if db.execute("PRAGMA quick_check").fetchone() != ("ok",):
        raise ValueError("SQLite database verification failed")
    active = " FROM wrecks WHERE json_type(detail,'$.redirect') IS NULL"
    regions = dict(db.execute("SELECT region,count(*)" + active + " GROUP BY region"))
    letters = dict(db.execute("SELECT substr(search,1,1),count(*)" + active + " GROUP BY 1"))
    pages = sum(regions.values())
    for key, source in manifest.items():
        if source.get("selected", source["total"]) != counts[key]["seen"]:
            raise ValueError("Row count changed for " + key + " " + str(counts[key]))
        if not source.get("license") or not source.get("licenseUrl"):
            raise ValueError("Missing terms for " + key)
        counts[key]["seen"] = source["total"]
        source["accepted"] = counts[key]["accepted"]
        counts[key]["excluded"] = source["total"] - source["accepted"]
    redirects = db.execute("SELECT count(*) FROM wrecks").fetchone()[0] - pages
    return {"redirects": redirects, "regions": regions, "letters": letters, "sources": counts, "total": pages}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--ie", type=Path, required=True)
    p.add_argument("--wiki", type=Path, required=True)
    p.add_argument("--ukho", type=Path, required=True)
    p.add_argument("--extras", type=Path)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument(
        "--previous", type=Path, help="Compare with a previous catalog.sqlite and block missing links"
    )
    args = p.parse_args()
    manifest = {k: v.copy() for k, v in SOURCES.items()}
    for key, source in manifest.items():
        if hashlib.sha256(getattr(args, key).read_bytes()).hexdigest() != source["sha256"]:
            p.error(
                "Unexpected file for "
                + key
                + ". Verify edition, count, license and SHA-256 before rebuilding."
            )
    readers = [irish(args.ie), ukho(args.ukho), wiki(args.wiki)]
    if args.extras:
        if __package__:
            from . import extra
        else:
            import extra
        readers.append(extra.extra(args.extras))
        manifest.update({k: v.copy() for k, v in extra.SOURCES.items()})
    features = json.loads((HERE / "features.json").read_text())
    print(build(args.out, itertools.chain(*readers), features, manifest, args.previous))


if __name__ == "__main__":
    main()
