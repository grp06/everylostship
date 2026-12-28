"""Read only current list pages named in the public catalog. Keep HTML private."""
import argparse
import csv
import gzip
import hashlib
import json
import re
import subprocess
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PREFIX = "https://en.wikipedia.org/wiki/List_of_shipwrecks_in_"
AGENT = "EveryLostShipCitations/0.1 (https://everylostship.com/sources; historical bibliography)"
PINS = ROOT / "research/geography/manifests/lists.json"
CATALOG = ROOT / "public/data/wiki.csv.gz"


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def lists():
    info = json.loads((CATALOG.parent / "index.json").read_bytes())
    if digest(CATALOG.read_bytes()) != next(r["sha256"] for r in info["files"] if r["id"] == "wiki"):
        raise ValueError("Catalog drift")
    with gzip.open(CATALOG, "rt", encoding="utf-8-sig") as f:
        counts = Counter(r["list_url"] for r in csv.DictReader(f))
    return sorted(counts,key=lambda url:(-counts[url],url))


def name(url):
    if not re.fullmatch(re.escape(PREFIX)+r"[A-Za-z0-9_()%]+",url) or not re.search(r"\d{4}",url):
        raise ValueError(url)
    return url[len(PREFIX):]+".html.gz"


def edition(data):
    match = re.search(rb'"wgRevisionId":\s*(\d{6,12})',data) or re.search(rb'(?:about|href)="(?:https?:)?//en.wikipedia.org/wiki/Special:Redirect/revision/(\d+)"',data)
    if not match or b'<tr' not in data or b'List of shipwrecks' not in data:
        raise ValueError("Missing revision or table")
    return {"revision": int(match[1]), "sha256": digest(data)}


def retrieve(url, path):
    # No login or tracking. Do not follow unexpected redirects.
    r = subprocess.run(["curl", "--silent","--show-error","--compressed","-H","Accept-Encoding: gzip",
                        "-A", AGENT, "--proto","=https","--max-filesize","14000000","--max-time","42",
                        "--connect-timeout","12","-w","%{http_code}",url],capture_output=True)
    data,status=r.stdout[:-3],r.stdout[-3:].decode("ascii","replace")
    if r.returncode or status!="200":
        return {"http": status,"exit":r.returncode}
    try:
        pin=edition(data)
    except ValueError:
        return {"http":status,"invalid":True}
    path.write_bytes(gzip.compress(data,compresslevel=4,mtime=0))
    return pin


def collect(cache,prior=None,cap=None):
    if not cache.resolve().is_relative_to(ROOT/".staging") and cache.resolve().is_relative_to(ROOT):
        raise ValueError("Work in .staging or an external folder")
    cache.mkdir(parents=True,exist_ok=True,mode=0o700)
    pins=json.loads(PINS.read_text())
    plan=lists()
    failed=0
    logs={}
    last=0
    manifest=cache/"catalog.json"
    for i,url in enumerate(plan):
        if cap and i>=cap:break
        path=cache/name(url)
        if not path.exists() and prior and url in pins:
            saved=prior/path.name
            if saved.exists() and edition(gzip.decompress(saved.read_bytes()))==pins[url]:
                path.write_bytes(saved.read_bytes())
        if path.exists():
            entry=edition(gzip.decompress(path.read_bytes()))
        else:
            time.sleep(max(0,last+0.55-time.monotonic()))
            entry=retrieve(url,path)
            last=time.monotonic()
        logs[url]=entry
        failed=0 if "revision" in entry else failed+1
        if failed or i%25==0:
            print(i+1,path.stem,entry.get("revision") or entry,flush=True)
        if i%25==0 or failed:
            temp=cache/"partial"
            temp.write_text(json.dumps(logs,sort_keys=True,indent=2)+"\n")
            temp.replace(manifest)
        if entry.get("http") in {"429","403","401"} or failed>=3:
            break
    manifest.write_text(json.dumps(logs,sort_keys=True,indent=2)+"\n")
    print(len(logs),"lists visited",sum('revision' in p for p in logs.values()),"with revisions")
    if len(logs)!=len(plan) or any('revision' not in p for p in logs.values()):
        raise SystemExit("Partial cache. Review before resuming.")


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("cache",type=Path)
    p.add_argument("--prior",type=Path)
    p.add_argument("--cap",type=int)
    collect(**vars(p.parse_args()))
