"""Build an immutable, independently reproducible research DB. No writes to the app."""
import argparse
import datetime
import gzip
import json
import os
import re
import sqlite3
import tempfile
import time
from collections import Counter,defaultdict
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

import bridges
import editions as uk
from collect import ROOT, CATALOG, digest, lists, name
from hathitrust import load as holding_data
from identities import check_year, dependencies, generic, norm, recognize, work
from library import load_record, page_key
from metadata import archive_url, date, fold, hathi, heading, pack, safe_url, token
from parse_lists import VERSION,catalog,section

HERE=Path(__file__).resolve().parent
FORMAT='ship-bibliography-v1'
CREDITS={
    'source':'Wikipedia contributors',
    'link':'https://en.wikipedia.org/wiki/Wikipedia:Reusing_Wikipedia_content',
    'catalog':json.loads((CATALOG.parent/"index.json").read_bytes())['files'][-1],
    'license':'CC BY-SA 4.0',
    'terms':'https://creativecommons.org/licenses/by-sa/4.0/',
    'changes':'Dated row associations, extracted fields, normalized source identifiers, indexes and review prompts by Every Lost Ship. Follow each pinned list and anchor for the original citation and history.',
    'hathi':'HathiTrust Digital Library and contributing institutions. Bibliographic API. Access labels apply in the United States and can change.',
    'uk':uk.CREDITS,
    'catalogs':bridges.credits(), 'archive':bridges.FINDING_AID,
    'loc':'Library of Congress, Chronicling America. Check each source for access and rights.',
    'rights':'Bibliographic leads only. Article and scan rights stay with the cited publishers and archives. No texts or scans included.',
}


def require(ok,detail):
    if not ok:raise ValueError(detail)


def readonly(path):
    db=sqlite3.connect(path.resolve().as_uri()+'?mode=ro&immutable=1',uri=True)
    db.row_factory=sqlite3.Row
    return db


def put(db,table,*values):
    names=','.join('?' for _ in values)
    return db.execute(f"INSERT INTO {table} VALUES({names})",values).lastrowid


def checked_json(file):
    return json.loads(gzip.decompress(file.read_bytes()) if file.suffix=='.gz' else file.read_bytes())


def manifest(facts,auxiliary):
    # Input hashes are for offline replay only. Freeze all bibliographic metadata,
    # identifiers and rejected counts. Raw articles, scans and HTML stay private.
    got={}
    for url in lists():
        p=facts/name(url)
        v=checked_json(p)
        require(url==v["url"] and v["version"]==VERSION and isinstance(v["pin"].get("revision"),int),str(p))
        got[url]={**v['pin'],'fields':digest((pack(v)+'\n').encode())}
    return dict(version=VERSION,catalog=digest(CATALOG.read_bytes()),lists=got,
                holdings=digest(pack(holding_data(auxiliary/'hathi')).encode()),issues=uk.FILES,archiveHints=digest((auxiliary/bridges.HINTS).read_bytes()))


def record_release(db,**values):
    db.executemany('INSERT INTO release VALUES(?,?)',[(k,pack(v)) for k,v in sorted(values.items())])


