import csv
import gzip
import hashlib
import io
import json
import sqlite3
import sys
from contextlib import contextmanager
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PUBLIC = ROOT / "public/data"
sys.path.insert(0, str(ROOT))
from catalog import atlas as atlas  # noqa: E402
from catalog import build as build  # noqa: E402
from catalog import export as export  # noqa: E402
from catalog import extra as extra  # noqa: E402


def read(path):
    return json.loads(path.read_text())


def save(path, data):
    path.write_text(json.dumps(data, indent=2, sort_keys=True, ensure_ascii=False) + "\n")


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def check(ok, what):
    if not ok:
        raise ValueError(what)


def db(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro&immutable=1", uri=True)


def rows(path):
    with gzip.open(path, "rt", encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f)


@contextmanager
def writer(path, fields):
    with (
        path.open("wb") as out,
        gzip.GzipFile(filename="", mode="wb", fileobj=out, mtime=0, compresslevel=6) as gz,
        io.TextIOWrapper(gz, encoding="utf8", newline="") as stream,
    ):
        w = csv.DictWriter(stream, fieldnames=fields)
        w.writeheader()
        yield w


def catalog():
    for info in read(PUBLIC / "index.json")["files"]:
        path = PUBLIC / (info["id"] + ".csv.gz")
        check(sha(path) == info["sha256"], path)
        yield info["id"], path


def content_hash(path):
    if path.suffix != ".gz":
        return sha(path)
    with gzip.open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def output_dir(path):
    check(not path.resolve().is_relative_to(ROOT), "Use a separate folder outside the checkout")
    path.mkdir(exist_ok=True, parents=True)
