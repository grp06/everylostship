"""Map context only. Never attribute a wreck to the nearest country."""

import collections
import math

from common import PUBLIC, check, read, rows, sha

URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson"


def countries(path):
    digest = sha(path)
    check(
        digest == "239eec57ac17f100a11e2536cffc56752c318b50ae765b0918ff7aab4ce8f255", "Natural Earth edition"
    )
    grid = collections.defaultdict(set)
    for f in read(path)["features"]:
        code = f["properties"]["ISO_A2_EH"]
        shape = f["geometry"]
        polygons = shape["coordinates"]
        if shape["type"] == "Polygon":
            polygons = [polygons]
        for polygon in polygons:
            for x, y in polygon[0]:
                grid[math.floor(y * 4), math.floor(x * 4)].add(code)
    contexts = collections.defaultdict(set)
    for f in sorted((PUBLIC / "atlas").glob("*.csv.gz")):
        for r in rows(f):
            key = int(float(r["south"]) * 4), int(float(r["west"]) * 4)
            contexts[r["slug"]].update(grid.get(key, {"unknown"}))
    counts = collections.Counter()
    for codes in contexts.values():
        label = next(iter(codes)) if len(codes) == 1 else "mixed"
        counts[label if label != "-99" else "unknown"] += 1
    return dict(source=URL, sha256=digest, pages=counts)