def read_subjects(src,db,inputs):
    """Discover public catalog targets only through the upstream release.

    Ignore missing/withheld slugs. Keep singletons that occur on other lists
    as separate public records. No inference between site records.
    """
    manifest=json.loads(src.execute("SELECT value FROM snapshot WHERE key='manifest'").fetchone()[0])
    require(not manifest.get('priorityOnly'),"A full document index is required")
    available={u:k for k,r in inputs.items() for u in r}
    require(len(available)==sum(len(v) for v in inputs.values()),"Duplicate ship slugs")
    bridge={}
    rows=src.execute("""
        SELECT s.slug,s.name,s.date, d.original, d.id doc, e.id ed,e.version,e.digest, o.collection,
          o.key task,o.priority,o.type
        FROM citation c JOIN subject s ON c.subject=s.id
        JOIN edition e ON c.edition=e.id JOIN document d ON e.document=d.id
        LEFT JOIN opportunity o ON o.subject=c.subject
        WHERE c.basis='list' AND d.collection='wiki' AND s.kind='catalog'
        ORDER BY s.slug""")
    count=0
    subjects={}
    for r in rows:
        slug,url=r['slug'],r['original']
        require(available.get(slug)==url and slug not in subjects,"List/slug drift "+slug)
        pair=inputs[url][slug]
        # The app can prefer a public label from another collection on a shared
        # page. Keep the exact wiki catalog name/date and the common public slug.
        # Do not transfer upstream publication matches across alternate records.
        if r["collection"]=="wiki" and (r["date"] or "")!=pair[1]:raise ValueError("Catalog date drift: "+slug)
        if not url in bridge:bridge[url]=r['doc'],r['ed'],r['version'],r['digest']
        count+=1
        subjects[slug]=put(db,"ship",None,slug,pair[0],fold(pair[0]),pair[1] or None,
            int(pair[1][:4]) if pair[1] else None,'wiki',r['task'] if r['collection']=='wiki' else None,
            r['priority'] if r['collection']=='wiki' else None,r['type'] if r['collection']=='wiki' else None)
    require(count>=220000 and len(bridge)==len(inputs),"Use the full document index")
    return bridge,subjects,manifest,sorted(set(available)-set(subjects))


def editions(src):
    docs={}
    by_item={}
    for r in src.execute("""SELECT d.id,e.id,d.original,e.coverage,e.digest
      FROM document d JOIN edition e ON e.document=d.id WHERE d.collection IN ('returns','register')"""):
        doc,ed,root,year,sha=r
        docs[doc]=(ed,root,year,sha)
        if root.startswith('https://archive.org/details/'):by_item[root]=doc
    return docs,by_item


def page_ocr(path):
    data=json.loads(path.read_bytes())
    if not isinstance(data,dict) or len(data)!=1:raise ValueError("Unrecognized LOC OCR response")
    segment,record=next(iter(data.items()))
    if not isinstance(record.get('full_text'),str):raise ValueError('Missing OCR text')
    return segment,record['full_text']


def loc_records(cache):
    data={}
    for fn in sorted((cache/'loc').glob('loc-*.json')):
        raw=fn.read_bytes()
        info=json.loads(raw)
        issue=info['resource']['url'].split('/resource/')[-1].rstrip('/')
        n=info['pagination']['current']
        require(fn.stem==token('loc',issue,n),"Library cache key drift")
        vals=load_record(raw,issue,n)
        ocr=fn.with_suffix('.ocr')
        if ocr.exists():
            fragment,t=page_ocr(ocr)
            require(fragment==info['segment_id'],"LOC OCR not for this page")
            if t.strip():vals.update(ocr_sha=digest(ocr.read_bytes()),chars=len(t))
        vals.pop("ocr",None)
        data[(issue,n)]=vals
    return data


