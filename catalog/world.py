"""Build a shareable, versioned geographic index. Build-only dependency pyshp 2.3.1."""
import gzip
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import unicodedata
import zipfile

if __package__:
    from .fetch_enc import BANDS
else:
    from fetch_enc import BANDS

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent / "public/data/world"
GN = "e4d835f9d42df18f796a4d8203264d576dc9fdd10d0a41d999744a82478c3156"
NE = "a2d3395904c41e718e02c3ec5bc988712164c524c236fad32d95d282ca303b2a"


def checksum(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fold(name):
    raw = unicodedata.normalize("NFKD", name).lower()
    return " ".join("".join(c if c.isalnum() else " " for c in raw
                             if not unicodedata.category(c).startswith("M")).split())


def add(db, key, name, country, admin, kind, lat, lon, pop, other):
    db.execute("INSERT INTO gazetteer VALUES(?,?,?,?,?,?,?,?)",
               (key, name, country, admin, kind, lat, lon, pop))
    for term in sorted({fold(name), fold(other)} - {""}):
        db.execute("INSERT INTO gazetteer_terms VALUES(?,?)", (term, key))


def representative(rings):
    # Interior point of a wide horizontal section, including multipart oceans.
    south, north = min(y for r in rings for _,y in r), max(y for r in rings for _,y in r)
    spans = []
    for step in range(1, 16):
        y = south + step*(north-south)/16
        hits = sorted(a+(y-b)*(c-a)/(d-b) for r in rings for (a,b),(c,d) in zip(r,r[1:])
                      if (b > y) != (d > y))
        spans.extend((b-a,y,(a+b)/2) for a,b in zip(hits[::2],hits[1::2]))
    if not spans and len(rings) > 1:
        return representative([max(rings,key=len)])
    _, lat, lon = max(spans)
    return lat, lon


def build(out, cities, marine):
    import shapefile
    if checksum(cities) != GN or checksum(marine) != NE:
        raise ValueError("Unreviewed gazetteer edition")
    db = sqlite3.connect(":memory:")
    db.executescript((HERE / "world.sql").read_text())
    with zipfile.ZipFile(cities) as z, z.open("cities5000.txt") as rows:
        for line in rows:
            r = line.decode("utf8").rstrip("\n").split("\t")
            if len(r) != 19:
                raise ValueError("Unexpected GeoNames fields")
            add(db, "gn-"+r[0], r[1], r[8], r[10], "city", float(r[4]), float(r[5]), int(r[14]), r[2])
    with shapefile.Reader(str(marine)) as shapes:
        for i, item in enumerate(shapes.iterShapeRecords()):
            name = item.record.name.strip()
            if not name:
                continue
            if name.isupper():
                name = name.title()
            coords = item.shape.points
            parts = list(item.shape.parts) + [len(coords)]
            rings = [[[round(x,5),round(y,5)] for x,y in coords[a:b]] for a,b in zip(parts,parts[1:])]
            lat, lon = representative(rings)
            key = "ne-510-" + str(i)
            add(db,key,name,"","",item.record.featurecla,lat,lon,0,item.record.name_en or "")
            west,south,east,north = item.shape.bbox
            db.execute("INSERT INTO waters VALUES(?,?,?,?,?,?)",
                       (key,south,west,north,east,json.dumps(rings,separators=(",",":"))))
    bands = []
    for band in BANDS:
        path = PUBLIC / (band + ".json")
        data = json.loads(path.read_text())
        cells = data.pop("cells")
        if data["band"] != band or sum(c[2] for c in cells) != data["features"]:
            raise ValueError("Incomplete NOAA snapshot")
        db.executemany("INSERT INTO chart_cells VALUES(?,?,?,?)", ((y,x,band,n) for y,x,n in cells))
        bands.append(dict(**data, file="/data/world/"+path.name, sha256=checksum(path)))
    def count(table):
        return db.execute("SELECT COUNT(*) FROM "+table).fetchone()[0]
    waters = count("waters")
    meta = dict(
        cities=count("gazetteer")-waters, waters=waters,
        countriesAndTerritories=db.execute("SELECT count(distinct country) FROM gazetteer WHERE country!=''").fetchone()[0],
        citiesSource=dict(credit="GeoNames cities5000, selected names and centers, normalized search terms",
                          url="https://download.geonames.org/export/dump/cities5000.zip",
                          license="https://creativecommons.org/licenses/by/4.0/", sha256=GN),
        watersSource=dict(credit="Made with Natural Earth. Marine polygons 5.1.0, rounded and labeled.",
                          url="https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_geography_marine_polys.zip",
                          license="https://www.naturalearthdata.com/about/terms-of-use/", sha256=NE),
        charts=dict(credit="NOAA Office of Coast Survey, ENC Direct to GIS. Wreck point layers aggregated by Every Lost Ship.",
                    url="https://nauticalcharts.noaa.gov/learn/encdirect/", bands=bands,
                    schema="Each cells row is south times four, west times four, feature count.",
                    notice="Quarter-degree cells. Scales overlap. Counts represent chart features, never unique vessels. Not for navigation."))
    db.execute("INSERT INTO world_info VALUES(1,?)", (json.dumps(meta),))
    db.commit()
    out.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(out / "World.sqlite") as disk:
        db.backup(disk)
    with gzip.GzipFile(str(out / "World.sql.gz"),"wb",mtime=0) as gz:
        for line in db.iterdump():
            if len(line.encode()) > 98000:
                raise ValueError("D1 statement too large")
            if line not in ("BEGIN TRANSACTION;", "COMMIT;"):
                gz.write((line+"\n").encode())
    (PUBLIC / "index.json").write_text(json.dumps(meta,indent=2)+"\n")
    print(meta["cities"], waters, meta["countriesAndTerritories"], count("chart_cells"))


if __name__ == "__main__":
    build(*map(Path,sys.argv[1:]))
