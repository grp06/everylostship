"""Check linked page identities against Library of Congress resource metadata.

Use only known newspaper identifiers and dates. Cache on disk for review.
Never guess a scan URL or silently substitute another edition.
"""
import argparse
import gzip
import json
import re
import subprocess
import time
from pathlib import Path
from urllib.parse import parse_qs,urlsplit

from collect import AGENT, digest, lists, name
from metadata import date, squish, token

BATCH=re.compile(r'/service/ndnp/[a-z0-9_\-]+/batch_[a-z0-9_\-]+/data/(sn\d{8,10})/[\w-]+/(\d{8})(\d{2})/\d{4,6}\.xml$')
ID=re.compile(r'(sn\d{8,10})/(\d{4}-\d\d-\d\d)/ed-(\d{1,2})')
FILE=re.compile(r'/(?:lccn|resource)/(sn\d{8,10}/\d{4}-\d\d-\d\d/ed-\d{1,2})/(?:seq-(\d{1,3})/?)?')
OCR="/text-services/word-coordinates-service"
API="https://www.loc.gov/resource/"


def page_key(url):
    u=urlsplit(url or "")
    if u.scheme in {"http","https"} and u.netloc in {'chroniclingamerica.loc.gov','www.loc.gov'}:
        match=FILE.fullmatch(u.path)
        if not match:return
        issue=match[1]
        seq=match[2] or parse_qs(u.query).get("sp",[''])[0]
        if ID.fullmatch(issue) and date(issue.split('/')[1]) and seq.isdigit() and 0<int(seq)<200:
            return issue,int(seq)


def keys(parsed):
    keys=set()
    for u in lists():
        d=json.load(gzip.open(parsed/name(u)))
        for refs in d['notes'].values():
            for meta in refs:
                which=page_key(meta.get("url"))
                if which:keys.add(which)
    return keys


def load_record(raw,issue,n):
    # Use the edition and page offered by the API, not OCR year or URL alone.
    j=json.loads(raw)
    item=j.get("item",{})
    r=j.get("resource",{})
    if not (ID.fullmatch(issue) and r.get("url")==API+issue+'/' and j.get('pagination',{}).get('current')==n):
        raise ValueError("LOC returned another resource")
    ident,day,ed=issue.split('/')
    if item.get("date")!=day:raise ValueError("LOC issue mismatch")
    full=r.get('fulltext_file')
    if full:
        u=urlsplit(full)
        if (u.scheme,u.netloc,u.path)!=('https','tile.loc.gov',OCR):raise ValueError("Unexpected OCR locator")
        p=parse_qs(u.query,max_num_fields=6)
        if len(p.get('segment',[]))!=1 or p.get('full_text')!=['1']:raise ValueError("Unexpected OCR format")
        path=p['segment'][0]
        m=BATCH.fullmatch(path)
        if not m or (m[1],m[2],int(m[3]))!=(ident,day.replace('-',''),int(ed[3:])) or j.get('segment_id')!=path:
            raise ValueError("Unexpected scan identity")
    return dict(identifier=ident,day=day,edition=ed,sequence=n,title=squish(item["title"])[:160],
              library=API+issue+f"/?sp={n}",ocr=full,hash=digest(raw))


def request(url,maximum=5000000):
    if urlsplit(url).netloc not in {'www.loc.gov','tile.loc.gov'} or not url.startswith('https://'):
        raise ValueError("Only public LOC services")
    res=subprocess.run(['curl','-q','--http1.1','--silent','--show-error','--proto','=https','--compressed','--max-filesize',str(maximum),
                   '--max-time','72','--connect-timeout','11','-A',AGENT,'-w','%{http_code}',url],capture_output=True)
    status=res.stdout[-3:].decode('ascii','replace')
    if status in {'408','500','502','503','504','520','522','524'} or res.returncode in {18,28,52,56,92}:
        # Unavailable item. Mark it for explicit further review. Do not retry here.
        return False
    if res.returncode or status not in {'200','404','410'}:
        raise RuntimeError(f'LOC stopped, HTTP {status}, exit {res.returncode}. Check service guidelines before resuming.')
    return res.stdout[:-3] if status=='200' else None


def fetch(parsed,save,extra=None,limit=4,delay=8,transcripts=False):
    if delay<6 or not 1<=limit<=150:raise ValueError("Check published API limits")
    save.mkdir(mode=0o700,parents=True,exist_ok=True)
    targets=keys(parsed)
    if extra:
        for issue,n in json.loads(extra.read_bytes()):
            if not ID.fullmatch(issue) or not date(issue.split('/')[1]) or type(n)!=int or not 1<=n<=200:
                raise ValueError("Invalid reference")
            targets.add((issue,n))
    sent=0
    unavailable=0
    def download(cache,url):
        nonlocal sent,unavailable
        if cache.exists():return cache.read_bytes()
        if cache.with_suffix(cache.suffix+'.error').exists():return None
        if sent>=limit:raise StopIteration
        # Rate budget includes OCR requests. No concurrent callers.
        if sent:time.sleep(delay)
        sent+=1
        raw=request(url)
        if raw is False:
            cache.with_suffix(cache.suffix+'.error').write_text('unavailable\n')
            unavailable+=1
            print("unavailable",cache.stem,flush=True)
            if unavailable>=3:raise RuntimeError('Library repeatedly unavailable, pause and review before continuing')
            return
        unavailable=0
        if raw is None:
            cache.with_suffix('.absent').write_text('missing\n')
            return
        json.loads(raw)
        cache.write_bytes(raw)
        return raw
    for key,n in sorted(targets):
        stem=token("loc",key,n)
        cache=save/(stem+'.json')
        if cache.with_suffix('.absent').exists():continue
        try:
            raw=download(cache,API+key+f'/?sp={n}&fo=json')
            if not raw:continue
            rec=load_record(raw,key,n)
            if transcripts and rec.get('ocr'):
                txt=save/(stem+'.ocr')
                if not txt.with_suffix('.absent').exists():download(txt,rec['ocr'])
            print(sent,key,n,'catalogued',bool(rec["ocr"]),flush=True)
        except StopIteration:break
    print("done",len(targets),sent)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('parsed',type=Path)
    p.add_argument('save',type=Path)
    p.add_argument('--extra',type=Path)
    p.add_argument('--limit',type=int,default=4)
    p.add_argument('--delay',type=float,default=7)
    p.add_argument('--transcripts',action='store_true')
    fetch(**vars(p.parse_args()))