class Builder:
    def __init__(self,db,subjects,holdings,loc,existing):
        self.db=db
        self.slugs=subjects
        self.volumes=holdings
        self.loc=loc
        self.library,self.archives=existing
        self.members={}
        self.pub_ids={}
        self.issue_ids={}
        self.source_ids={}
        self.copy_ids={}
        self.flag_counts=Counter()
        self.proof=set()

    def publication(self,label):
        if not label:return None
        k=norm(label)
        if k not in self.pub_ids:
            self.pub_ids[k]=put(self.db,'publication',None,token('pub',k),label,fold(label))
        return self.pub_ids[k]

    def item(self,tag,ordinal,anch,org):
        obj=dict(org)
        # Restrict representation links again even for previously extracted rows.
        if raw:=obj.get('url'):
            require(safe_url(raw)==raw and not obj.get('caution'),"Unsafe or flagged external locator")
        provider=recognize(obj.get("url"))
        key,issue,state,pg,col=work(obj,tag,ordinal)
        issued=pub=None
        dated=date(obj.get("dated"))
        yr=int(dated[:4]) if dated else None
        if key not in self.source_ids:
            if obj.get('publication'):
                pub=self.publication(obj['publication'])
                if issue:
                    if issue not in self.issue_ids:
                        self.issue_ids[issue]=put(self.db,'issue',None,issue,pub,dated,obj.get('issue'),obj.get('volume'))
                    issued=self.issue_ids[issue]
            title=obj.get("title")
            family=issue or key
            if not title and pub:display=obj.get("publication")
            elif not title:display=None
            else:display=title
            sid=put(self.db,'source',None,key,obj["kind"],display,fold(display) or None,title,fold(title) or None,issued,
                pub,dated,yr,obj.get('issue'),obj.get('volume'),state,family,int(generic(title)))
            self.source_ids[key]=sid
        sid=self.source_ids[key]
        mid=put(self.db,'mention',None,anch,ordinal,sid,pack(obj),obj.get("locator"),pg,col)
        if obj.get('caution'):
            self.warn(mid,'flagged','This archive reference has been flagged on the source list. Its URL was omitted.')
        if obj.get('dated') and not dated:self.warn(mid,'date-format','The supplied date is invalid or a range.')
        if provider:
            self.copy(mid,obj,*provider)
        for typ,k in dependencies(obj,issue):
            self.db.execute('INSERT OR IGNORE INTO dependency VALUES(?,?,?)',(typ,k,sid))
        return mid

    def warn(self,mid,reason,detail):
        self.db.execute("INSERT OR IGNORE INTO problem VALUES(?,?,?)",(mid,reason,detail))

    def copy(self,mid,item,provider,canonical,scope,locator,access,doc):
        raw=item.get('url')
        data={}
        check='cited_link'
        viewer=None
        url=archive_url(raw)
        if provider=='hathi':
            vol,seq=hathi(url)
            data=self.volumes.get(vol,{})
            if data:
                check='catalog_record'
                viewer='https://catalog.hathitrust.org/Record/'+data['record']
                if data.get('code')=='ic':access='limited'
                elif data.get('code')=='pdus':access='us-only-check'
        elif provider=='loc':
            data=self.loc.get(page_key(url),{})
            if data:
                check='ocr_available' if data.get('ocr_sha') else 'page_metadata'
        elif provider=='ia':
            doc=self.archives.get(canonical)
        elif provider=='lrf':
            if doc not in self.library:doc=None
            else:check='catalog_equivalent'
        if doc:
            version,viewer,_,sha=self.library[doc]
            data={'digest':sha}
        else:version=None
        ident=token('copy',canonical)
        if ident not in self.copy_ids:
            require(safe_url(canonical)==canonical,"Unsafe locator")
            self.copy_ids[ident]=put(self.db,'copy',None,ident,provider,canonical,version,doc,viewer,access,check,pack(data))
        cid=self.copy_ids[ident]
        put(self.db,'address',mid,cid,'as_cited',scope,locator,raw)
        for reason,detail in check_year(item,provider,canonical,data):
            self.warn(mid,reason,detail)
        if doc:self.db.execute("INSERT OR IGNORE INTO dependency VALUES('document',?,(select source from mention where id=?))",(doc,mid))
        if provider=='lrf' and doc:
            yr=doc[-4:]
            clues=re.findall(r'(?<!\d)(?:18|19|20)\d\d(?!\d)',item.get('title','')+" "+item.get('issue',''))
            if clues and yr not in clues:self.warn(mid,'report-year','The cited return and the title or issue appear to specify different years.')
        if provider=='hathi' and locator:
            self.proof.add(hathi(url)[0])

    def load(self,source,rec,expected,bridge):
        page=rec["url"]
        document,ed,version,sha=bridge
        pin=rec['pin']
        require(page==source and rec['version']==VERSION and pin=={k:expected[k] for k in ("revision","sha256")} and
              digest((pack(rec)+'\n').encode())==expected['fields'],"Mismatched parsed list")
        same=version==str(pin['revision'])
        if same:require(sha==pin['sha256'],"Existing revision digest mismatch")
        rev=pin['revision']
        lid=put(self.db,'list_page',None,document,ed,page,rev,pin['sha256'],int(same),pack(rec['rejected']),pack(rec['skipped']))
        anchors={}
        for a,works in sorted(rec["notes"].items()):
            anchor=put(self.db,"note",None,lid,a,len(works))
            anchors[a]=anchor
            for no,obj in enumerate(works,1):
                self.item(token('note',page,rev,a),no,anchor,obj)
        for slug,name0,stamp,dt,t,r,caption,mode,links in rec['rows']:
            sid=self.slugs.get(slug)
            if not sid:
                if slug in expected.get("omitted",[]):continue
                raise ValueError("Unknown slug")
            require((stamp,dt)==section(caption,page) and date(dt),"Caption/date mismatch")
            put(self.db,'entry',sid,lid,name0,stamp,t,r,caption,mode)
            for a,scope,n in links:
                put(self.db,'reference',sid,anchors[a],scope,n)


