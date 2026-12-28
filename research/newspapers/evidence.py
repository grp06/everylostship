"""Editorial cases and references to digitized works. Offline, fail closed.

A work may be a rescue association's issue or a newspaper issue. A pointer
describes one page or article. An observation records a reading in context,
including contrary readings. None of these changes an incident or closes a task.
"""
import json
import re
import datetime as dt
from collections import defaultdict
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

from bridges import report_locator
from collect import digest
from library import page_key
from metadata import date, pack, token

HERE=Path(__file__).resolve().parent
REVIEWED=HERE/'reviewed'
CITE="Lloyd’s Register Foundation, Heritage & Education Centre via Internet Archive. See the cited item's rights and terms before reuse."
RNLI="lifeboatmagazinearchive.rnli.org"
HOSTS={'monograph':{'archive.org'},'annual-services':{RNLI},'rescue-report':{RNLI},
       'transcription':{'www.liverpool.ac.uk'},'newspaper':{'www.loc.gov'},
       'register-volume':{'archive.org'},'press-scan':{'commons.wikimedia.org'}}
CREDITS={
    "editorial":"Short research notes from separate readings. These are not quotations, corrections, final incident dates or verified positions. Each has a specific locator. Follow the originals and check rights before use.",
    "safety":"The observations are about vessels and historical events. The inherited catalog date can be a proxy. A rescue, communication, departure or publication is not automatically the date of a loss.",
    "access":"PDF pages count from one, ia-leaf from zero. A printed page is scoped to its section. LOC sequence numbers count from one. Service archive links open an article or issue. Use the printed and PDF numbers in its scan.",
    "rescue":"Royal National Lifeboat Institution, The Life-Boat. Bibliographic pointers only. Compare the entry on the original scan with the full incident. A name and date are a lookup aid only. A rescued crew does not establish loss of a vessel.",
    "units":"The down field locates a row near the indicated ten-thousandth of a page measured from the top. This estimate can be off if rows overlap or pages skew.",
    "families":"Family is a conservative warning of shared reporting, even across editions. Different families need not be independent. Shared item and page IDs refer to the public document snapshot, never to an assertion of identity.",
    "reports":"A matching normalized heading on the same ship in two separately named outlets within five days is a reason to look for a shared dispatch. An agent must still examine the originals, dates, mastheads, bylines and datelines."
}

def ensure(ok,what):
    if not ok:raise ValueError(what)


def text(value,maximum=920):
    ensure(isinstance(value,str) and 0<len(value)<=maximum and value==value.strip()
      and not re.search(r'[\x00-\x1f<>]|(?:https?://|www\.)',value,re.I), "Invalid research note")
    return value


def slug(value):
    ensure(re.fullmatch(r'[a-z][a-z0-9-]{0,97}',value or ''),'Bad key')
    return value


def pinned():
    return digest(pack({p.name:digest(p.read_bytes())for p in sorted(REVIEWED.glob('*.json'))}).encode())


def verified(url,hosts):
    u=urlsplit(url)
    if u.netloc=='commons.wikimedia.org'and u.netloc in hosts:
        ensure(url=='https://'+u.netloc+u.path and
          re.fullmatch(r'/wiki/File:[A-Za-z0-9._,()-]{8,225}\.pdf',u.path) and '..' not in u.path,'Bad file record')
        return u.netloc
    ensure(u.netloc in hosts and u.scheme=='https' and not u.fragment and not u.query
      and '..' not in u.path and re.fullmatch(r"/[a-zA-Z0-9_./~%-]{2,305}",u.path),'Bad citation URL')
    return u.netloc


