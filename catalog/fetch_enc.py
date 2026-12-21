"""Fetch NOAA's point layers into coarse counts. Never persist feature geometry."""
import collections
import datetime
import json
import math
from pathlib import Path
import subprocess
import sys
import urllib.parse

BASE = "https://gis.charttools.noaa.gov/arcgis/rest/services/encdirect/enc_"
BANDS = ("approach", "harbour", "coastal", "general", "overview", "berthing")


def read(url, **params):
    url += "?" + urllib.parse.urlencode(dict(**params, f="json"))
    data = json.loads(subprocess.check_output(["curl", "-fsSL", "--max-time", "75", "--retry", "2", url]))
    if "error" in data:
        raise ValueError(data["error"])
    return data


def snapshot(band):
    service = BASE + band + "/MapServer"
    layers = [s for s in read(service)["layers"] if s["name"].lower().endswith(".wreck_point")]
    if len(layers) != 1:
        raise ValueError((band, "Unexpected wreck point schema"))
    url = service + "/" + str(layers[0]["id"])
    layer = read(url)
    if layer["geometryType"] != "esriGeometryPoint":
        raise ValueError("Geometry changed")
    query = url + "/query"
    def ids():
        return sorted(read(query, where="1=1", returnIdsOnly="true")["objectIds"])
    expected = ids()
    key, = (f["name"] for f in layer["fields"] if f["type"] == "esriFieldTypeOID")
    counts = collections.Counter()
    seen = set()
    for start in range(0, len(expected), 800):
        page = read(query, where="1=1", outFields=key, returnGeometry="true", outSR=4326,
                    orderByFields=key, resultOffset=start, resultRecordCount=800)
        if page["spatialReference"]["wkid"] != 4326:
            raise ValueError("Unexpected coordinate reference system")
        for feature in page["features"]:
            oid = feature["attributes"][key]
            if oid in seen:
                raise ValueError("Repeated feature")
            seen.add(oid)
            point = feature["geometry"]
            y, x = point["y"], point["x"]
            if not (-90 <= y < 90 and -180 <= x <= 180 and (x or y)):
                raise ValueError("Invalid source coordinate")
            counts[math.floor(y*4), math.floor(((x+180) % 360-180)*4)] += 1
    if sorted(seen) != expected or ids() != expected:
        raise ValueError("Layer changed while reading")
    return dict(url=url, band=band, features=len(expected),
                retrieved=datetime.datetime.now(datetime.timezone.utc).date().isoformat(),
                cells=[[y, x, n] for (y, x), n in sorted(counts.items())])


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(exist_ok=True, parents=True)
    for band in sys.argv[2:] or BANDS:
        if band not in BANDS:
            raise ValueError(band)
        result = snapshot(band)
        (folder / (band + ".json")).write_text(json.dumps(result, separators=(",", ":")) + "\n")
        print(band, result["features"], flush=True)
