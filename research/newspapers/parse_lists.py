"""Pin each source revision, attach named references to their actual table rows.
Only extract bibliographic fields. Retain the caption, row ordinal and note ID so
someone else can reproduce each association without trusting this parser.
"""

import argparse
import calendar
import csv
import datetime as dt
import gzip
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import unquote, urlsplit

from lxml import html

from collect import CATALOG, PREFIX, digest, edition, lists, name
from metadata import compact, date, heading, metadata, pack, safe_url, squish

VERSION = 2
MONTHS = {m.lower():i for i,m in enumerate(calendar.month_name) if i}
MISS = re.compile(r'^(?:none|various|unnamed(?: vessel| ship)?|unnamed (?:vessels|ships)|unidentified(?: vessel| ship)?|multiple|unknown(?: vessel)?|not known|wreck|not recorded|a vessel|[?—\- .]+)$',re.I)
RID = re.compile(r"cite_note-[^#<>\s\"\\/]{1,200}-?\d{0,6}$")
LEY = re.compile(r"(?i)^((?:new )?lloyd[’'‘]s list)\.?,?\s*(?:№|N(?:[º°o.]|o\.)\s*|#)\s*([0-9]{3,6})\.?$")
PAGENO=re.compile(r"(?:^|\s)(?:p{1,2}\.|pages?)\s*(\d{1,4}(?:\s*[–,-]\s*\d{1,4})*)\.?$",re.I)


def catalog():
    rows = defaultdict(dict)
    with gzip.open(CATALOG,'rt',encoding='utf-8-sig') as f:
        for rec in csv.DictReader(f):
            rows[rec["list_url"]][rec['slug']]=(rec['name'],rec['date'])
    return rows


