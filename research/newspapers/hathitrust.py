"""Small bibliographic API cache. No page scraping, no scan downloads."""
import argparse
import gzip
import json
import re
import subprocess
import time
from pathlib import Path

from collect import AGENT, lists, name
from metadata import hathi, squish

BASE="https://catalog.hathitrust.org"
API=BASE+"/api/volumes/brief/htid/"
ITEM=re.compile(r"[a-z0-9]{2,10}\.[A-Za-z0-9.+_-]{3,76}$")


def volumes(facts):
    out=set()
    for u in lists():
        rec=json.loads(gzip.decompress((facts/name(u)).read_bytes()))
        for sources in rec['notes'].values():
            for item in sources:
                match=hathi(item.get('url'))
                if match and ITEM.fullmatch(match[0]):
                    out.add(match[0])
    return out


def catalog(doc):
    # Archive title, copy identity, catalog enumeration and access fields, only.
    # A link alone does not imply public domain access in the visitor's country.
    for obj in doc.get("items",[]):
        vol,rec=obj.get("htid",""),str(obj.get("fromRecord") or "")
        if not ITEM.fullmatch(vol) or not re.fullmatch(r'\d{6,12}',rec): continue
        if rec not in doc['records']:continue
        title=next(iter(doc['records'][rec].get("titles",[])),None)
        if not title:continue
        def field(k):
            return squish(str(obj.get(k) or ""))[:145] or None
        yield vol,dict(record=rec,title=squish(title)[:230],holding=field('orig'),coverage=field('enumcron'),
                code=field('rightsCode'),access_us=field('usRightsString'),updated=field('lastUpdate'))


def load(cache):
    out={}
    for path in sorted(cache.glob('*.json')):
        if not ITEM.fullmatch(path.stem):raise ValueError("Unexpected volume file")
        records=dict(catalog(json.loads(path.read_bytes())))
        if path.stem not in records:raise ValueError('Response is not for '+path.stem)
        for key,record in records.items():
            if key not in out or (record['updated'] or '')>(out[key]['updated'] or ''):
                out[key]=record
    return out


def collect(facts,cache,cap=12,delay=5):
    if delay<3 or not 1<=cap<=40:raise ValueError("Review limits first")
    desired=volumes(facts)
    if not desired:raise ValueError("Missing inputs")
    cache.mkdir(mode=0o700,parents=True,exist_ok=True)
    books=load(cache)
    queries=0
    for vol in sorted(desired):
        if vol in books:continue
        if queries==cap:break
        if queries:time.sleep(delay)
        queries+=1
        r=subprocess.run(["curl","--silent","--show-error","--compressed","--max-filesize","5000000",
                        "--proto","=https","--max-time","35","-A",AGENT,"-w","%{http_code}",API+vol+'.json'],capture_output=True)
        http=r.stdout[-3:]
        if r.returncode or http!=b"200":
            raise RuntimeError(f"Stopped at {vol} HTTP {http!r}")
        data=json.loads(r.stdout[:-3])
        found=dict(catalog(data))
        if vol not in found:
            print("unmatched",vol,flush=True)
            continue
        books.update(found)
        (cache/(vol+'.json')).write_bytes(r.stdout[:-3])
        print("request",queries,vol,len(found),"matched so far",len(set(books) & desired),"of",len(desired),flush=True)
    print("Missing",sorted(desired-set(books)))


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('facts',type=Path)
    p.add_argument('cache',type=Path)
    p.add_argument('--cap',type=int,default=12)
    p.add_argument('--delay',type=float,default=5)
    collect(**vars(p.parse_args()))