def record(db,code,info):
    """Resolve pinned public returns/registers by ID, not nearest year or label."""
    slug(code)
    if 'publicDocument'in info:
        doc=info['publicDocument']
        r=db.execute("SELECT edition,provider,title,url,digest,issued FROM linked_document WHERE id=?",(doc,)).fetchone()
        ensure(r is not None,"Missing shared document "+code)
        ed,kind,title,url,sha,issued=r
        ensure(kind in {'returns','register'},'Unknown basis')
        access='public-index'
        values=(code,title,'archive.org','Lloyd’s Register',issued,kind,url,None,CITE,access,sha,doc,ed,'lloyds-register')
        result={'kind':kind,'url':url,'edition':ed}
    else:
        title,issuer,issued,kind,url,terms,family=(info[k]for k in ('title','issuer','issued','kind','url','terms','family'))
        ensure(kind in HOSTS,code)
        viewer=info.get("viewer")
        sha=info.get("fingerprint")
        ensure(re.fullmatch(r'[a-f0-9]{64}',sha or ''),'Missing archive fingerprint: '+code)
        if issued:ensure(date(issued),'Bad issue date')
        host=verified(url,HOSTS[kind])
        if kind=='monograph':
            ensure(url.startswith('https://archive.org/details/') and viewer and
               viewer.startswith(url.replace('/details/','/download/')+'/')and viewer.endswith('.pdf'),'Wrong file for book')
            verified(viewer,{host})
        elif kind=='press-scan':
            # Wikimedia stashes a file under the first and first two characters
            # of the MD5 of its normalized title. This is path validation only.
            from urllib.parse import unquote
            import hashlib
            name=url.split('/wiki/File:')[1]
            prefix=hashlib.md5(name.encode(),usedforsecurity=False).hexdigest()
            root=f'https://upload.wikimedia.org/wikipedia/commons/{prefix[0]}/{prefix[:2]}/'
            ensure(viewer and viewer.startswith(root) and unquote(viewer)==root+name,'PDF must belong to its file page')
            verified(viewer,{'upload.wikimedia.org'})
        else:
            if kind=='register-volume':
                ensure(re.fullmatch(r'https://archive.org/details/[A-Za-z0-9._-]{5,86}',url),'Check register edition')
            ensure(not viewer,"Unexpected viewer")
        access='citation' if host==RNLI else 'public-record'
        values=(code,text(title),host,text(issuer),issued,kind,url,viewer,text(terms),access,sha,None,None,slug(family))
        result=info
    db.execute('INSERT INTO archive_work VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',values)
    return result


def locator(db,src,works,pin,read=True):
    work,part,printed,extra=pin
    info=works[work]
    kind=info['kind']
    page=None
    unit='pdf'
    url=info['url']
    state='scan-read' if read else 'ocr-only'
    data={}
    if part is not None:ensure(type(part)==int and 0<=part<=15000,'Bad part')
    if kind in {'returns','register'}:
        unit='ia-leaf' if kind=='register' else 'pdf'
        url=report_locator(kind,url,part)
        shared=src.execute("SELECT system,id FROM leaf WHERE edition=? AND number=?",(info['edition'],part)).fetchone()
        if shared:
            ensure(shared[0]==unit and shared[1]==token("pg",info['edition'],unit,part),'Mismatched page fingerprint')
            page=shared[1]
        if extra: data['series']=text(extra['series'])
    elif kind in ('annual-services','rescue-report'):
        if 'article'in extra:
            url=extra['article']
            ensure(verified(url,{RNLI})==RNLI and
              url.rsplit('/',1)[0]==info['url'].rsplit('/',1)[0] and
              re.fullmatch(r'/volume/\d+/\d+/[a-z0-9-]+',urlsplit(url).path),'Check issue of article')
        data['pages']='Use the PDF linked by the archive. The article page and the printed locator may differ.'
    elif kind=='transcription':
        state='page-opened'
        unit=extra.get('unit','section')
        ensure(part is None and unit in {'section','article'},'Use subheadings in HTML')
    elif kind in ('monograph','press-scan'):
        ensure(part and not extra, 'Missing PDF page')
        url=info['viewer']+f'#page={part}'
    elif kind=='register-volume':
        unit='ia-leaf'
        url=report_locator('register',url,part)
        data['series']=text(extra['series'])
    else:raise ValueError(kind)
    key=token('ref',work,unit,part)
    db.execute("INSERT INTO pointer VALUES(?,?,?,?,?,?,?,?,?)",(key,work,unit,part,printed or None,url,state,page,pack(data)))
    return key


