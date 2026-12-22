"""Package only reviewed output names and replay fields. Never include the source cache."""

import argparse
import csv
import io
import zipfile

from audit import FIELDS, MAN
from common import HERE, Path, check, content_hash, output_dir, read, rows, sha


def bundle(derived, release, destination):
    check(read(release / "audit.json") == read(MAN / "audit.json"), "Unexpected audit")
    allowed = {k + ".csv.gz" for k in read(release / "sources.json")} | {
        "review.json",
        "validated.json",
        "coverage.csv",
        "audit.json",
        "sources.json",
    }
    digests = read(release / "manifest.json")
    check(set(digests) == allowed, "Unexpected release paths")
    output_dir(destination)
    with zipfile.ZipFile(destination / "Geographic-research.zip", "w", compression=zipfile.ZIP_DEFLATED) as z:
        for name in ["README.md", "Report.md", "Collections.md", "validation.md", "control.md"]:
            z.write(HERE / name, name)
        for name, digest in read(MAN / "replay.json").items():
            path = derived / name
            check(content_hash(path) == digest, name)
            z.write(path, "replay/" + name)
        for f in sorted(MAN.glob("*.json")):
            z.write(f, "manifests/" + f.name)
        z.write(release / "manifest.json", "release/manifest.json")
        for name, digest in digests.items():
            path = release / name
            check(sha(path) == digest, name)
            z.write(path, "release/" + name)
            if name.endswith(".csv.gz"):
                text = io.StringIO(newline="")
                w = csv.DictWriter(text, fieldnames=FIELDS)
                w.writeheader()
                count = 0
                for r in rows(path):
                    if r["priority"] == "A":
                        w.writerow(r)
                        count += 1
                if count:
                    z.writestr("priority/" + name[:-3], text.getvalue())
    for name in ("validated.json", "review.json", "coverage.csv"):
        (destination / name).write_bytes((release / name).read_bytes())
    for name in ("Report.md", "Collections.md"):
        (destination / ("Geography-" + name)).write_bytes((HERE / name).read_bytes())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("derived", "release", "destination"):
        parser.add_argument(name, type=Path)
    bundle(**vars(parser.parse_args()))
