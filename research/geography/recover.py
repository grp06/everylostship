"""Replay pinned inputs using the catalog's publication filters. Export only categories."""

import argparse
import collections
import csv
import gzip
import hashlib
import itertools
import re
import xml.etree.ElementTree as ET
from contextlib import closing

from common import (
    HERE,
    PUBLIC,
    ROOT,
    Path,
    atlas,
    build,
    catalog,
    check,
    db,
    export,
    extra,
    output_dir,
    read,
    rows,
    save,
    sha,
    writer,
)
from fetch import filename
from narrative import feature, fold, incident, parse, resolve

FIELDS = "slug reason clue relation lookup method area country".split()


def source_key(code, value):
    return hashlib.sha256(f"{code}:{value}".encode()).hexdigest()[:24]


def classify(value):
    text = fold(value)
    if not text or re.fullmatch(r"unknown.*|not known|n a|nil|unspecified|not recorded|unrecorded", text):
        return dict(reason="absent")
    if re.fullmatch(
        r"at sea.*|sea|open sea|coast of ireland|ireland|atlantic( ocean)?|ocean|missing|lost at sea.*", text
    ):
        return dict(reason="vague")
    if re.search(r"\b(voyage|bound|en route|sailed|passage|from .+ to)\b", text):
        return dict(reason="voyage")
    if re.search(r"\b(chart|possibly|probably|presumed|unconfirmed|believed|or)\b", text):
        return dict(reason="unclear")
    return dict(reason="incident_field", clue=feature(text))


def regional(folder):
    locations = collections.defaultdict(set)
    with (folder / "ns.csv").open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            key = "|".join((r["Vessel Name"], r["Date of Wreck"], r["Event"], r["Vessel Type"]))
            locations[source_key("ns", key)].add(r["Location of wreck"])
    status = {}
    for item in read(folder / "wa-data.json")["features"]:
        r = item["attributes"]
        status[source_key("wa", r["unique_num"])] = (
            "geometry_omitted" if r["protected"].startswith("Not protected") else "withheld"
        )
    for r in ET.parse(folder / "sa.xml").getroot().find("MaritimeRecords"):
        status[source_key("sa", r.findtext("MaritimeRecord_ID"))] = (
            "no_position" if r.findtext("IsInProtectedZone") == "No" else "withheld"
        )
    indexed = {r["key"]: r["_point"] for r in atlas.regional(folder)}
    for r in extra.extra(folder):
        k = r["key"]
        if r["source"] == "ns":
            values = locations[k]
            check(values, "Missing regional key")
            r["assessment"] = (
                classify(next(iter(values))) if len(values) == 1 else dict(reason="duplicate_conflict")
            )
        elif r["source"] != "fr":
            r["assessment"] = dict(reason=status[k])
        r["_point"] = indexed.get(k)
        yield r


# Resolve only explicit county qualifiers. These are modern contextual
# groupings for the Irish register, not political claims about the incident.
SOUTH = set(
    "carlow cavan clare cork donegal dublin galway kerry kildare kilkenny laois leitrim limerick longford louth mayo meath monaghan offaly roscommon sligo tipperary waterford westmeath wexford wicklow".split()
)
NORTH = set("antrim armagh down fermanagh londonderry tyrone".split())


def county(text):
    values = set(re.findall(r"\b(?:county|co) ([a-z]+)\b", fold(text)))
    if len(values) != 1 or re.search(r"[?/]|\b(?:possibly|nearer|between|or)\b", text, re.I):
        return ""
    value = next(iter(values))
    return "IE" if value in SOUTH else "GB" if value in NORTH else ""