def subject(db,identity):
    r=db.execute("SELECT id,name,incident FROM ship WHERE slug=?",(identity['slug'],)).fetchone()
    ensure(r and tuple(r)[1:]==(identity['vessel'],identity['date']),"Stale or excluded subject: "+identity['slug'])
    return r[0]


def studies(db,records,pages):
    totals=Counter()
    for part in records:
        code,label,start,end,scope,caution,groups=part['study']
        ensure(date(start) and date(end)and len(start)==len(end)==10,"Invalid study dates")
        db.execute('INSERT INTO study VALUES(?,?,?,?,?,?)',(slug(code),text(label),start,end,text(scope),text(caution)))
        totals['studies']+=1
        for row in part['cases']:
            ensure(row['study']==code and len(row['observations'])>=1,'Orphan findings')
            sid=subject(db,row)
            db.execute('INSERT INTO discussion VALUES(?,?,?,?,?)',(sid,code,row['state'],text(row['summary']),text(row['question'])))
            totals['cases']+=1
            for pin,locator,field,topic,relation,note,observed,meaning in row['observations']:
                ptr=pages[pin]
                if observed is not None:ensure(date(observed),'Invalid observation date')
                key=token("finding",row['slug'],ptr,locator,field)
                db.execute("INSERT INTO finding VALUES(?,?,?,?,?,?,?,?,?,?)",
                    (key,sid,ptr,text(locator),field,text(topic),relation,text(note),observed,meaning))
                totals['observations']+=1
        for group in groups:
            target=db.execute("SELECT id FROM reading WHERE key=?",(group,)).fetchone()
            ensure(target is not None,'Stale reading group '+group)
            db.execute("INSERT INTO study_reading VALUES(?,?)",(code,target[0]))
    return totals


def rescue_index(db,works,data):
    seen=set()
    for identity in data:
        ship=subject(db,identity)
        when=identity["date"]
        dt.date.fromisoformat(when)
        page=identity["page"]
        work="service-"+when[:4]
        year=works[work]
        ensure(int(year['issued'][:4])==int(when[:4])+1 and year['kind']=='annual-services','Check rescue index volume')
        rid=token('ref',work,'pdf',page)
        if rid not in seen:
            if not db.execute("SELECT 1 FROM pointer WHERE key=?",(rid,)).fetchone():
                locator(db,None,works,[work,page,None,{}],False)
            seen.add(rid)
        db.execute('INSERT INTO rescue_index VALUES(?,?,?)',(ship,rid,identity["down"]))


def attribution(db):
    """Distinct catalog records can lead back to one already-cited text."""
    db.execute("""INSERT INTO work_origin
        SELECT DISTINCT w.code,m.source,'shared-document' FROM archive_work w
        JOIN copy c ON c.document=w.shared_id JOIN address a ON c.id=a.copy
        JOIN mention m ON a.mention=m.id WHERE w.shared_id IS NOT NULL""")
    db.execute("""INSERT OR IGNORE INTO work_origin
         SELECT w.code,d.source,'same-return' FROM archive_work w
         JOIN dependency d ON d.key=w.shared_id WHERE d.type='same-return'""")
    db.execute("""INSERT OR IGNORE INTO work_origin SELECT w.code,m.source,'same-url'
         FROM archive_work w JOIN copy c ON w.url=c.url JOIN address a ON c.id=a.copy
         JOIN mention m ON a.mention=m.id""")
    # URLs aren't always transmitted by the citation template. The outlet,
    # title, year in the title and placement narrow the transcription match.
    db.execute("""INSERT OR IGNORE INTO work_origin
      SELECT DISTINCT w.code,s.id,'same-compilation-lead' FROM archive_work w
      JOIN source s ON s.title=w.title AND s.kind='web'
      JOIN mention m ON m.source=s.id WHERE w.kind='transcription'
      AND json_extract(m.fields,'$.publisher')='University of Liverpool'""")


