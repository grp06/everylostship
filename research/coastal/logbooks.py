"""Build the offline logbook index. See logbooks.md for attribution and limits."""

import argparse
from collections import Counter, defaultdict
from datetime import date
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import subprocess
import urllib.parse
import urllib.request
import zipfile

OUTPUT = Path(__file__).resolve().parents[2] / "worker/tail-logs.json"
SERIES = "https://ws.pangaea.de/oai/provider?verb=GetRecord&metadataPrefix=pan_md&identifier=oai:pangaea.de:doi:10.1594/PANGAEA.611088"
ARCHIVE = "https://hs.pangaea.de/Projects/CLIWOC/CLIWOC21.zip"
IMMA_SHA = "b75af7c2bd0ea9a48fef9e3ee730cb1d23855393b3aa6054fe6a3c995f8212db"
MEMBERS_SHA = "a0a100cc648d3d17dc4920132e009d6ce01c30cbf33c87b52ad3b8408b68546e"
METADATA_SHA = "c7a48d0195cd0d4a3ee3151c04b20a52386c8153924a2619215f66cb4dd626cb"
TITLE = re.compile(r"Meteorological observations during (.+?) cruise(.*?) started at "
                   r"(\d{4}-\d\d-\d\d)(?:, Version \d+)?")
UNNAMED = re.compile(r"UNKNOWN|DESCONOCIDO|INCONNU|NO\. |\?")


def cached(path, url):
    if not path.exists():
        request = urllib.request.Request(url, headers={
            "User-Agent": "EveryLostShip-coastal-discovery/1.0 (historical research, https://everylostship.com)"
        })
        with urllib.request.urlopen(request, timeout=120) as response:
            data = response.read()
        path.write_bytes(data)
        return data
    return path.read_bytes()


def catalog(folder):
    # Intersect DataCite's public metadata with the exact PANGAEA series.
    # Never trust a numeric DOI range alone to identify a related voyage.
    series = cached(folder / "series-doc", SERIES).decode()
    children = re.search('key="collectionChilds" value="(.*?)"', series)[1]
    members = sorted(int(s[1:]) for s in children.split(","))
    if sha256(json.dumps(members).encode()).hexdigest() != MEMBERS_SHA:
        raise ValueError("Unexpected CLIWOC collection membership")
    members = set(members)
    rows = {}
    # Six disjoint batches, each below DataCite's 1,000-record page limit.
    for group in ["743-745-746-748-753", "747", "749", "750", "751", "752"]:
        query = " OR ".join(f"doi:10.1594/pangaea.{n}*" for n in group.split("-"))
        if "-" in group:
            query = f'relatedIdentifiers.relatedIdentifier:"10.1594/pangaea.611088" AND ({query})'
        url = "https://api.datacite.org/dois?" + urllib.parse.urlencode({
            "query": query, "page[size]": 1000, "fields[dois]": "doi,titles,geoLocations",
        })
        results = json.loads(cached(folder / f"unfiltered-{group}.json", url))
        if results["meta"]["totalPages"] > 1:
            raise ValueError("Split the DOI batch before paging DataCite")
        for entry in results["data"]:
            number = int(entry["id"].split(".")[-1])
            if number not in members:
                continue
            data = entry["attributes"]
            title = TITLE.fullmatch(data["titles"][0]["title"])
            geo = data["geoLocations"]
            if not title or len(geo) != 1 or "geoLocationBox" not in geo[0]:
                continue
            box = geo[0]["geoLocationBox"]
            bounds = tuple(round(float(box[k]), 2) for k in (
                "southBoundLatitude", "northBoundLatitude", "westBoundLongitude", "eastBoundLongitude",
            ))
            rows[number] = (title[1], date.fromisoformat(title[3]), bounds, title[2])
    # Hash only the metadata used here. Search order and unrelated DOIs can change.
    canonical = [[k, rows[k][0], str(rows[k][1]), rows[k][2], rows[k][3]] for k in sorted(rows)]
    payload = json.dumps(canonical, separators=(",", ":"), ensure_ascii=False)
    if sha256(payload.encode()).hexdigest() != METADATA_SHA:
        raise ValueError("Verify the voyage metadata before updating the index")
    return rows


def logbooks(folder):
    path = folder / "CLIWOC21.zip"
    if sha256(cached(path, ARCHIVE)).hexdigest() != IMMA_SHA:
        raise ValueError("Expected CLIWOC 2.1 from PANGAEA.743343")
    logs = defaultdict(list)
    with zipfile.ZipFile(path) as file, file.open("CLIWOC21.txt") as source:
        # Fixed-width cp1252. A few free-text fields contain stray returns.
        for number in range(1, 287_115):
            r = source.read(8571)
            if r[-2:] != b"\r\n":
                raise ValueError(f"Misaligned IMMA record {number}")
            try:
                day = date(int(r[:4]), int(r[4:6]), int(r[6:8]))
                lat = int(r[12:17]) / 100
                lon = ((int(r[17:23]) + 18000) % 36000 - 18000) / 100
            except ValueError:
                continue
            ship = r[705:735].decode("cp1252").strip()
            # Keep all positions for matching the voyage's published bounds.
            # The filters below apply only to the individual entries we show.
            original = r[652:654] == b" 2" and r[654:662].replace(b" ", b"0") == day.strftime("%Y%m%d").encode()
            methods = r[388:392]
            wind = int(r[46:49].strip() or -1)
            weather = int(r[8541:8548], 2)
            logs[r[34:43]].append((number, day, lat, lon, ship, original, methods, wind, weather))
    return logs


