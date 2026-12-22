"""Build a page audit and separately licensed research queues, fully offline."""

import argparse
import csv
import random
from collections import Counter, defaultdict

from common import (
    HERE,
    PUBLIC,
    ROOT,
    Path,
    catalog,
    check,
    content_hash,
    output_dir,
    read,
    rows,
    save,
    sha,
    writer,
)

MAN = HERE / "manifests"
ACCEPT = {"validated", "corroborated", "same_source"}
HOLD = {"wrong_ship", "date_conflict", "conflict", "route", "insufficient"}
ASK = {
    "proposal": "Does the original citation support this broad event area, including the historical meaning of the name?",
    "event_text": "Does the incident clause identify a landmark or water? Check namesakes and the original citation.",
    "unverified_link": "Can a contemporary source disambiguate the event landmark behind the unresolved link?",
    "voyage": "Is there evidence of a casualty separate from the voyage, rescue or last sighting?",
    "unresolved": "Which part of the account describes the casualty itself? Is an area stated?",
    "row_not_found": "Did the date, vessel spelling or entry change across list revisions?",
    "ambiguous_identity": "Which same-day entry matches the vessel type and event? Keep namesakes apart.",
    "list_not_sampled": "What loss area, if any, does the dated list entry and its citation explicitly report?",
    "partial_date": "Can a dated source distinguish this ship from other list entries before reading the location?",
    "incident_field": "Does the original incident field identify a non-sensitive broad area? Confirm against a second record.",
    "vague": "Does an independent report narrow this broad wording without using a voyage endpoint?",
    "absent": "Is a loss area stated in a separate notice or case history?",
    "duplicate_conflict": "Which conflicting register entry belongs to the dated vessel?",
    "unclear": "Can an independent report resolve the qualified wording?",
    "geometry_omitted": "Does a public history identify a broad loss region permitted for reuse?",
    "no_position": "Does the state register cite a separate public incident history?",
    "invalid_minutes": "Has the publisher corrected the invalid longitude minutes? Never silently carry or round them.",
}
FIELDS = "slug name date type cause status region period reason clue relation lookup method area country uncertainty review priority scan evidence_field question page list_url revision source_url attribution license license_url".split()


def period(year):
    if not year:
        return "undated"
    return next(
        label
        for end, label in [
            (1700, "before 1700"),
            (1800, "1700-1799"),
            (1850, "1800-1849"),
            (1890, "1850-1889"),
            (1914, "1890-1913"),
            (1919, "1914-1918"),
            (1939, "1919-1938"),
            (1946, "1939-1945"),
            (2000, "1946-1999"),
            (10000, "2000 onward"),
        ]
        if int(year) < end
    )


def holdout(evidence, mapped):
    ratings = {r["slug"]: r for r in read(MAN / "holdout.json")}
    result = defaultdict(Counter)
    for method, n in [("historical", 6), ("landmark", 15), ("water", 12)]:
        possible = sorted(s for s, r in evidence.items() if s not in mapped and r["method"] == method)
        for s in random.Random(1221).sample(possible, n):
            r = ratings.pop(s)
            label = evidence[s]["area"]
            result[method]["exact" if r["reader_1"] == r["reader_2"] == label else "review"] += 1
    check(not ratings, "Holdout selection changed")
    return result


def uncertainty(reason, review):
    if reason == "mapped":
        return "documented_cell"
    if review == "route":
        return "voyage_only"
    if review in HOLD or reason == "withheld":
        return "withheld"
    if review in ACCEPT:
        return "reported_area"
    if reason == "proposal":
        return "regional_hypothesis"
    if reason == "voyage":
        return "voyage_mention"
    return "unknown"


def atlas_rows():
    index = read(PUBLIC / "atlas/index.json")
    mapped = set()
    observed = Counter()
    for i in index["sources"]:
        if i["indexed"]:
            f = ROOT / "public" / i["mapFile"].lstrip("/")
            check(sha(f) == i["mapSha256"], "Atlas digest")
            n = 0
            for r in rows(f):
                check(r["source"] == i["id"] and float(r["cell_degrees"]) == 0.25, "Unexpected map entry")
                mapped.add(r["slug"])
                observed[i["id"], r["slug"]] += 1
                n += 1
            check(n == i["located"], "Source map count")
    check(
        len(mapped) == index["mappedPages"] and sum(observed.values()) == index["mappedRecords"],
        "Atlas totals",
    )
    return index, mapped, observed


