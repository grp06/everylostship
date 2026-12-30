"""Build the local lighthouse lookup from Tristan Hotham's Zenodo survey.

See lights.md for the pinned source, license and rebuild command.
"""

import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import zipfile


SHA256 = "3dbf73571d31cf74877b65139e81919e24838d6f98a6a5549057092a9b97154c"
OUTPUT = Path(__file__).resolve().parents[2] / "worker/tail-lights.json"
GENERIC = re.compile(r"(?:old |new |the )?(?:lighthouse|light|marine navigation beacon|beacon|Q\d+)", re.I)
UNRELATED = re.compile(r"\b(?:airport|aerobeacon|aeronautic|lightship|monument|church|fortress)\b", re.I)


def pack(record):
    name = record["name"].strip()
    if record["n_coords"] != "1" or not name or GENERIC.fullmatch(name) or UNRELATED.search(name):
        return
    lat, lon = float(record["lat"]), float(record["lon"])
    qid = record["qid"]
    if not (-90 <= lat <= 90 and -180 <= lon <= 180 and re.fullmatch(r"Q[1-9]\d*", qid)):
        raise ValueError(f"Invalid position or item ID for {name}")
    row = [lat, lon, int(qid[1:]), name]
    # 'year' alone is the earliest value, even when Wikidata gives several.
    # Retain only a single modern-era year. Some refer to a predecessor.
    years = record["year_all"]
    if re.fullmatch(r"\d{4}", years) and 1600 <= int(years) <= 2026:
        row.append(int(years))
    return row


def rebuild(archive):
    if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Expected the Zenodo archive for DOI 10.5281/zenodo.23857614")
    with zipfile.ZipFile(archive) as data, data.open("lighthouses/data/lighthouses.csv") as source:
        records = csv.DictReader(io.TextIOWrapper(source, encoding="utf-8", newline=""))
        rows = sorted(row for record in records if (row := pack(record)))
    if len({r[2] for r in rows}) != len(rows):
        raise ValueError("Duplicate Wikidata ID")
    OUTPUT.write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(rows)} lights, {sum(len(r) == 5 for r in rows)} dated, {OUTPUT.stat().st_size} bytes")


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("archive", type=Path, help="Pinned survey ZIP from Zenodo")
    rebuild(args.parse_args().archive)