def irish(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        for r, raw in zip(build.irish(path), csv.DictReader(f), strict=True):
            r["assessment"] = classify(raw["Place of Loss"])
            if r["assessment"]["reason"] == "incident_field":
                code = county(raw["Place of Loss"])
                if code:
                    r["assessment"].update(country=code, method="county_context")
            r["description"] = not raw["Description"].startswith(
                "We regret that we are unable to supply descriptive details"
            )
            r["zero"] = raw["DD_Lat"] == raw["DD_Long"] == "0"
            yield r


def original(main, ukho, output):
    folder = main.parent
    files = dict(ie=folder / "catalog-review/ie", wiki=folder / "catalog-review/wiki.gz", ukho=ukho)
    manifests = read(ROOT / "catalog/manifest.json")
    for c, path in files.items():
        check(sha(path) == manifests[c]["sha256"], c)
    import zipfile

    with zipfile.ZipFile(ukho) as archive, archive.open("Wrecks.txt") as stream:
        header = stream.readline().decode().strip().split("\t")
        malformed = set()
        for line in stream:
            values = line.decode().rstrip("\r\n").split("\t")
            if re.fullmatch(r"\d+ 60 [WE]", values[header.index("longitude")].strip('" ')):
                malformed.add(values[header.index("name")].strip('" '))
    redirects = read(ROOT / "catalog/redirects.json")
    observed = collections.Counter()
    mapped = collections.Counter()
    counts = collections.Counter()
    evidence = collections.defaultdict(dict)

    def record(slug, row, src):
        slug = redirects.get(slug, slug)
        code = src["id"]
        observed[code, slug, export.cell(src["name"]), src.get("date", "")] += 1
        if row.get("_point"):
            mapped[code, slug, *atlas.cell(*row["_point"])] += 1
            return
        if code == "wiki":
            return
        if code == "ie" and row["zero"]:
            counts["ie_zero_pair"] += 1
            counts["ie_descriptions" if row["description"] else "ie_boilerplate"] += 1
            if row["assessment"]["reason"] == "absent" and row["description"]:
                counts["ie_absent_with_description"] += 1
        if code == "ukho":
            check(row["name"] in malformed, "Unexpected invalid UKHO record")
        info = dict(reason="invalid_minutes") if code == "ukho" else row["assessment"]
        if slug in evidence[code] and info != evidence[code][slug]:
            info = dict(reason="duplicate_conflict")
        evidence[code][slug] = info

    stream = itertools.chain(
        irish(files["ie"]), build.wiki(files["wiki"]), build.ukho(ukho), regional(folder / "extras")
    )
    for _ in build.generate(
        stream, read(ROOT / "catalog/features.json"), collections.defaultdict(collections.Counter), {}, record
    ):
        pass
    for c, path in catalog():
        for r in rows(path):
            observed[c, r["slug"], r["name"], r["date"]] -= 1
        if c in evidence:
            with writer(output / (c + ".csv.gz"), FIELDS) as w:
                for slug, info in sorted(evidence[c].items()):
                    w.writerow(dict(slug=slug, **info))
    check(not any(observed.values()), "Public record alignment")
    with closing(db(main / "Atlas.sqlite")) as conn:
        check(
            mapped == collections.Counter(conn.execute("SELECT source,slug,y,x FROM atlas")),
            "Atlas alignment",
        )
    counts["replayed_cells"] = sum(mapped.values())
    return counts


def stories(cache, main, output):
    pins = read(HERE / "manifests/lists.json")
    by_url = collections.defaultdict(list)
    for r in rows(PUBLIC / "wiki.csv.gz"):
        if r["list_url"] in pins:
            by_url[r["list_url"]].append((r["slug"], (fold(r["name"]), r["date"])))
    gaz = collections.defaultdict(list)
    with closing(db(main / "World.sqlite")) as conn:
        for term, country, kind in conn.execute(
            "SELECT term,country,kind FROM gazetteer_terms JOIN gazetteer ON id=place"
        ):
            gaz[term].append((country, kind))
        meta = read(PUBLIC / "world/index.json")
        check(
            conn.execute("SELECT count(*) FROM gazetteer").fetchone()[0] == meta["cities"] + meta["waters"],
            "World database",
        )
    stats = collections.Counter()
    with writer(output / "wiki.csv.gz", FIELDS) as w:
        for url, pin in pins.items():
            if not pin.get("sha256"):
                continue
            f = filename(cache, url)
            text = gzip.decompress(f.read_bytes())
            check(hashlib.sha256(text).hexdigest() == pin["sha256"], url)
            narratives = collections.defaultdict(list)
            for key, desc in parse(text.decode()):
                narratives[key].append(desc)
            freq = collections.Counter(k for _, k in by_url[url])
            for slug, k in by_url[url]:
                if len(k[1]) != 10:
                    continue
                if freq[k] != 1 or len(narratives[k]) > 1:
                    info = dict(reason="ambiguous_identity")
                elif not narratives[k]:
                    info = dict(reason="row_not_found")
                else:
                    desc = narratives[k][0]
                    info = resolve(desc, gaz)
                    stats["linked_rows"] += 1
                    if info.get("method") == "historical":
                        name = incident(desc)[1]
                        hits = gaz.get(fold(name), [])
                        stats[
                            "historical_"
                            + (
                                "no_hit"
                                if not hits
                                else "wrong_modern_country"
                                if info["country"] not in {x[0] for x in hits}
                                else "compatible"
                            )
                        ] += 1
                w.writerow(dict(slug=slug, **info))
    return stats


def snapshot(main):
    with closing(db(main / "edition.sqlite")) as edition:
        import json

        pages = {
            r[0]
            for (block,) in edition.execute("SELECT payload FROM blocks WHERE hi GLOB 's|*'")
            for r in json.loads(block)
            if "redirect" not in r[-1]
        }
    check(pages == {r["slug"] for _, p in catalog() for r in rows(p)}, "Edition slug mismatch")
    return len(pages)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["main", "ukho", "cache", "out"]:
        parser.add_argument(name, type=Path)
    a = parser.parse_args()
    output_dir(a.out)
    save(
        a.out / "recovery.json",
        dict(
            original=original(a.main, a.ukho, a.out),
            narratives=stories(a.cache, a.main, a.out),
            edition_pages=snapshot(a.main),
        ),
    )