def current_connections(db,src):
    """Match only an explicit subject + exact shared document. Preserve original basis.
    A lead/candidate remains a lead even when both systems name the same document.
    """
    documents=defaultdict(set)
    for ship,work,ed,doc in db.execute("""SELECT x.ship,x.source,c.edition,c.document FROM ship_source x
        JOIN mention m ON m.source=x.source JOIN address a ON a.mention=m.id
        JOIN copy c ON a.copy=c.id WHERE c.edition IS NOT NULL"""):
        documents[ed].add((ship,work,doc))
    if not documents:return
    slugs=dict(db.execute("SELECT slug,id FROM ship"))
    for slug,doc,ed,number,page,basis in src.execute("""
         SELECT s.slug,e.document,e.id,c.number,l.id,c.basis FROM citation c
         JOIN subject s ON c.subject=s.id JOIN edition e ON c.edition=e.id
         LEFT JOIN leaf l ON l.edition=c.edition AND l.number=c.number
         WHERE e.document LIKE 'return-%' OR e.document LIKE 'register-%' ORDER BY s.slug,e.id,c.number"""):
        ship=slugs.get(slug)
        if not ship:continue
        for owner,work,doc2 in sorted(documents[ed]):
            if ship==owner and doc==doc2:
                put(db,'crosswalk',ship,work,doc,ed,number,page,basis)


def derives(db,src,tail,auxiliary):
    for statement in tail.split(';'):
        if statement.strip():db.execute(statement)
    db.create_function("key_for",-1,token,deterministic=True)
    issue_data=uk.expand(auxiliary,db)
    uk.apply(db,issue_data)
    record_release(db,uk=digest(pack(issue_data).encode()))
    db.executescript((HERE/'joins.sql').read_text())
    current_connections(db,src)


def count(db,q,params=()):
    return db.execute(q,params).fetchone()[0]


def validate(db):
    require(db.execute("PRAGMA foreign_key_check").fetchone() is None,"Broken references")
    require(db.execute("PRAGMA quick_check").fetchone()[0]=='ok',"Integrity")
    checks={
        'wrong-page':"SELECT 1 FROM reference r JOIN entry e ON r.ship=e.ship JOIN note n ON r.note=n.id WHERE n.list<>e.list",
        'orphan-note':"SELECT 1 FROM note n WHERE NOT EXISTS(SELECT 1 FROM reference r WHERE r.note=n.id)",
        'wrong-attachment':"SELECT 1 FROM note n WHERE n.items<>(SELECT count(*) FROM mention m WHERE m.note=n.id)",
        'wrong-stamp':"SELECT 1 FROM entry e JOIN ship s ON e.ship=s.id WHERE substr(e.row_date,1,length(s.incident))<>s.incident",
        'aggregate-drift':"""SELECT 1 FROM ship_source x LEFT JOIN ship s ON s.id=x.ship JOIN mention m ON m.id=x.representative
             WHERE m.source<>x.source OR NOT EXISTS(SELECT 1 FROM reference r WHERE r.note=m.note AND r.ship=x.ship)""",
        'ambiguous-source':"""SELECT 1 FROM mention m JOIN source s ON s.id=m.source
             WHERE s.confidence='lead' GROUP BY s.id HAVING count(*)>1""",
        'wrong-group':"""SELECT 1 FROM group_member p JOIN reading g ON p.reading=g.id
           LEFT JOIN ship_source x ON x.ship=p.ship AND x.source=g.source WHERE x.day IS NULL OR g.reported<>x.day""",
        'wrong-issue':"""SELECT 1 FROM source s JOIN issue i ON i.id=s.issued
            WHERE s.dated IS NOT i.dated OR s.publication IS NOT i.publication""",
        'masked-session':"SELECT 1 FROM mention WHERE fields LIKE '%access_token=%' OR fields LIKE '%sessionid=%'",
    }
    for k,q in checks.items():require(db.execute(q+' LIMIT 1').fetchone() is None,k)
    for table,col in [("source_stats","records"),('ship_stats','sources')]:
        require(count(db,'select sum('+col+') from '+table)==count(db,'select count(*) from ship_source'),"Mismatched coverage")
    require(count(db,'select sum(links) from ship_stats')==count(db,"select sum(occurrences) from reference where scope='description'"),"Inconsistent reference metrics")