def opportunity(r, info, review, scan, revision, code):
    reason = info["reason"]
    state = review.get("result", "")
    if reason == "withheld" or state in HOLD | ACCEPT:
        return
    if scan and reason in ("proposal", "incident_field", "event_text"):
        priority = "A"
    elif scan or reason in ("proposal", "incident_field"):
        priority = "B"
    elif reason in (
        "event_text",
        "unverified_link",
        "list_not_sampled",
        "invalid_minutes",
        "duplicate_conflict",
    ):
        priority = "C"
    else:
        priority = "D"
    q = ASK[reason]
    if scan:
        q = (
            "Does the return match the full name, event day and ship type? Read the casualty column separately from the voyage. "
            + q
        )
    field = {
        "wiki": "Dated list entry" if reason != "partial_date" else "List identity and date",
        "ns": "Location of wreck",
        "ie": "Place of Loss",
        "sa": "Register history",
        "wa": "Public incident history",
        "ukho": "Publisher correction",
    }[code]
    return dict(
        evidence_field=field,
        **{k: r[k] for k in FIELDS if k in r},
        **{k: v for k, v in info.items() if k != "slug"},
        priority=priority,
        review=state,
        question=q,
        period=period(r["year"]),
        scan=scan,
        uncertainty=uncertainty(reason, state),
        revision=revision or "",
        page="https://everylostship.com/wrecks/" + r["slug"],
    )


def evidence_for(c, r, evidence):
    info = evidence.get(r["slug"])
    if info:
        return info
    check(c == "wiki", "Missing recovery for " + r["slug"])
    return dict(reason="partial_date" if len(r["date"]) != 10 else "list_not_sampled")


def bucket(values):
    nonempty = set(values) - {""}
    return next(iter(nonempty)) if len(nonempty) == 1 else "mixed" if nonempty else "unknown"