def key(name):
    return re.sub(r"[ .']", "", name.upper())


def voyages(logs, records):
    starts = defaultdict(list)
    for doi, (name, day, bounds, _) in records.items():
        if not UNNAMED.search(name.upper()):
            starts[key(name), day].append((doi, bounds))
    for log in logs.values():
        for i, entry in enumerate(log):
            ship, day = entry[4], entry[1]
            if not ship or UNNAMED.search(ship):
                continue
            for doi, bounds in starts.get((key(ship), day), []):
                south, north, west, east = bounds
                # A date and name alone can match a different voyage. Keep
                # only prefixes which attain all four published extremes.
                batch = []
                for row in log[i:]:
                    if batch and not 1 <= (row[1] - batch[-1][1]).days <= 7:
                        break
                    if row[4] != ship or not (south <= row[2] <= north and west <= row[3] <= east):
                        break
                    batch.append(row)
                    if len(batch) >= 2 and all(any(q[k] == v for q in batch)
                                               for k, v in zip((2, 2, 3, 3), bounds)):
                        yield doi, batch
                        break


def separation(left, right):
    a, b = math.radians(left[2]), math.radians(right[2])
    dl = math.radians(left[3] - right[3])
    h = math.sin((a - b) / 2)**2 + math.cos(a) * math.cos(b) * math.sin(dl / 2)**2
    return 12742 * math.asin(math.sqrt(min(h, 1)))


def build(folder):
    records = catalog(folder)
    tracks = list(voyages(logbooks(folder), records))
    sources = Counter(d for d, _ in tracks)
    hits = Counter(q[0] for _, track in tracks for q in track)
    locations = {}
    for doi, track in tracks:
        if sources[doi] != 1:
            continue
        for i, row in enumerate(track):
            number, day, lat, lon, ship, original, methods, wind, weather = row
            if not original or not 1750 <= day.year <= 1854 or hits[number] != 1:
                continue
            # Use observed components (2) only, or accept one dead-reckoned
            # component (1) next to an independent two-component observation.
            if methods not in (b" 2 2", b" 1 2", b" 2 1"):
                continue
            adjacent = [q for q in track[max(0, i-1):i+2] if abs((q[1]-day).days) == 1]
            if not adjacent or any(separation(row, q) > 485 for q in adjacent):
                continue
            estimated = methods != b" 2 2"
            if estimated and not any(q[6] == b" 2 2" for q in adjacent):
                continue
            if not weather and not 1 <= wind <= 362:
                continue
            # One real entry per 0.1-degree cell. Never use a cell center.
            cell = (math.floor(lat * 10), math.floor(lon * 10))
            rank = (estimated, not weather, number)
            if cell not in locations or rank < locations[cell][0]:
                locations[cell] = (rank, (lat, lon, doi, int(day.strftime("%Y%m%d")), wind, weather, int(estimated)))
    bands = defaultdict(list)
    ships = {}
    # Share the atlas's binary shoreline decoder. Retain original daily
    # coordinates throughout. Only far offshore entries may be dropped.
    sample = sorted(row for _, row in locations.values())
    coastal = subprocess.run(["node", str(Path(__file__).with_name("logbook-coast.mjs"))],
                             input=json.dumps(sample), text=True, capture_output=True, check=True)
    rows = json.loads(coastal.stdout)
    for row in rows:
        lat, _, doi = row[:3]
        if doi not in ships:
            ship, _, _, route = records[doi]
            name = ship.title() if ship.isupper() else ship
            legs = route.removeprefix(" from ").split(" to ")
            valid = (len(legs) == 2 and legs[0] != legs[1] and
                     all(re.fullmatch(r"[A-Za-zÀ-ÿ '.-]+", p) and
                         not re.search("Unknown|Coastal|Desconocido|Inconnu|Onbekend", p, re.I) for p in legs))
            ships[doi] = [name, *("UK" if leg == "Uk" else leg for leg in legs)] if valid else [name]
        bands[math.floor(lat)].append(row)
    # Each latitude band is a string so a cold worker parses only nearby rows.
    data = {"ships": ships, "bands": {k: json.dumps(v, separators=(",", ":")) for k, v in bands.items()}}
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(rows)} entries from {len(ships)} voyages, {len({t[0] for t in ships.values()})} names, "
          f"{OUTPUT.stat().st_size} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path, help="Directory for pinned downloads")
    folder = parser.parse_args().cache
    folder.mkdir(parents=True, exist_ok=True)
    build(folder)