def reports(db):
    """Capture competing attributions without matching vessels by name."""
    items=db.execute("""
      SELECT s.id,s.key,s.dated,s.publication,s.title_key,x.ship FROM source s
      JOIN ship_source x ON s.id=x.source
      WHERE s.kind='press' AND length(s.dated)=10 AND s.common_title=0 AND x.flags=0
      AND length(s.title_key)>=9 AND s.publication IS NOT NULL
      ORDER BY s.title_key,s.dated,s.key,x.ship""")
    prior=defaultdict(list)
    groups=defaultdict(set)
    pairs={}
    for sid,key,stamp,pub,title,ship in items:
        dt0=dt.date.fromisoformat(stamp)
        for dt1,other,outlet,anchor in prior[(ship,title)]:
            gap=(dt0-dt1).days
            if pub==outlet or gap>5:continue
            pair=token("parallel",*sorted([anchor,key]))
            pairs[pair]=(sid,other,gap)
            groups[pair].add(ship)
        prior[(ship,title)].append((dt0,sid,pub,key))
    for pair,(sid,other,gap) in sorted(pairs.items()):
        for ref in sorted((sid,other)):
            db.execute("INSERT INTO parallel_report VALUES(?,?,?)",
                (pair,ref,'matching-title-day'if gap==0 else 'matching-title-within-five-days'))
        db.executemany("INSERT INTO report_subject VALUES(?,?)",[(s,pair) for s in sorted(groups[pair])])
    return len(groups)


def load(db,src,expected):
    totals={}
    ensure(pinned()==expected,'Editorial files drifted')
    def read(path):return json.loads(path.read_bytes())
    works={k:record(db,k,v)for k,v in read(REVIEWED/'books.json').items()}
    pages={}
    for path in sorted(REVIEWED.glob("*-pointers.json")):
        for key,pin in read(path).items():
            ensure(key not in pages,"Duplicated pointer label")
            pages[key]=locator(db,src,works,pin)
    parts=[read(f) for f in sorted(REVIEWED.glob("*.json"))
           if f.name not in ('books.json','annual.json','library.json','samples.json')and not f.name.endswith('-pointers.json')]
    totals.update(studies(db,parts,pages))
    annual=read(REVIEWED/'annual.json')
    rescue_index(db,works,annual)
    totals['lookups']=len(annual)
    attribution(db)
    totals['parallel']=reports(db)
    check=db.execute("""SELECT d.ship FROM discussion d LEFT JOIN finding f ON d.ship=f.ship
       LEFT JOIN pointer p ON p.key=f.pointer LEFT JOIN archive_work w ON w.code=p.work GROUP BY d.ship
       HAVING count(*)<2  OR max(p.state IN('ocr-only','metadata-only'))=1 LIMIT 1""").fetchone()
    ensure(not check,'Too few observations or inaccessible lead: '+str(check))
    ensure(not db.execute("""SELECT 1 FROM pointer p WHERE p.state!='ocr-only'
         AND NOT EXISTS (SELECT 1 FROM finding f WHERE f.pointer=p.key) LIMIT 1""").fetchone(),'Pointer without reading')
    totals['works']=len(works)
    totals['familiesCompared']=db.execute("""select count(*) from (
         select f.ship from finding f join pointer p on p.key=f.pointer join archive_work w on w.code=p.work
         group by f.ship having count(distinct w.family)>1)""").fetchone()[0]
    return dict(studies=totals,pinnedStudies=expected,studyNotes=CREDITS)