def section(label,url):
    """Check caption against its enclosing list. Never promote a month to a day."""
    suffix=unquote(url[len(PREFIX):])
    m=re.fullmatch(r'(?:(\w+) )?(\d{4})s?(?: \((January–June|July–December)\))?', suffix.replace('_',' '))
    if not m:return
    y=int(m[2])
    fixed=MONTHS.get((m[1] or '').lower())
    decade=bool(m[1]=='the' or suffix.endswith('s'))
    if not y or (m[1] and not fixed and not decade) or (decade and (m[1]!="the" or not suffix.endswith("s"))):return
    text=re.sub(r"^list of shipwrecks\s*:\s*","",squish(label),flags=re.I)
    if not text or len(text)>84:return
    if decade and not re.search(r'\b\d{4}\b',text):return
    exact=re.fullmatch(r"(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?",text)
    if exact:
        day=int(exact[1])
        month=MONTHS.get(exact[2].lower())
        if not month or not day:return
        year=int(exact[3] or y)
        unknown=False
    else:
        if not re.search(r'\bunknown\b',text,re.I) and not re.fullmatch(r'[A-Za-z]+ \d{4}',text):return
        words=[k.lower() for k in text.split() if k.lower() not in {'unknown','date','in','on','of','during','the','day'}]
        if any(k not in MONTHS and not re.fullmatch(r"\d{4}",k) for k in words):return
        months=[MONTHS[k] for k in words if k in MONTHS]
        years=[int(k) for k in words if k.isdigit()]
        if len(months)>1 or len(years)>1:return
        year=years[0] if years else y
        month=months[0] if months else fixed
        unknown=True
    if (not decade and year!=y) or (decade and year//10!=y//10) or (fixed and month!=fixed):return
    if m[3] and month and (month<=6)!=(m[3]=='January–June'):return
    if not unknown:
        stamp=date(f'{year:04d}-{month:02d}-{day:02d}')
        return (stamp,stamp) if stamp else None
    # The upstream extract only keeps a month for monthly lists, even when an
    # annual list contains a separate "Unknown date in May" caption.
    stamp=str(year)+(f'-{month:02d}' if month else '')
    return (stamp,stamp if fixed or m[3] else str(year))


def text_without(el):
    return squish("".join(el.xpath(".//text()[not(ancestor::sup or ancestor::style or ancestor::script or ancestor::noscript)]")))


def identifier(href,url):
    path,_,ref=href.partition("#")
    if path not in {"",url,url[len("https://en.wikipedia.org"):],"./"+url.rsplit("/",1)[1]}:return
    ref=unquote(ref)
    if RID.fullmatch(ref):return ref


def note_links(row,url):
    anchors={}
    for place,cell in zip(('name','flag','description'),row.xpath('./td')):
        for a in cell.xpath('.//sup[contains(concat(" ",normalize-space(@class)," ")," reference ") or @typeof="mw:Extension/ref"]//a[contains(@href,"#cite_note-")]'):
            number=identifier(a.get('href'),url)
            if number:
                anchors.setdefault(number,[]).append(place)
    return [[k, '+'.join(dict.fromkeys(v)), len(v)] for k,v in anchors.items()]


def bibliography(note,footworks):
    """Resolve structured works or precise short-form records, never arbitrary surrounding prose."""
    items=[]
    for s in note.xpath('.//span[starts-with(@title,"ctx_ver=")]'):
        source=metadata(s)
        if not source:continue
        cite=s.getprevious()
        if cite is not None and cite.tag=='cite':
            if 'cs1-prop-unfit' in cite.get('class','') or 'cs1-prop-usurped' in cite.get('class',''):
                source.pop('url',None)
                source['caution']='source-marked-unfit'
            if not source.get('url') and not source.get('caution'):
                ext=cite.xpath('.//a[contains(concat(" ",normalize-space(@class)," ")," external ")]/@href')
                if len(ext)==1:
                    url=safe_url(ext[0])
                    if url:source['url']=url
        items.append(source)
    if items:return items
    text=text_without(note)
    links=[u for u in note.xpath('.//a[contains(concat(" ",normalize-space(@class)," ")," external ")]/@href') if safe_url(u)]
    link=safe_url(links[0]) if len(links)==1 else None
    m=LEY.fullmatch(text)
    if m:
        return [compact(kind='press',publication=m[1],issue=m[2],url=link,form="issue-only")]
    refs={unquote(a.split('#')[-1]) for a in note.xpath('.//a[contains(@href,"#CITEREF")]/@href') if a.startswith('#')}
    if len(refs)==1 and (key:=next(iter(refs))) in footworks:
        info=dict(footworks[key])
        # A short note pointing to a bibliography is an indirect source.
        match=PAGENO.search(text)
        if match:info['locator']=match[1]
        else: info.pop('locator',None)
        info.update(form='short',target=key)
        return [info]
    if link:return [compact(kind="link",url=link,form='link-only')]
    # Untitled, unresolved or unstructured leads are navigable by revision
    # and anchor only. They must never count as distinct books or articles.
    return []


def references(doc):
    footworks={}
    for e in doc.xpath('//cite[starts-with(@id,"CITEREF") or (@id and starts-with(@id,"CiteRef"))]'):
        s=e.getnext()
        if s is not None and s.get('title','').startswith('ctx_ver='):
            fp=metadata(s)
            if fp: footworks[e.get('id')]=fp if e.get('id') not in footworks else None
    out={}
    for e in doc.xpath('//li[starts-with(@id,"cite_note-")]'):
        anchor=e.get('id')
        spans=e.xpath('.//span[contains(concat(" ",normalize-space(@class)," ")," reference-text ")]')
        if RID.fullmatch(anchor):
            if anchor in out:out[anchor]=None
            elif len(spans)==1:out[anchor]=bibliography(spans[0],footworks)
    return out


def extract(body,url):
    # Only table bodies in the target article, never navigation or references on nearby rows.
    site=html.fromstring(body,parser=html.HTMLParser(encoding="utf-8",no_network=True))
    refs=references(site)
    rows=[]
    skipped=Counter()
    for tno,table in enumerate(site.xpath('//table[caption]'),1):
        captions=table.xpath('./caption')
        label=text_without(captions[0])
        headers=table.xpath('./tr[th][1]/th|./tbody/tr[th][1]/th')
        if len(captions)!=1 or len(headers)!=3 or not re.fullmatch(r"ship|name|vessel|ship name|name of ship",text_without(headers[0]),re.I):
            skipped['structure']+=1
            continue
        stamps=section(label,url)
        if not stamps:
            skipped['caption']+=1
            continue
        for rno,row in enumerate(table.xpath('./tr[td]|./tbody/tr[td]'),1):
            cells=row.xpath('./td')
            if len(cells)!=3 or any(c.get('rowspan','1')!='1' or c.get('colspan','1')!='1' for c in cells):
                skipped['layout']+=1
                continue
            vessel=text_without(cells[0])
            # The upstream collector drops service prefixes from templates.
            # Only allow an explicit, single italic name, with no hull code suffix.
            names=cells[0].xpath('.//i')
            alias=None
            if len(names)==1:
                ital=text_without(names[0])
                prefix=vessel[:-len(ital)] if ital else ""
                if vessel.endswith(ital) and prefix in {"HMS ","HMT ","USS ","HMCS ","HMAS ","HMSAS ","HMNZS ","USCGC ","HMMTB "} and not MISS.fullmatch(ital):
                    alias=ital
            if not vessel or len(vessel)>180 or MISS.fullmatch(vessel):
                skipped['anonymous']+=1
                continue
            links=note_links(row,url)
            linked=[]
            for a,scope,n in links:
                if refs.get(a) is None:
                    skipped['dangling']+=1
                    continue
                linked.append([a,scope,n])
            rows.append([vessel,*stamps,tno,rno,label,alias,linked])
    return rows,refs,dict(skipped)


def match(catalog_rows,rows):
    """Exact, unique both ways *within a single list*. Exclude name-only matches."""
    catalog_keys=defaultdict(list)
    source_keys=defaultdict(list)
    for slug,(vessel,d) in catalog_rows.items():
        catalog_keys[(heading(vessel),d)].append(slug)
    for rec in rows:
        source_keys[(heading(rec[0]),rec[2])].append(rec)
        if rec[-2] and heading(rec[-2])!=heading(rec[0]):
            source_keys[(heading(rec[-2]),rec[2])].append(rec)
    used=Counter()
    for k,slugs in catalog_keys.items():
        if len(source_keys.get(k,()))==1:
            used[tuple(source_keys[k][0][3:5])]+=len(slugs)
    result=[]
    rejected=Counter()
    for k,slugs in sorted(catalog_keys.items()):
        name,d=k
        if len(slugs)>1:reason='catalog_collision'
        elif not name or not date(d):reason='missing_date'
        elif k not in source_keys:reason='different_or_absent'
        elif len(source_keys[k])>1 or used[tuple(source_keys[k][0][3:5])]>1:reason='source_collision'
        else:
            [rec]=source_keys[k]
            result.append([slugs[0],*rec[:-2],"exact" if heading(rec[0])==name else "marked-name",rec[-1]])
            continue
        rejected[reason]+=len(slugs)
    return result,dict(rejected)


def single(url,pin,cache,inputs):
    data=gzip.decompress((cache/name(url)).read_bytes())
    if pin!=edition(data):raise ValueError('Revision or content changed: '+url)
    rows,refs,skipped=extract(data,url)
    accepted,rejected=match(inputs,rows)
    used={a for rec in accepted for a,*_ in rec[-1]}
    return dict(url=url,pin=pin,version=VERSION,rows=accepted,notes={a:refs[a] for a in sorted(used)},rejected=rejected,skipped=skipped)


def run(cache,output,limit=None,plan=None):
    manifest=json.loads((plan or cache/"catalog.json").read_bytes())
    targets=lists()
    if limit:targets=targets[:limit]
    if not limit and set(manifest)!=set(targets):raise ValueError("Incomplete harvest")
    data=catalog()
    output.mkdir(exist_ok=True,parents=True)
    total=Counter()
    for i,url in enumerate(targets):
        item=single(url,manifest[url],cache,data[url])
        total.update(item['rejected'])
        total['accepted']+=len(item['rows'])
        total['footnotes']+=len(item['notes'])
        total['links']+=sum(len(x[-1]) for x in item['rows'])
        dest=output/name(url)
        dest.write_bytes(gzip.compress((pack(item)+'\n').encode(),compresslevel=6,mtime=0))
        if i%100==0:print(i,dict(total),flush=True)
    print(len(targets),dict(total))


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("cache",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--limit",type=int)
    p.add_argument("--plan",type=Path)
    run(**vars(p.parse_args()))
