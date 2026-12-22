"""Build an independent, immutable edition. No network, owner or agent data."""

import argparse
import gzip
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
from collections import Counter
from contextlib import closing
from pathlib import Path
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
GEO = HERE.parent / "geography"
sys.path.insert(0, str(GEO))
from archives import key, lookup
from audit import ASK, MAN, atlas_rows, evidence_for, opportunity, uncertainty
from common import PUBLIC, ROOT, catalog, check, content_hash, read, rows, sha
from common import db as archive_db
from narrative import fold

SITE = "https://everylostship.com"
LINKS = "Metadata and source links only. Check the publisher’s terms before reusing content."
SCHEMA = (HERE / "schema.sql").read_text()
CASES = """import {cases, studies} from './public/cases.js'
import {connections} from './public/connections.js'
console.log(JSON.stringify({cases,studies,connections}))"""


def encode(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def token(prefix, *keys):
    return prefix + "-" + hashlib.sha256(encode(keys).encode()).hexdigest()[:24]


def vessel(name):
    return re.sub(r"^(ss|rms|mv|hms|uss|sv|fv|s s|m v) ", "", fold(name))


def compact(**fields):
    return {k: v for k, v in fields.items() if v is not None and v != ""}


def snapshot(replay):
    # Verify the unpacked bytes, not OS-dependent gzip headers. Never enumerate
    # an arbitrary input tree or publish replay rows.
    for name, digest in read(MAN / "replay.json").items():
        check(content_hash(replay / name) == digest, "Changed geographic snapshot: " + name)
    groups = {
        c: {r["slug"]: r for r in rows(replay / (c + ".csv.gz"))}
        for c in ("wiki", "ie", "ns", "ukho", "wa", "sa")
    }
    withheld = {s for group in groups.values() for s, r in group.items() if r["reason"] == "withheld"}
    check(len(withheld) == read(MAN / "audit.json")["restricted_pages"], "Withheld set")
    scans = {r["slug"]: r["scan"] for r in rows(replay / "leads.csv.gz")}
    check(not withheld.intersection(scans), "Restricted page")
    return groups, withheld, scans


def pdf_page(url, volumes):
    m = re.fullmatch(r"https://archive.org/download/HECCR1890/(\d{4})\.pdf#page=([1-9]\d*)", url)
    check(m and m[1] in volumes and int(m[2]) <= volumes[m[1]]["pages"], "Invalid return " + url)
    return m[1], int(m[2])


def brief(reason, r, primary):
    if r["status"] == "uncertain name":
        return "identify", "advanced"
    if reason in {"ambiguous_identity", "duplicate_conflict"}:
        return "namesakes", "advanced"
    if reason in {"invalid_minutes", "proposal", "unverified_link", "unclear", "voyage"}:
        return "interpretation", "advanced" if reason in {"voyage", "invalid_minutes"} else "standard"
    if reason in {"incident_field", "event_text"}:
        return "location", "guided" if primary else "standard"
    return "original", "advanced" if reason in {"partial_date", "row_not_found", "absent"} else "standard"


GUIDANCE = {
    "location": (
        "A source may describe the incident even though the catalog has no map cell.",
        "Find an explicit casualty clause and a second account. Report only a broad area.",
    ),
    "interpretation": (
        "An ambiguous reading could send later readers to the wrong place.",
        "Identify the subject, event and date. Distinguish a casualty from its voyage or rescue.",
    ),
    "original": (
        "An original notice could supply details the index omits.",
        "Trace the citation to a dated document and page. Check the event, spellings and publication date.",
    ),
    "namesakes": (
        "A shared name can conflate separate ships or events.",
        "Compare build year, tonnage, owner and event date. Record contradictions as well as matches.",
    ),
    "identify": (
        "A better identification would make other records searchable.",
        "Find a register and a dated account agreeing on at least two distinguishing details.",
    ),
    "date": (
        "The date of an incident can differ from its announcement or a later loss.",
        "Separate the event, publication and recovery dates. Cite a dated record for each claim.",
    ),
    "registration": (
        "Registration and flag can change during a vessel’s life.",
        "Find the dated register entry and distinguish registration from the incident location.",
    ),
    "coverage": (
        "Some catalog accounts for this region still lack mapped evidence.",
        "Choose a linked account, follow its source and record which years and sources you checked.",
    ),
}


class Index:
    def __init__(self, db):
        self.db = db
        self.exec = db.execute
        self.docs = {}
        self.urls = {}
        self.pages = set()
        self.volumes = read(ROOT / "research/archive/volumes.json")
        self.readings = read(HERE / "readings.json")
        self.pins = read(MAN / "lists.json")
        self.library = read(PUBLIC / "library.json")
        self.editions = {}
        self.returns = {}
        self.refs = set()
        self.notes = set()
        self.tasks = []
        self.ids = {}
        self.reviews = {item["slug"]: item for item in read(MAN / "review.json")}
        for reason, question in ASK.items():
            category = brief(reason, {"status": ""}, False)[0]
            self.exec("INSERT INTO prompt VALUES(?,?,?,?)", (reason, question, *GUIDANCE[category]))
        for category, (why, how) in GUIDANCE.items():
            self.exec("INSERT INTO prompt VALUES(?,?,?,?)", ("custom-" + category, "", why, how))

    def collection(self, code, **data):
        self.exec("INSERT INTO collection VALUES(?,?)", (code, encode(data)))

    def work(
        self,
        doc,
        code,
        title,
        url,
        kind,
        version,
        *,
        published=None,
        coverage=None,
        digest=None,
        rights=None,
        formats=(),
    ):
        check(
            urlsplit(url).scheme in {"https", "http"}
            and urlsplit(url).hostname
            and urlsplit(url).username is None,
            url,
        )
        if doc not in self.docs:
            check(url not in self.urls, "Original already registered as a document or representation")
            self.exec("INSERT INTO document VALUES(?,?,?,?,?)", (doc, code, title, url, kind))
            self.docs[doc] = (url, code, kind)
        check(self.docs[doc] == (url, code, kind), "Document ID collision")
        ed = token("ed", doc, version, digest)
        self.exec(
            "INSERT INTO edition VALUES(?,?,?,?,?,?,?)",
            (ed, doc, version, published, coverage, digest, rights),
        )
        for link, form, checksum in formats:
            self.link(link, ed, form, checksum)
        self.urls[url] = ed
        return ed

    def link(self, url, ed, form, checksum=None):
        check(
            urlsplit(url).scheme in {"https", "http"}
            and urlsplit(url).hostname
            and urlsplit(url).username is None,
            "Invalid link",
        )
        check(url not in self.urls, "Representation already registered")
        self.exec("INSERT INTO representation VALUES(?,?,?,?)", (url, ed, form, checksum))
        self.urls[url] = ed

    def leaf(self, ed, n, system="pdf"):
        if (ed, n) not in self.pages:
            self.exec("INSERT INTO leaf VALUES(?,?,?,?)", (ed, n, system, token("pg", ed, system, n)))
            self.pages.add((ed, n))

    def register_pages(self, ed, volume, folder):
        # IA hOCR page indexes use contiguous offsets from leaf zero. Read only
        # the boundary metadata. A plain transcript gives no such guarantee.
        if len(volume["files"]) != 2:
            return
        item = volume["url"].split("/")[-1]
        index = folder / (item + "_hocr_pageindex.json.gz")
        pin = volume["files"][1]
        check("pageindex" in pin["url"] and sha(index) == pin["sha256"], "Register drift: " + item)
        offsets = json.loads(gzip.decompress(index.read_bytes()))
        last = 0
        for n, (start, stop, *_) in enumerate(offsets):
            check(last == start <= stop, "Invalid register offset: " + item)
            last = stop
            self.leaf(ed, n, "ia-leaf")

    def sources(self, full, maib, registers):
        catalog_files = {f["id"]: f for f in read(PUBLIC / "index.json")["files"]}
        for source in self.library["catalog"]:
            code = source["id"]
            self.collection(code, **source)
            pin = catalog_files[code]
            self.editions[code] = self.work(
                "catalog-" + code,
                code,
                source["name"],
                source["source"],
                "dataset",
                pin["edition"],
                digest=pin["sha256"],
                formats=[(SITE + pin["url"], "catalog_extract", pin["sha256"])],
            )
        self.collection(
            "returns",
            name="Annual casualty returns",
            attribution=self.library["publisher"],
            source="https://archive.org/details/HECCR1890",
            license=LINKS,
        )
        for r in self.library["returns"]:
            y = str(r["year"])
            check(r["sha256"] == self.volumes[y]["sha256"] and r["pages"] == self.volumes[y]["pages"], y)
            ed = self.work(
                "return-" + y,
                "returns",
                "Lloyd’s casualty returns, " + y,
                r["pdf"],
                "annual_return",
                r["sha256"],
                coverage=y,
                digest=r["sha256"],
                formats=[
                    (r["pdf"], "pdf", r["sha256"]),
                    (r["text"], "ocr", None),
                    (r["scan"], "scan_template", None),
                    (r["text"].replace("/download/", "/stream/"), "ocr_viewer", None),
                ],
            )
            self.returns[y] = ed
            for number in range(1, r["pages"] + 1):
                self.leaf(ed, number)
        if not full:
            return
        self.collection(
            "register",
            name="Shipping registers",
            attribution=self.library["publisher"],
            source="https://archive.org/details/HECROS1764",
            license=LINKS,
        )
        for r in self.library["registers"]:
            files = [
                (f["url"], "page_index" if "pageindex" in f["url"] else "ocr", f["sha256"])
                for f in r["files"]
            ]
            ed = self.work(
                token("register", r["url"]),
                "register",
                r["title"],
                r["url"],
                "register",
                token("files", sorted(files)),
                coverage="-".join(map(str, r["years"])),
                rights=r["license"] or LINKS,
                formats=files,
            )
            if registers:
                self.register_pages(ed, r, registers)
        if registers:
            check(
                self.exec("SELECT count(*) FROM leaf WHERE system='ia-leaf'").fetchone()[0] == 282363,
                "Register leaf reconciliation",
            )
        for code, r in zip(("das", "mupc", "maib"), self.library["collections"], strict=True):
            self.collection(code, name=r["title"], source=r["url"], attribution=r["title"], license=LINKS)
            self.work("catalog-" + code, code, r["title"], r["url"], "dataset", "linked")
        publication = {}
        if maib:
            check(
                sha(maib) == "b92d4c2c3e828613ca0e05cbdf1be85026f07541f8a1596046a03309d633f121", "MAIB drift"
            )
            publication = {
                "https://www.gov.uk" + r["link"]: r["public_timestamp"][:10] for r in read(maib)["results"]
            }
        for r in self.library["reports"]:
            # The MAIB directory records occurrence, not publication.
            self.work(
                token("maib", r["url"]),
                "maib",
                r["title"],
                r["url"],
                "investigation",
                "linked",
                coverage=r["date"],
                published=publication.get(r["url"]),
            )
        self.collection(
            "external",
            name="Cited histories and reports",
            attribution="See original publisher",
            license=LINKS,
        )
        self.collection(
            "cases",
            name="Every Lost Ship research cases",
            source=SITE,
            attribution="Every Lost Ship",
            license=LINKS,
        )

    def article(self, url):
        if url in self.urls:
            return self.urls[url]
        check(url.startswith("https://en.wikipedia.org/wiki/List_of_shipwrecks"), url)
        pin = self.pins.get(url, {})
        rev = str(pin.get("revision") or "unversioned")
        forms = (
            []
            if rev == "unversioned"
            else [("https://en.wikipedia.org/w/index.php?oldid=" + rev, "revision", pin.get("sha256"))]
        )
        return self.work(
            token("list", url),
            "wiki",
            unquote(url.split("/")[-1]).replace("_", " "),
            url,
            "shipwreck_list",
            rev,
            digest=pin.get("sha256"),
            formats=forms,
        )

    def cite(self, sid, ed, basis, page=None, locator="", variant=None):
        check(page is None or (ed, page) in self.pages, "Page out of range")
        ref = (sid, ed, page, basis, locator, variant)
        if ref not in self.refs:
            self.exec("INSERT INTO citation VALUES(?,?,?,?,?,?)", ref)
            self.refs.add(ref)

    def url_ref(self, sid, url, label, basis="cited", published=None):
        m = re.fullmatch(r"(https://archive.org/details/[^/]+)/page/n(\d+)(?:/mode/1up)?", url)
        if "#page=" in url and "HECCR1890/" in url:
            year, n = pdf_page(url, self.volumes)
            self.cite(sid, self.returns[year], basis, n)
            return self.returns[year]
        if m:
            ed = self.urls.get(m[1]) or self.work(
                token("web", m[1]), "external", m[1].split("/")[-1], m[1], "periodical", "linked"
            )
            self.leaf(ed, int(m[2]), "ia-leaf")
            self.cite(sid, ed, basis, int(m[2]))
            return ed
        base, _, anchor = url.partition("#")
        if base.startswith("https://en.wikipedia.org/wiki/List_of_shipwrecks"):
            ed = self.article(base)
        else:
            ed = self.urls.get(base) or self.work(
                token("web", base), "external", label, base, "reference", "linked", published=published
            )
        if re.fullmatch(r"page=[1-9]\d*", anchor) and base.lower().endswith(".pdf"):
            n = int(anchor[5:])
            self.leaf(ed, n)
            self.cite(sid, ed, basis, n)
        else:
            self.cite(sid, ed, basis, locator=("#" + anchor) if anchor else "")
        return ed

    def reading(self, sid, ed, role, area, country, certainty, method, detail=None, page=None):
        note = (
            sid,
            ed,
            role,
            area or None,
            country or None,
            certainty,
            method,
            detail or None,
            token("pg", ed, "pdf", page) if page else None,
        )
        if note not in self.notes:
            self.exec("INSERT INTO interpretation VALUES(?,?,?,?,?,?,?,?,?)", note)
            self.notes.add(note)

    def subject(self, slug, kind, name, year, date=None, craft=None, cause=None, status=None, mapped=False):
        if slug not in self.ids:
            sid = len(self.ids) + 1
            self.exec(
                "INSERT INTO subject VALUES(?,?,?,?,?,?,?,?,?,?)",
                (
                    sid,
                    slug,
                    kind,
                    name,
                    int(year) if year else None,
                    date or None,
                    craft or None,
                    cause or None,
                    status or None,
                    mapped,
                ),
            )
            self.ids[slug] = sid
        return self.ids[slug]

    def task(
        self, slug, code, name, year, priority, category, level, reason, info, related=None, prefix="gap"
    ):
        self.tasks.append(
            (
                prefix + "-" + slug,
                self.ids[slug],
                self.ids.get(related),
                code,
                int(year) if year else None,
                vessel(name),
                priority,
                category,
                level,
                reason,
                encode(info),
            )
        )

    def combine_queues(self):
        # One gap per catalog page. Preserve every observation even if a
        # different collection has a stronger lead (e.g. SS Mont-Blanc).
        winners = {}
        for task in self.tasks:
            key, priority = task[0], task[6]
            if key not in winners:
                winners[key] = task
                continue
            check(priority and winners[key][6], "Duplicate editorial key")
            first, other = sorted((task, winners[key]), key=lambda t: (t[6], t[3], t[9]))
            detail = json.loads(first[-1])
            alternate = json.loads(other[-1])
            detail.setdefault("alsoQueued", []).extend(alternate.pop("alsoQueued", []))
            detail["alsoQueued"].append(
                {"collection": other[3], "priority": other[6], "reason": other[9], **alternate}
            )
            winners[key] = (*first[:-1], encode(detail))
        self.tasks = list(winners.values())

    def review(self, sid, r, ed, rev, queued):
        slug, verdict = r["slug"], rev["result"]
        check(rev["date"] == r["date"], slug)
        # These are editorial checks. Never attach the rejected scan as a ship citation.
        self.reading(sid, ed, "review", rev["area"], None, uncertainty("", verdict), verdict, rev["note"])
        if verdict == "wrong_ship":
            check(not rev["area"], slug)
        if rev.get("reference"):
            self.url_ref(
                sid,
                rev["reference"],
                "Review source for " + r["name"],
                "review_source",
                "2016-07-25" if slug == "captain-ufuk-2016-1b9a0a97ed64" else None,
            )
        if rev.get("investigation"):
            report = self.url_ref(sid, rev["investigation"], "Marine investigation of " + r["name"])
            if slug == "china-star-107-2016-723030d37926":
                self.leaf(report, 1)
                self.cite(sid, report, "review_source", 1)
        if slug == "captain-ufuk-2016-1b9a0a97ed64":
            self.reading(
                sid,
                self.urls[rev["reference"]],
                "date",
                None,
                None,
                "disputed",
                "department_of_finance",
                "The department gives 17 July 2016. Its notice appeared on 25 July.",
            )
        if slug == "alicia-1905-d6858547060d":
            park = self.url_ref(
                sid,
                "https://www.nps.gov/places/alicia.htm",
                "Alicia, US National Park Service",
                "review_source",
            )
            self.reading(
                sid,
                park,
                "date",
                None,
                None,
                "disputed",
                "national_park_service",
                "The Park Service gives 20 April 1905 for the grounding. Check the return’s date.",
            )
        if queued:
            return
        kind = {"wrong_ship": "namesakes", "date_conflict": "date"}.get(verdict, "interpretation")
        question = {
            "wrong_ship": "Which source identifies this vessel without relying on the rejected name match?",
            "date_conflict": "Do the dates describe different events, a publication delay or a transcription error?",
            "conflict": "Can the original records explain the disagreement? Keep conflicting readings separate.",
            "route": "Can an independent account establish what happened after departure?",
            "same_source": "Can you find an account independent of the return cited by the list?",
        }.get(verdict, "Can another independent record confirm the reported event and broad area?")
        self.task(
            slug,
            rev["collection"],
            r["name"],
            r["year"],
            None,
            kind,
            "advanced",
            "custom-" + kind,
            {"question": question, "finding": rev["note"], "review": verdict},
            prefix="review",
        )

    def report_links(self):
        # A report title mentioning a name on the same occurrence date is
        # a reading lead. Publication dates are never used as incident dates.
        reports = {}
        for r in self.library["reports"]:
            reports.setdefault(r["date"], []).append((" " + fold(r["title"]) + " ", self.urls[r["url"]]))
        for sid, name, day in self.exec("""SELECT id,name,date FROM subject WHERE kind='catalog'
                                         AND length(date)=10 AND year>=1912 ORDER BY id"""):
            if day not in reports:
                continue
            term = vessel(name)
            if len(term) >= 5 and term not in {"unknown", "unidentified"}:
                for title, ed in reports[day]:
                    if " " + term + " " in title:
                        self.cite(sid, ed, "report_candidate")

    def register_links(self, library):
        # Only emit links for openly licensed paginated volumes. A hit may
        # be an index entry or another ship. Never emit text from this FTS.
        check(
            sha(library) == "a0a30f88b9f6553ea3c02fe9918b4c0ab3a3372927cb6c17b3051839cadf9a62",
            "Check archive edition before using register leads",
        )
        eligible = {
            r["url"].split("/")[-1]: self.urls[r["url"]]
            for r in self.library["registers"]
            if r["license"] == "https://creativecommons.org/licenses/by-sa/4.0/" and len(r["files"]) == 2
        }
        with closing(archive_db(library)) as archive:
            for sid, name, year in self.exec("""SELECT s.id,s.name,s.year FROM subject s
                    JOIN citation c ON s.id=c.subject AND c.basis='ocr_candidate'
                    WHERE s.year<=1917 AND coalesce(s.status,'')!='uncertain name' ORDER BY s.id"""):
                term = vessel(name)
                if len(term) < 8 or not re.fullmatch(r"[a-z]+(?: [a-z]+){1,4}", term):
                    continue
                matches = {}
                for (raw,) in archive.execute(
                    """SELECT d.detail FROM words JOIN documents d ON words.rowid=d.id
                        WHERE words MATCH ? AND d.source='register' AND d.start BETWEEN ? AND ?""",
                    ('"' + term + '"', year - 2, year),
                ):
                    meta = json.loads(raw)
                    item = meta["item"]
                    if item in eligible and "leaf" in meta:
                        matches.setdefault(item, set()).add(meta["leaf"])
                for item, pages in sorted(matches.items()):
                    if len(pages) == 1:
                        self.cite(sid, eligible[item], "register_candidate", next(iter(pages)))

    def expand(self):
        for a in read(ROOT / "catalog/anomalies.json"):
            check(a["related"] in self.ids, "Missing comparison")
            kind = {"date": "date", "registry": "registration", "connection": "namesakes"}[a["topic"]]
            self.task(
                a["slug"],
                "ukho",
                a["name"],
                a["year"],
                None,
                kind,
                "advanced",
                "custom-" + kind,
                {"question": a["question"], "finding": a["reason"]},
                a["related"],
                "compare",
            )

        for r in read(ROOT / "catalog/features.json") + read(ROOT / "research/trial.json"):
            if r["slug"] in self.ids:
                for label, url in r["links"]:
                    self.url_ref(self.ids[r["slug"]], url, label, "study_citation")
        for r in read(ROOT / "research/prospective/results.json")["cases"]:
            if r.get("url") and r["slug"] in self.ids:
                self.url_ref(self.ids[r["slug"]], r["url"], r["name"], "study_citation")

        # An unlinked study is its own subject, never merged into a ship by a name match.
        for name, urls in self.library["studies"].items():
            m = re.fullmatch(r"(.+) \((\d{4})\)", name)
            sid = self.subject(token("study", name), "study", m[1] if m else name, m[2] if m else None)
            for url in urls:
                self.url_ref(sid, url, "Bibliographic reference for " + name, "study_topic")

        records = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", CASES], cwd=ROOT))
        for r in records["cases"]:
            slug = r["id"]
            sid = self.subject(slug, "case", r["name"], r["year"], r.get("date"), r.get("type"))
            for label, url in r["sources"]:
                self.url_ref(sid, url, label, "case_source")
            for _, label, _, url in records["studies"].get(slug, {}).get("sources", []):
                self.url_ref(sid, url, label, "case_source")
            if slug.startswith("loss-"):
                self.cite(sid, self.editions["ukho"], "catalog")
                self.reading(
                    sid, self.editions["ukho"], "context", r["region"], None, "catalog_context", "case_region"
                )
            related = records["connections"].get(slug, [])
            for candidate in related:
                check(candidate in self.ids, "Unknown comparison " + candidate)
                self.exec("INSERT INTO connection VALUES(?,?)", (sid, self.ids[candidate]))
            kind = "identify" if slug.startswith("loss-") else "interpretation"
            self.task(
                slug,
                "ukho" if kind == "identify" else "cases",
                r["name"],
                r["year"],
                None,
                kind,
                "advanced",
                "custom-" + kind,
                {"question": r["title"], "clues": r.get("anchors", [])},
                related[0] if len(related) == 1 else None,
                "case",
            )

        # A coverage problem is a catalog gap, not evidence of a local concentration of wrecks.
        for region, code, area in (("nova-scotia", "ns", "Nova Scotia"), ("ireland", "ie", "Ireland")):
            count = self.exec(
                """SELECT count(DISTINCT s.id) FROM subject s JOIN interpretation i
                ON i.subject=s.id WHERE i.role='context' AND i.area=? AND i.edition=? AND s.mapped=0""",
                (area, self.editions[code]),
            ).fetchone()[0]
            check(count, "Missing regional sample")
            sid = self.subject(region, "region", area, None)
            self.cite(sid, self.editions[code], "regional_sample")
            self.reading(sid, self.editions[code], "context", area, None, "catalog_context", "catalog_region")
            self.task(
                region,
                code,
                area,
                None,
                None,
                "coverage",
                "standard",
                "custom-coverage",
                {
                    "question": f"Which unmapped records in the {area} collection have independent local accounts?",
                    "finding": f"{count} catalog pages in this group have no published map cell.",
                    "explore": "/api/opportunities?role=context&collection="
                    + code
                    + "&type=location&area="
                    + area.replace(" ", "+"),
                },
                prefix="area",
            )

    def ingest(self, replay, priority_only, cache, ocr, maib, registers, library):
        groups, withheld, scans = snapshot(replay)
        _, mapped, _ = atlas_rows()
        check(not (priority_only and (maib or registers or ocr)), "Full-only inputs with priority build")
        check(not library or registers, "Supply register page indexes with the archive")
        self.sources(not priority_only, maib, registers)
        extra = {}
        if cache:
            from enrich import from_cache

            extra = from_cache(cache, self.pins)
        if ocr:
            check(sha(ocr) == read(MAN / "audit.json")["archive"]["ocr"], "Different OCR")
            frequency = Counter(key(r) for _, path in catalog() for r in rows(path))
            wanted = {k for k, n in frequency.items() if n == 1 and k[0] and len(k[1]) >= 6}
            additional = lookup(ocr, wanted)
        for code, path in catalog():
            for pos, r in enumerate(rows(path), 1):
                slug = r["slug"]
                if slug in withheld:
                    continue
                rev = self.reviews.get(slug, {})
                scan = scans.get(slug, "")
                queued = None
                if slug not in mapped:
                    clue = evidence_for(code, r, groups.get(code, {}))
                    queued = opportunity(r, clue, rev, scan, None, code)
                    if queued:
                        for field in ("area", "country", "relation", "clue", "lookup"):
                            queued.setdefault(field, "")
                elif ocr:
                    scan = additional.get(key(r))
                if priority_only and (not queued or queued["priority"] != "A"):
                    continue
                variant = None
                if slug in self.ids:
                    variant = encode(
                        compact(
                            name=r["name"],
                            date=r["date"],
                            craft=r["type"],
                            cause=r["cause"],
                            status=r["status"],
                        )
                    )
                sid = self.subject(
                    slug,
                    "catalog",
                    r["name"],
                    r["year"],
                    r["date"],
                    r["type"],
                    r["cause"],
                    r["status"],
                    slug in mapped,
                )
                ed = self.editions[code]
                self.cite(sid, ed, "catalog", locator=f"row-{pos}", variant=variant)
                if r["list_url"]:
                    ed = self.article(r["list_url"])
                    self.cite(sid, ed, "list")
                if r["region"]:
                    self.reading(
                        sid,
                        self.editions[code],
                        "context",
                        r["region"],
                        None,
                        "catalog_context",
                        "catalog_region",
                    )
                if scan and rev.get("result") != "wrong_ship":
                    y, page = pdf_page(scan, self.volumes)
                    self.cite(sid, self.returns[y], "ocr_candidate", page)
                if rev:
                    self.review(sid, r, ed, rev, queued)
                if not queued:
                    continue
                if queued["area"] or queued["country"]:
                    self.reading(
                        sid,
                        ed,
                        "incident" if queued["area"] else "context",
                        queued["area"],
                        queued["country"],
                        queued["uncertainty"] if queued["area"] else "county_context",
                        queued["method"],
                    )
                if queued["reason"] == "voyage":
                    self.reading(sid, ed, "route", None, None, "voyage_mention", "field_wording")
                if code == "wiki":
                    for role, area, country, method in extra.get(slug, ()):
                        if role == "incident" and (queued["area"] or queued["reason"] != "event_text"):
                            continue
                        self.reading(
                            sid,
                            ed,
                            role,
                            area,
                            country,
                            "regional_hypothesis"
                            if role == "incident"
                            else "registration_context"
                            if role == "registration"
                            else "voyage_context",
                            method,
                        )
                primary = queued["priority"] == "A"
                kind, level = brief(queued["reason"], r, primary)
                detail = compact(
                    field=queued["evidence_field"],
                    clue=queued["clue"],
                    relation=queued["relation"],
                    lookup=queued["lookup"],
                    question="Which register spelling and dated record identify this vessel?"
                    if kind == "identify"
                    else None,
                )
                if slug in self.readings["rows"]:
                    check(scan == self.readings["source"], "Reviewed page changed: " + slug)
                    area, question, *change = self.readings["rows"][slug]
                    self.reading(
                        sid,
                        self.returns[y],
                        "incident" if area else "date" if change else "review",
                        area,
                        None,
                        "single_reading" if area else "disputed" if change else "unknown",
                        "casualty_column",
                        question,
                        page,
                    )
                    detail["question"] = question
                    if change:
                        kind, level = change[0], "advanced"
                self.task(
                    slug,
                    code,
                    r["name"],
                    r["year"],
                    queued["priority"],
                    kind,
                    level,
                    queued["reason"],
                    detail,
                )
        self.combine_queues()
        check(
            sum(bool(t[6]) for t in self.tasks) == (877 if priority_only else 225011),
            "Unexpected queue count",
        )
        if not priority_only:
            check(len(self.ids) == 268139 - len(withheld), "Catalog reconciliation")
            self.expand()
            self.report_links()
            if library:
                self.register_links(library)
        # Dense ordinals only for seek pagination, clustered by usefulness. Never publish as IDs.
        self.tasks.sort(key=lambda t: (t[6] or "E", t[0]))
        self.db.executemany(
            "INSERT INTO opportunity VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
            ((i, *row) for i, row in enumerate(self.tasks, 1)),
        )
        self.tasks.clear()
        self.db.executescript(SCHEMA.split("-- indexes")[1])
        check(
            not self.exec("""SELECT 1 FROM opportunity o JOIN prompt p ON o.reason=p.reason
                 WHERE p.question='' AND coalesce(json_extract(o.info,'$.question'),'')='' LIMIT 1""").fetchone(),
            "Opportunity missing question",
        )
        # The sentinel is outside either page system. Avoid counting an entire
        # collection on every document request.
        for column in ("-1", "number"):
            clause = "" if column == "-1" else " WHERE number IS NOT NULL"
            self.exec(f"""INSERT INTO totals SELECT edition,{column},count(DISTINCT c.subject),count(*)
               FROM citation c JOIN subject s ON c.subject=s.id AND s.kind='catalog'
               {clause} GROUP BY 1,2""")
        expected = self.exec("""SELECT count(DISTINCT c.subject),count(DISTINCT l.id)
            FROM opportunity o JOIN citation c ON c.subject=o.subject JOIN leaf l USING(edition,number)
            WHERE o.priority='A' AND c.basis='ocr_candidate'""").fetchone()
        check(expected == (877, 473), f"Priority reconciliation: {expected}")
        check(not self.exec("PRAGMA foreign_key_check").fetchone(), "Orphaned entry")
        check(
            not self.exec("""SELECT 1 FROM interpretation i WHERE NOT EXISTS
            (SELECT 1 FROM citation c INDEXED BY citation_once LEFT JOIN leaf l USING(edition,number)
             WHERE c.subject=i.subject AND c.edition=i.edition AND (i.page IS NULL OR i.page=l.id))
             LIMIT 1""").fetchone(),
            "Interpretation lacks source",
        )
        facets = {
            field: dict(
                self.exec(f"SELECT {field},count(*) FROM opportunity WHERE {field} IS NOT NULL GROUP BY 1")
            )
            for field in ("collection", "type", "difficulty", "priority")
        }
        facets["area"] = dict(
            self.exec("""SELECT i.area,count(DISTINCT o.id) FROM interpretation i
            JOIN opportunity o ON o.subject=i.subject WHERE i.role IN ('incident','context','review')
            AND i.area IS NOT NULL GROUP BY i.area""")
        )
        metadata = {
            "version": 1,
            "facets": facets,
            "registerPages": bool(registers),
            "registerMatches": bool(library),
            "catalog": read(PUBLIC / "index.json")["edition"],
            "priorityOnly": priority_only,
            "enriched": bool(cache),
            "mappedReturns": bool(ocr),
            "maibDates": bool(maib),
            "pins": {
                k: sha(p)
                for k, p in {
                    "readings": HERE / "readings.json",
                    "schema": HERE / "schema.sql",
                    "builder": HERE / "indexer.py",
                    "enrichment": HERE / "enrich.py",
                    "audit": GEO / "audit.py",
                    "narrative": GEO / "narrative.py",
                    "archive": GEO / "archives.py",
                    "volumes": ROOT / "research/archive/volumes.json",
                    "anomalies": ROOT / "catalog/anomalies.json",
                    "features": ROOT / "catalog/features.json",
                    "cases": ROOT / "public/cases.js",
                    "connections": ROOT / "public/connections.js",
                    "trial": ROOT / "research/trial.json",
                    "results": ROOT / "research/prospective/results.json",
                    **({"archiveDb": library} if library else {}),
                    **({"ocr": ocr} if ocr else {}),
                    **({"maib": maib} if maib else {}),
                    "replay": MAN / "replay.json",
                    "review": MAN / "review.json",
                    "lists": MAN / "lists.json",
                    "library": PUBLIC / "library.json",
                    "catalog": PUBLIC / "index.json",
                    "atlas": PUBLIC / "atlas/index.json",
                }.items()
            },
            "counts": {
                name: self.exec("SELECT count(*) FROM " + name).fetchone()[0]
                for name in (
                    "document",
                    "edition",
                    "leaf",
                    "citation",
                    "subject",
                    "opportunity",
                    "connection",
                    "interpretation",
                    "collection",
                    "representation",
                    "totals",
                )
            },
        }
        self.exec("INSERT INTO snapshot VALUES('manifest',?)", (encode(metadata),))
        return metadata


def build(replay, output, priority_only=False, cache=None, ocr=None, maib=None, registers=None, library=None):
    check(not output.exists(), "Choose a new output filename")
    output.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as folder:
        path = Path(folder) / "index.sqlite"
        db = sqlite3.connect(path)
        try:
            db.executescript("PRAGMA foreign_keys=ON; PRAGMA temp_store=MEMORY; PRAGMA journal_mode=OFF;")
            db.executescript(SCHEMA.split("-- indexes")[0])
            manifest = Index(db).ingest(replay, priority_only, cache, ocr, maib, registers, library)
            db.commit()
            check(db.execute("PRAGMA quick_check").fetchone() == ("ok",), "Integrity check failed")
        finally:
            db.close()
        os.link(path, output)
    print(encode(manifest), sha(output), output.stat().st_size, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("replay", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--priority-only", action="store_true")
    parser.add_argument("--cache", type=Path, help="Pinned Wikipedia HTML cache")
    parser.add_argument("--ocr", type=Path, help="Pinned private OCR for additional mapped leads")
    parser.add_argument("--maib", type=Path, help="Pinned public MAIB feed")
    parser.add_argument("--registers", type=Path, help="Pinned register page indexes")
    parser.add_argument("--library", type=Path, help="Exact archived library.sqlite for register candidates")
    build(**vars(parser.parse_args()))
