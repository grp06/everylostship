"""Build compact navigation-history sources. See navigation.md for URLs and credits."""

import csv
from datetime import date
import io
import math
import os
import sqlite3
import unicodedata
from zipfile import ZipFile
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
import re
import sys

source = Path(sys.argv[1])


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save(name, rows):
    rows.sort()
    output = Path("worker/tail-" + name + ".json")
    output.write_text(json.dumps(rows, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(output, len(rows), "rows", digest(output))


def ports():
    snapshot = source / "wpi-all"
    data = json.loads(snapshot.read_bytes())
    rows = [item["attributes"] for item in data["features"]]
    assert len(rows) == 3807 and not data.get("exceededTransferLimit")
    # An ambiguous index number cannot be used to open an individual entry.
    counts = Counter(row["World_Port_Index_Number"] for row in rows)
    for r in rows:
        number, label = r["World_Port_Index_Number"], r["Main_Port_Name"].strip()
        if counts[number] != 1 or not label or not isinstance(number, int) or number <= 0:
            continue
        lat, lon = r["Latitude"], r["Longitude"]
        assert -90 <= lat <= 90 and -180 <= lon <= 180
        yield [lat, lon, number, label]


def tracks():
    # Use a single retrospective track per cyclone. Exclude spurs, forecasts,
    # provisional seasons and unnamed systems. Positions can be interpolated.
    with (source / "ibtracs-data").open(encoding="utf-8-sig", newline="") as csvfile:
        events = csv.DictReader(csvfile)
        next(events)  # units
        for row in events:
            if row["TRACK_TYPE"] != "main" or row["NATURE"] != "TS":
                continue
            if int(row["SEASON"]) > 2024 or row["ISO_TIME"][:4] > "2024":
                continue
            land = row["DIST2LAND"].strip()
            if not land or not 0 <= int(land) <= 70:
                continue
            name = row["NAME"].strip()
            if not re.fullmatch("[A-Z][A-Z -]{1,30}", name) or name in ("UNNAMED", "UNKNOWN", "NONAME"):
                continue
            sid = row["SID"]
            assert re.fullmatch(r"[0-9]{7}[NS][0-9]{5}", sid)
            lat, lon = float(row["LAT"]), float(row["LON"])
            # Tracks crossing the date line may use longitudes above 180.
            assert -90 <= lat <= 90 and -360 <= lon <= 360
            if lon > 180:
                lon -= 360
            if lon < -180:
                lon += 360
            lon = round(lon, 6)
            yield [lat, lon, sid, name.title(), row["ISO_TIME"][:10]]


def gauges():
    # NOAA measurement types 1, 2, 4, 5 and 8. Keep one station per source
    # point and one field account per quarter-degree box to bound the index.
    # The box is only for downsampling. Never use its center as a location.
    priority = {1: 1, 2: 0, 4: 2, 5: 3, 8: 4}
    records = {}
    received = set()
    for page in range(1, 157):
        chunk = json.loads((source / "hazel" / f"{page}.json").read_bytes())
        assert chunk["page"] == page and chunk["totalItems"] == 31194
        for r in chunk["items"]:
            assert r["id"] not in received
            received.add(r["id"])
            lat, lon = r.get("latitude"), r.get("longitude")
            if not lat or not lon or not r.get("locationName") or not r.get("tsunamiEventId"):
                continue
            if not r.get("publish") or r.get("sourceEventValidity") != 4 or r.get("doubtful") != "n":
                continue
            kind = r.get("typeMeasurementId")
            if kind not in priority or not 1600 <= r.get("year", 0) <= 2025:
                continue
            # Without a reported height we cannot ask about the measurement.
            if not 0 < (r.get("runupHt") or 0) < 100:
                continue
            label = r["locationName"].strip()
            if not 2 <= len(label) <= 68:
                continue
            assert -90 <= lat <= 90 and -180 <= lon <= 180
            key = ("station", lat, lon) if kind == 2 else ("field", round(lat * 4), round(lon * 4))
            row = [lat, lon, r["id"], label, r["year"], kind]
            choice = (r["year"], priority[kind], r["id"], row)
            records[key] = max(choice, records.get(key, ()))
    assert len(received) == 31194
    return [choice[-1] for choice in records.values()]


def table(filename, prefix):
    with ZipFile(source / filename) as z:
        entry, = [name for name in z.namelist() if Path(name).name.startswith(prefix)]
        with io.TextIOWrapper(z.open(entry), encoding="utf-8-sig") as f:
            yield from csv.DictReader(f, delimiter="\t")


def fold(label):
    return "".join(c for c in unicodedata.normalize("NFKD", label.casefold()) if not unicodedata.combining(c))


def logbook_towns():
    # Some positions are interpolated, even on land. Require that the text
    # independently names the town. No inferred port calls, tracks or damage.
    ships = {r["voyageID"]: r["vessel"].strip() for r in table("aowv.zip", "voyages_")}
    cities = defaultdict(list)
    path = Path(os.environ.get("WORLD_FILE", "World.sqlite")).resolve().as_uri()
    with sqlite3.connect(path + "?mode=ro", uri=True) as world:
        for r in world.execute("SELECT id,name,country,lat,lon FROM gazetteer WHERE kind='city' ORDER BY id"):
            cities[fold(r[1])].append(r)

    found = {}
    for r in table("aowl.zip", "aowl_"):
        label = r["Place"].strip()
        if len(label) < 4 or label == "NULL" or fold(label) not in cities:
            continue
        ref = r["VoyageID"]
        name = ships.get(ref)
        if not name or "unknown" in name.lower() or not re.fullmatch(r"AV[0-9]{5}", ref):
            continue
        if r["Source"] not in ("CoML", "Maury", "Townsend"):
            continue
        try:
            lat, lon = float(r["Lat"]), float(r["Lon"])
            day = date(int(r["Year"]), int(r["Month"]), int(r["Day"]))
        except ValueError:
            continue
        if not 1700 <= day.year <= 1925 or not -90 <= lat <= 90 or not -180 <= lon <= 180:
            continue
        def nearby(town):
            a, b = math.radians(lat), math.radians(town[3])
            h = math.sin((a-b)/2)**2 + math.cos(a)*math.cos(b)*math.sin(math.radians(lon-town[4])/2)**2
            return h <= math.sin(25/12742)**2

        hits = [town for town in cities[fold(label)] if nearby(town)]
        if len(hits) == 1:
            key, town, country, _, _ = hits[0]
            found.setdefault(key, [town, country, label, name, ref, day.isoformat(), r["Source"]])
    return dict(sorted(found.items()))


if __name__ == "__main__":
    save("ports", list(ports()))
    save("storms", [list(r) for r in {tuple(row) for row in tracks()}])
    save("gauges", gauges())
    towns = logbook_towns()
    file = Path("worker/tail-voyages.json")
    file.write_text(json.dumps(towns, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(file, len(towns), "towns", digest(file))