def run(derived, out):
    check(out.resolve() != derived.resolve(), "Keep intermediate and release files separate")
    for file, digest in read(MAN / "replay.json").items():
        check(content_hash(derived / file) == digest, "Evidence differs from reviewed snapshot: " + file)
    output_dir(out)
    index, mapped, observed = atlas_rows()
    sources = {i["id"]: i for i in read(PUBLIC / "index.json")["files"]}
    pins = read(MAN / "lists.json")
    facts = read(MAN / "review.json")
    reviews = {x["slug"]: x for x in facts}
    scans = {r["slug"]: r["scan"] for r in rows(derived / "leads.csv.gz")}
    restricted = {
        r["slug"] for c in ("sa", "wa") for r in rows(derived / (c + ".csv.gz")) if r["reason"] == "withheld"
    }
    check(not restricted.intersection(scans), "Restricted scan link")
    summary = dict(
        edition=index["edition"],
        sources={},
        review=Counter(x["result"] for x in facts),
        web=Counter(x["web"] for x in facts[1:]),
        checks=read(derived / "checks.json"),
        recovery=read(derived / "recovery.json"),
        archive=read(derived / "archive.json"),
    )
    summary["restricted_pages"] = len(restricted - mapped)
    pages = {}
    gap = defaultdict(Counter)
    validated = defaultdict(list)
    found = set()
    review_rows = []
    for c, path in catalog():
        info = sources[c]
        stats = Counter(input=info["total"])
        summary["sources"][c] = stats
        evidence = {r["slug"]: r for r in rows(derived / (c + ".csv.gz"))} if c != "fr" else {}
        if c == "wiki":
            summary["holdout"] = holdout(evidence, mapped)
        local = set()
        with writer(out / (c + ".csv.gz"), FIELDS) as target:
            for r in rows(path):
                s = r["slug"]
                stats["observations"] += 1
                if s not in local:
                    local.add(s)
                    stats["mapped_pages" if s in mapped else "gap_pages"] += 1
                if observed[c, s]:
                    stats["mapped_observations"] += 1
                    observed[c, s] -= 1
                year = period(r["year"])
                if s in mapped:
                    reason = "mapped"
                    data = {}
                else:
                    data = evidence_for(c, r, evidence)
                    reason = data["reason"]
                country = data.get("country", "")
                basis = "proposed_landmark" if country else "unknown"
                if data.get("method") == "county_context":
                    basis = "county_context"
                if c in ("sa", "wa", "fr") or (c == "ns" and r["region"] == "Nova Scotia"):
                    country = {"sa": "AU", "wa": "AU", "fr": "FR", "ns": "CA"}[c]
                    basis = "catalog_context"
                entry = (year, reason, country, basis, c)
                if s in pages:
                    pages[s].append(entry)
                else:
                    pages[s] = [entry]
                if s in mapped:
                    continue
                gap[c][reason] += 1
                rev = reviews.get(s, {})
                revision = pins.get(r["list_url"], {}).get("revision")
                scan = scans.get(s, "")
                if s in restricted:
                    check(not rev, "Protected review")
                    continue
                if rev:
                    check(rev["date"] == r["date"] and rev["collection"] == c and s not in found, s)
                    found.add(s)
                    outcome = rev["result"]
                    if "return_page" in rev:
                        check(
                            (not scan if outcome == "wrong_ship" else rev["return_page"] == scan),
                            "OCR regression " + s,
                        )
                    check(bool(rev["area"]) == (outcome in ACCEPT), "Invalid review " + s)
                    result = dict(
                        rev,
                        name=r["name"],
                        source=r["list_url"] or r["source_url"],
                        revision=revision,
                        uncertainty=uncertainty(reason, outcome),
                        method=data.get("method", ""),
                        existing_region=r["region"],
                        license=r["license"],
                        license_url=r["license_url"],
                        attribution=r["attribution"],
                    )
                    review_rows.append(result)
                    if outcome in ACCEPT:
                        validated[c].append(result)
                for key in ("method", "lookup", "clue"):
                    if data.get(key):
                        stats[key + " / " + data[key]] += 1
                if scan:
                    stats["scan_hits"] += 1
                candidate = opportunity(r, data, rev, scan, revision, c)
                if candidate:
                    target.writerow(candidate)
                    stats["queue_" + candidate["priority"]] += 1
                    if scan:
                        stats["queued_scans"] += 1
        check(stats["observations"] == info["rows"], "Source coverage")
    check(not any(observed.values()) and found == set(reviews), "Missing map or review slug")
    check(
        len(pages) == index["pages"]
        and sum(i["observations"] for i in summary["sources"].values()) == index["records"],
        "Page totals",
    )
    breakdown = defaultdict(Counter)
    for s, group in pages.items():
        y, reason, country, basis, c = (bucket(col) for col in zip(*group))
        status = "mapped" if s in mapped else "gap"
        for k in ["total", "period / " + y, "country / " + basis + " / " + country, "collection / " + c]:
            breakdown[k][status] += 1
        if status == "gap":
            if s in restricted:
                reason = "withheld"
            breakdown["reason / " + reason][status] += 1
        state = uncertainty(reason, reviews.get(s, {}).get("result", ""))
        breakdown["uncertainty / " + state][status] += 1
    for country, count in summary["checks"]["cell_context"]["pages"].items():
        breakdown["mapped cell boundary / " + country]["mapped"] = count
    summary.update(breakdown=breakdown, unmapped_observations=gap)
    save(out / "audit.json", summary)
    save(out / "review.json", review_rows)
    save(out / "validated.json", validated)
    save(out / "sources.json", sources)
    with (out / "coverage.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["group", "mapped_pages", "gap_pages", "total_pages"])
        for k, v in sorted(breakdown.items()):
            w.writerow([k, v["mapped"], v["gap"], sum(v.values())])
    save(
        out / "manifest.json",
        {p.name: sha(p) for p in sorted(out.iterdir()) if p.is_file() and p.name != "manifest.json"},
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("derived", type=Path)
    parser.add_argument("out", type=Path)
    run(**vars(parser.parse_args()))
