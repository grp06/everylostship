"""Rebuild the interrupted newspaper study offline from its frozen inputs."""
import argparse
import hashlib
from pathlib import Path

import evidence
import snapshot


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def cache_key(folder):
    # The bibliography release already checks list pages, scan hints, UK
    # metadata and holdings. Pin LOC metadata and OCR inputs separately.
    files = {p.name: sha(p) for p in sorted((folder / "loc").glob("loc-*"))
             if p.suffix in (".json", ".ocr")}
    return snapshot.digest(snapshot.pack(files).encode())


def verify(db, pins):
    recorded = dict(db.execute("SELECT k,v FROM release"))
    for name in ("inputs", "pinnedStudies"):
        snapshot.require(recorded[name] == snapshot.pack(pins[name]), name + " changed")
    queries = {
        "lists": "SELECT count(*) FROM list_page",
        "links": "SELECT count(*) FROM ship_source",
        "ships": "SELECT count(DISTINCT ship) FROM ship_source",
        "press": """SELECT count(DISTINCT x.ship) FROM ship_source x
                    JOIN source s ON s.id=x.source WHERE s.kind='press'""",
        "cases": "SELECT count(*) FROM discussion",
        "observations": "SELECT count(*) FROM finding",
        "priority": """SELECT count(DISTINCT x.ship) FROM ship_source x
                       JOIN ship s ON x.ship=s.id WHERE s.tier='A'""",
    }
    actual = {name: snapshot.count(db, sql) for name, sql in queries.items()}
    snapshot.require(actual == pins["counts"], "Unexpected study totals: " + str(actual))
    return actual


def replay(index, cache, output):
    pins = snapshot.checked_json(snapshot.HERE / "replay.json")
    snapshot.require(sha(index) == pins["index"], "Document index differs from the study")
    archives = cache / "archives"
    snapshot.require(cache_key(archives) == pins["loc"], "Library of Congress input drift")

    def link(db, original):
        # Execute inside the disposable build. Publish the new local file
        # only after the bibliography and the separate readings both pass.
        db.executescript((snapshot.HERE / "evidence.sql").read_text())
        snapshot.record_release(db, **evidence.load(db, original, pins["pinnedStudies"]))
        print(verify(db, pins))

    snapshot.build(index, cache / "parsed", archives, output, linked=link)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("index", type=Path)
    parser.add_argument("cache", type=Path)
    parser.add_argument("output", type=Path)
    replay(**vars(parser.parse_args()))
