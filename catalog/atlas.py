"""Build public quarter-degree cells. Never write input positions to the index."""
import collections
import csv
import gzip
import hashlib
import io
import itertools
import json
import math
import sqlite3
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
if __package__:
    from . import build, export, extra, geography
else:
    import build
    import export
    import extra
    import geography

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT.parent / "public/data"
READERS = {"ie": build.irish, "wiki": build.wiki, "ukho": build.ukho}


def cell(lat, lon):
    return math.floor(lat * 4), math.floor(((lon + 180) % 360 - 180) * 4)


def regional(folder):
    # Use the exact source keys and the existing historical publication filters.
    positions = {}
    def add(code, identifier, lat, lon):
        key = hashlib.sha256((code + ":" + identifier).encode()).hexdigest()[:24]
        positions[key] = geography.point(lat, lon)

    with (folder / "fr.csv").open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f, delimiter="|"):
            add("fr", row["inspireid"], row["latitude"], row["longitude"])
    for row in ET.parse(folder / "sa.xml").getroot().find("MaritimeRecords"):
        if row.findtext("IsInProtectedZone") == "No":
            add("sa", row.findtext("MaritimeRecord_ID"), row.findtext("PrimarySiteLocationLat"),
                row.findtext("PrimarySiteLocationLong"))
    for row in extra.extra(folder):
        if row["source"] in ("fr", "sa"):
            yield dict(row, _point=positions.get(row["key"]))


def create(out, files, folder=None):
    manifest = json.loads((ROOT / "manifest.json").read_text())
    stats = json.loads((ROOT / "counts.json").read_text())
    index = json.loads((PUBLIC / "index.json").read_text())
    features = json.loads((ROOT / "features.json").read_text())
    counts = collections.defaultdict(collections.Counter)
    if folder:
        files.update(fr=folder / "fr.csv", sa=folder / "sa.xml")
    for code, path in files.items():
        if hashlib.sha256(path.read_bytes()).hexdigest() != manifest[code]["sha256"]:
            raise ValueError("Wrong source edition " + code)

    redirects = json.loads((ROOT / "redirects.json").read_text())
    observations = []
    def capture(slug, row, src):
        slug = redirects.get(slug, slug)
        if row.get("_point"):
            year = int(src["date"][:4]) if src.get("date") else None
            observations.append((*cell(*row["_point"]), slug, src["id"], year,
                                 src["name"], src.get("type", ""), src.get("link", "")))

    rows = itertools.chain(*(reader(files[k]) for k, reader in READERS.items()), regional(folder) if folder else ())
    for _ in build.generate(rows, features, counts, {}, capture):
        pass
    sources = []
    for code, info in manifest.items():
        subset = [x for x in observations if x[3] == code]
        if code in files:
            if counts[code]["accepted"] != info["accepted"]:
                raise ValueError("Source count mismatch")
            expected = collections.Counter((x[2], x[5]) for x in subset)
            with gzip.open(PUBLIC / (code + ".csv.gz"), "rt", encoding="utf-8-sig") as stream:
                for row in csv.DictReader(stream):
                    expected[row["slug"], row["name"]] -= 1
            if +expected:
                raise ValueError("Unmatched public references " + code)
        sources.append(dict(id=code, indexed=code in files, records=info["accepted"],
                            located=len(subset), source=info["url"], edition=info["edition"],
                            license=info["license"], licenseUrl=info["licenseUrl"],
                            attribution=info["credit"].replace("Positions omitted.", "").strip(),
                            file=f"/data/{code}.csv.gz"))
    # Distribute separate adaptations with the license and attribution for each source.
    downloads = PUBLIC / "atlas"
    downloads.mkdir(exist_ok=True)
    for source in sources:
        code = source["id"]
        if not source["indexed"]:
            continue
        file = downloads / (code + ".csv.gz")
        with gzip.GzipFile(str(file), "wb", mtime=0) as compressed, io.TextIOWrapper(
                compressed, encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["slug","source","name","year","type","south","west","cell_degrees",
                             "citation","attribution","license","license_url"])
            for y,x,slug,key,year,name,kind,link in sorted(observations, key=lambda r:r[2]):
                if key != code:
                    continue
                writer.writerow([slug, key, export.cell(name), year, export.cell(kind), y/4, x/4, 0.25,
                                 link or source["source"], "Adapted to quarter-degree cells by Every Lost Ship. " +
                                 source["attribution"], source["license"], source["licenseUrl"]])
        source.update(mapFile="/data/atlas/"+file.name, mapSha256=hashlib.sha256(file.read_bytes()).hexdigest())
    observations.sort(key=lambda r: (r[0], r[1], r[2], r[3]))
    meta = dict(edition=index["edition"], pages=stats["total"], regionPages=stats["total"]-stats["regions"][""],
                records=sum(i["records"] for i in sources),
                mappedPages=len({x[2] for x in observations}), mappedRecords=len(observations),
                cells=len({x[:2] for x in observations}), sources=sources, cellDegrees=0.25,
                notice="Adapted to fixed quarter-degree cells. A source may describe a survivor or an uncertain event. Not for navigation.")
    db = sqlite3.connect(":memory:")
    db.executescript((ROOT / "atlas.sql").read_text())
    db.executemany("INSERT INTO atlas(y,x,slug,source,year,name,kind,citation) VALUES (?,?,?,?,?,?,?,?)", observations)
    db.execute("INSERT INTO atlas_info VALUES(1,?)", (json.dumps(meta, ensure_ascii=False),))
    db.commit()
    out.mkdir(exist_ok=True, parents=True)
    with sqlite3.connect(out / "Atlas.sqlite") as disk:
        db.backup(disk)
    with gzip.open(out / "Atlas.sql.gz", "wt", encoding="utf-8") as sql:
        for line in db.iterdump():
            if line not in ("BEGIN TRANSACTION;", "COMMIT;"):
                sql.write(line + "\n")
    (out / "Coverage.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n")
    (downloads / "index.json").write_bytes((out / "Coverage.json").read_bytes())
    print({k:v for k,v in meta.items() if k != "sources"})
    print([(s["id"],s["located"]) for s in sources])


if __name__ == "__main__":
    out, ie, wiki, ukho, *folder = map(Path, sys.argv[1:])
    create(out, dict(ie=ie, wiki=wiki, ukho=ukho), *folder)
