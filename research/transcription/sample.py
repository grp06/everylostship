"""Inventory pinned OCR. Produce a deterministic era-stratified draw and a disjoint reserve."""
import argparse, gzip, json, hashlib, re, sqlite3
from pathlib import Path
from prepare import volumes

# Preflight examples include a dual-unit list, a later single-unit table
# and an unlabeled list. Exclude the reader's original public illustrations.
pilot = ['1893-43','1979-37','1995-31']
excluded = {'1890-21','1906-14'}
strata = [(1890,1899,10),(1900,1909,10),(1910,1919,10),(1920,1929,10),
          (1930,1939,10),(1940,1949,10),(1950,1959,10),(1960,1969,10),
          (1970,1979,8),(1980,1989,8),(1990,2000,4)]


def inventory(sources,index):
    with sqlite3.connect(index.resolve().as_uri()+'?mode=ro',uri=True) as db:
        hits={(int(y),p):n for y,p,n in db.execute("""
          SELECT substr(e.document,8),c.number,count(distinct s.id)
          FROM subject s JOIN citation c ON c.subject=s.id JOIN edition e ON e.id=c.edition
          WHERE e.document LIKE 'return-%' AND s.kind='catalog' AND c.number IS NOT NULL
          GROUP BY e.document,c.number""")}
    result=[]
    for year,meta in volumes.items():
        data=[]
        for suffix,digest in zip(['searchtext.txt.gz','pageindex.json.gz'],meta['ocr'],strict=True):
            raw=(sources/(year+'_hocr_'+suffix)).read_bytes()
            if hashlib.sha256(raw).hexdigest()!=digest:
                raise ValueError('Checksum mismatch '+year)
            data.append(gzip.decompress(raw).decode('utf8'))
        text,offsets=data
        positions=json.loads(offsets)
        if len(positions)!=meta['pages']:
            raise ValueError('Wrong page count '+year)
        for n,(i,j,*_) in enumerate(positions,1):
            body=' '.join(text[i:j].lower().split())
            head=body[:1200]
            key=f'{year}-{n}'
            clues=sum(bool(re.search(s,head)) for s in
                      [r'\bname',r'\b(?:cargo|voyage)',r'circumstances',r'\b(?:date|built|build)',
                       r'\b(?:flag|country|nation)',r'\b(?:tons|tonnage)',r'\b(?:description|type)'])
            unit=bool(re.search(r'\b(?:gross|net|grt)\b',head))
            rows=len(re.findall(r'\b\d{2,6}\b',body))
            refs=hits.get((int(year),n),0)
            label='other'
            if unit and len(body)>420 and rows>=6 and (clues>=4 or (clues>=2 and refs>=1)):
                label='likely'
            elif refs>=3 and len(body)>500:
                label='uncertain'
            result.append(dict(id=key,year=int(year),page=n,clues=clues,unit=unit,refs=refs,label=label))
    return result


def choose(rows):
    # Limit dependence on a single volume by interleaving years.
    def draw(a,b,allowed,skip,count):
        pool=[r for r in rows if a<=r['year']<=b and r['label'] in allowed and r['id'] not in skip]
        pool.sort(key=lambda r:hashlib.sha256(('returns-v1:'+r['id']).encode()).digest())
        order={}
        def rank(r):
            y=r['year']
            order[y]=order.get(y,0)+1
            return order[y]
        return [r['id'] for r in sorted(pool,key=rank)[:count]]
    selection=pilot.copy()
    for a,b,size in strata:
        n=size-sum(a<=int(k[:4])<=b for k in selection)
        for labels in [('likely',),('uncertain',)]:
            keys=draw(a,b,labels,set(selection)|excluded,n)
            selection.extend(keys)
            n-=len(keys)
        if n:
            raise ValueError(f'Need {n} additional pages in {a}')
    reserve=draw(1890,2000,('likely',),set(selection)|excluded,200)
    return selection,reserve


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('sources',type=Path)
    cli.add_argument('index',type=Path)
    cli.add_argument('work',type=Path)
    args=cli.parse_args()
    rows=inventory(args.sources,args.index)
    args.work.mkdir(exist_ok=True,parents=True)
    (args.work/'inventory.json').write_text(json.dumps(rows))
    for a,b,size in strata:
        subset=[r for r in rows if a<=r['year']<=b]
        print(a,len(subset),*[sum(r['label']==k for r in subset) for k in ['likely','uncertain']])
    selection,reserve=choose(rows)
    for name,items in [('sample',selection),('reserve',reserve)]:
        (args.work/(name+'.json')).write_text(json.dumps(items,indent=2)+'\n')