def write(path,existing,facts,auxiliary,release,limit=None,linked=None):
    started=time.monotonic()
    with closing(sqlite3.connect(path)) as db,closing(readonly(existing)) as original:
        db.execute('PRAGMA page_size=8192')
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('PRAGMA temp_store=MEMORY')
        db.execute('PRAGMA cache_size=-163840')
        db.execute('PRAGMA journal_mode=OFF')
        db.execute('PRAGMA synchronous=OFF')
        setup,tail=(HERE/'schema.sql').read_text().split('-- indexes\n')
        db.executescript(setup)
        require(release['catalog']==digest(CATALOG.read_bytes()) and release['version']==VERSION, "Stale release")
        require(release['catalog']==original.execute("SELECT digest FROM edition WHERE document='catalog-wiki'").fetchone()[0],"Wrong catalog version")
        titles=lists()
        require(set(release['lists'])==set(titles),"Missing list")
        db.execute('BEGIN')
        inputs=catalog()
        bridge,subjects,app,held=read_subjects(original,db,inputs)
        del inputs
        holdings=holding_data(auxiliary/'hathi')
        require(digest(pack(holdings).encode())==release['holdings'],"Holding cache drift")
        require(release['issues']==uk.FILES,'Issue metadata drift')
        snapshots=loc_records(auxiliary)
        b=Builder(db,subjects,holdings,snapshots,editions(original))
        print(len(subjects),'subjects and',len(snapshots),'LOC records',flush=True)
        for i,page in enumerate(sorted(titles)):
            if limit and i>=limit:break
            record=checked_json(facts/name(page))
            expected=release['lists'][page]
            b.load(page,record,{**expected,"omitted":held},bridge[page])
            if i%250==249:print(i+1,len(b.source_ids),"sources",round(time.monotonic()-started,2),flush=True)
        print('indexing',round(time.monotonic()-started,2),flush=True)
        derives(db,original,tail,auxiliary)
        extra=bridges.apply(db,original,bridges.hints(auxiliary,release['archiveHints']),held)
        print('validating',round(time.monotonic()-started,2),flush=True)
        info=dict(format=FORMAT,inputs=digest(pack(release).encode()),credits=CREDITS,
                  source_version=VERSION,catalog=app['catalog'],omitted=len(held),
                  definitions="A row links to a note. A catalog label is not a content check. A shared issue, scan or same-day reading is not a second independent witness.")
        record_release(db,**info,**extra)
        if linked:linked(db,original)
        db.commit()
        validate(db)
        print('ok',count(db,'select count(*) from ship_source'),"ship/source joins",round(time.monotonic()-started,2),'s',flush=True)


def build(existing,facts,auxiliary,path,pin=None,limit=None,linked=None):
    if path.exists():raise FileExistsError("Choose a new, unused local output file")
    require(path.resolve()!=existing.resolve() and existing.exists(),"Use an existing, complete, read-only snapshot")
    doc=checked_json(pin) if pin else manifest(facts,auxiliary)
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        dest=Path(tmp)/'built.sqlite'
        write(dest,existing,facts,auxiliary,doc,limit,linked)
        os.link(dest,path)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('existing',type=Path)
    p.add_argument('facts',type=Path)
    p.add_argument('auxiliary',type=Path)
    p.add_argument('path',type=Path)
    p.add_argument('--pin',type=Path)
    p.add_argument('--limit',type=int,help='Small local sample only, never release.')
    build(**vars(p.parse_args()))
