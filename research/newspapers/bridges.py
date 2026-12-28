"""Join public lead identities to existing printed works, page by page.

A shared page gives a reason to read together. It does not imply that two
subjects are the same ship, the same accident or even both present in print.
"""
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
import gzip
import json
import re

from collect import ROOT, digest
from metadata import fold, pack

HINTS='scan-hints.json.gz'
VOLUMES=ROOT/'research/archive/volumes.json'
CROSS='ocr_candidate'
CATALOGS={'fr','ie','ns','sa','ukho','wa','wiki'}
FAMILIES={'register_candidate':'register','report_candidate':'maib','ocr_candidate':'returns'}
FINDING_AID={
 'attribution':'Lloyd’s Register Foundation, Heritage & Education Centre via Internet Archive. Digitized casualty returns, 1890 to 2000. Candidate page and line references to public records adapted from the project document index. Check publisher terms before reusing scans.',
 'url':'https://archive.org/details/HECCR1890',
 'basis':'A repeated OCR reading is still the same page. A name hit or a print locator is a place to look. Read the vessel column and casualty line, then check identity and chronology against another account.',
 'units':'PDF pages and normalized OCR row/line numbers start at 1. Register leaves start at 0. Estimated vertical positions run from 0 (top) to 1000 (bottom). OCR printed numbers can be wrong.',
}

def pins():
    return {'index':json.loads((ROOT/'research/geography/manifests/audit.json').read_bytes())['archive']['ocr'],
        'volumes':digest(VOLUMES.read_bytes())}


def hints(cache,mask):
    raw=(cache/HINTS).read_bytes()
    if digest(raw)!=mask:raise ValueError("Unpinned OCR finding aid")
    values=json.loads(gzip.decompress(raw))
    if pins()!={'index':values['basis'],'volumes':values['volumes']}:raise ValueError("Unknown OCR index")
    return values


def credits():
    return {p["id"]:{key:p[key]for key in ('id','name','attribution','license','licenseUrl','edition','source','sha256') if p.get(key)}
            for p in json.loads((ROOT/'public/data/index.json').read_bytes())['files'] if p['id']in CATALOGS}


def report_locator(provider,url,number):
    u=urlsplit(url)
    if (u.scheme!='https' or u.fragment or u.query):raise ValueError('Unapproved document URL')
    if provider=='returns' and u.netloc=='archive.org'and re.fullmatch(r'/download/HECCR1890/\d{4}\.pdf',u.path) and 0<number<999:
        return f'{url}#page={number}'
    if provider=='register' and u.netloc=='archive.org' and re.fullmatch(r'/details/[A-Za-z0-9._-]{5,86}',u.path)and 0<=number<10000:
        return f'{url}/page/n{number}'
    if provider=='maib' and u.netloc=='www.gov.uk' and re.fullmatch(r'/maib-reports/[a-z0-9\-]+/?',u.path)and number is None:
        return url
    raise ValueError('Unrecognized archive link')


def usable_hint(h):
    for k in ('positions','lines'):
        if type(h[k])!=int or not 0<=h[k]<100:raise ValueError('Bad lead: '+k)
    for k in ('row','cell','other','printed','down'):
        n=h[k]
        if n is not None and (type(n)!=int or not 1<=n<5000 or (k=='down' and n>1000)):raise ValueError('Invalid number: '+k)
    if bool(h['row'])!=(h['positions']==1) or bool(h['cell'])!=bool(h['row']):raise ValueError('Bad row')
    if bool(h['other'])!=(h['lines']==1):raise ValueError('Bad alternate row')
    if h['down'] and not h['row']:raise ValueError('Unanchored PDF locator')
    if h['mode'] not in {'catalog','without-type','review'}:raise ValueError('Unknown row rule')
    if h['mode']=='review' and (h['positions'] or h['lines']):raise ValueError('Unresolved row')
    if h['mode']=='review':return 'no-repeat'
    if h['positions']>1 or h['lines']>1:return 'several'
    if h['row'] and h['other']:return 'both'
    if h['row']:return "positioned"
    return "second"


def apply(db,original,assets,hold):
    """Never load withheld catalog rows or any position/interpretation fields."""
    pages=assets['rows']
    # The upstream catalog label comes with its own source credit. Preserve both
    # when an already-indexed wiki slug has a different preferred collection.
    found=dict(db.execute("SELECT slug,id FROM ship"))
    new=0
    known=set()
    documents={}
    leaves={}
    used={}
    counts=Counter()
    with_wiki=set()
    # Ship IDs in the two databases are deliberately unrelated. Stable slug and
    # exact upstream scan/page IDs are the only bridge.
    query="""
    SELECT s.id,s.slug,s.name,s.year,s.date,d.collection,o.collection,o.key,o.priority,o.type
    FROM subject s JOIN citation c ON s.id=c.subject JOIN edition e ON e.id=c.edition
    JOIN document d ON d.id=e.document LEFT JOIN opportunity o ON o.subject=s.id
    WHERE c.basis='catalog' AND c.variant IS NULL AND s.kind='catalog'
      AND s.id IN (SELECT subject FROM citation WHERE basis IN ('ocr_candidate','report_candidate','register_candidate'))
    ORDER BY s.slug,d.id"""
    for original_id,slug,name,year,stamp,coll,otarget,task,tier,question in original.execute(query):
        if coll not in CATALOGS or slug in hold or original_id in used:raise ValueError('Unrecognized public subject')
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,119}',slug) or len(name)>160:raise ValueError('Bad public subject')
        sid=found.get(slug)
        if sid:
            if coll!='wiki' or db.execute("SELECT name,incident FROM ship WHERE id=?",(sid,)).fetchone()!=(name,stamp):
                raise ValueError('Catalog record collision: '+slug)
            with_wiki.add(sid)
        else:
            if coll=='wiki' or task and otarget!=coll:raise ValueError('No safe catalog anchor')
            sid=db.execute('INSERT INTO ship VALUES(NULL,?,?,?,?,?,?,?,?,?)',
              (slug,name,fold(name),stamp,year,coll,task,tier,question)).lastrowid
            found[slug]=sid
            new+=1
        used[original_id]=(sid,slug)
    if new:db.execute("""INSERT INTO ship_stats SELECT s.id,0,0,0,0,0,0,0,0,0,0,0
      FROM ship s WHERE NOT EXISTS(SELECT 1 FROM ship_stats r WHERE r.ship=s.id)""")
    # Current manifest has one frozen edition for each register/return. Native
    # issue URLs and first-leaf conventions remain intact.
    rows=original.execute("""SELECT s.id,d.id,e.id,d.collection,d.title,d.original,e.version,e.digest,
        c.number,l.id,l.system,c.basis,e.coverage
        FROM citation c JOIN subject s ON s.id=c.subject JOIN edition e ON c.edition=e.id
        JOIN document d ON d.id=e.document
        LEFT JOIN leaf l ON l.edition=c.edition AND l.number=c.number
        WHERE c.basis IN ('ocr_candidate','register_candidate','report_candidate')
        ORDER BY s.slug,e.id,c.number""")
    for subject,doc,ed,provider,title,url,version,sha,n,leaf,system,basis,issued in rows:
        if FAMILIES.get(basis)!=provider or subject not in used:raise ValueError('Missing public source')
        sid,slug=used[subject]
        locator=report_locator(provider,url,n)
        if provider=='returns' and (system!='pdf' or not sha or sha!=version):raise ValueError('Return not pinned')
        if provider=='register'and system!='ia-leaf':raise ValueError('Use leaf number for vessel register')
        if ed not in documents:
            documents[ed]=doc
            db.execute("INSERT INTO linked_document VALUES(?,?,?,?,?,?,?,?)",(doc,ed,provider,title,url,version,sha,issued))
        if n is not None:
            if not leaf:raise ValueError('Lost scan pointer')
            if leaf not in leaves:
                leaves[leaf]=(ed,n)
                db.execute("INSERT INTO linked_page VALUES(?,?,?,?,?)",(leaf,ed,n,system,locator))
            elif leaves[leaf]!=(ed,n):raise ValueError('Mismatched page ID')
        db.execute("INSERT INTO upstream VALUES(?,?,?,?)",(sid,ed,leaf,basis))
        counts[basis]+=1
        if basis==CROSS:
            if slug in known:raise ValueError('Multiple candidate pages')
            known.add(slug)
            h=pages.get(slug)
            if not h or h['page']!=leaf or h['number']!=n:raise ValueError('OCR locator drift '+slug)
            method=usable_hint(h)
            db.execute("INSERT INTO page_hint VALUES(?,?,?,?,?,?,?,?,?,?,?)",(sid,leaf,h['mode'],method,h['printed'],h['row'],h['cell'],h['other'],h['positions'],h['lines'],h['down']))
    if known!=set(pages):raise ValueError('Different or missing OCR leads')
    # Work-level and page-level are different possible dependencies. Never
    # mark all the unrelated borrowers of one volume as the same ship.
    db.execute("""INSERT OR IGNORE INTO dependency SELECT 'existing-work',document,source FROM crosswalk""")
    db.execute("""INSERT OR IGNORE INTO dependency SELECT 'existing-page',page,source FROM crosswalk
                  WHERE page IS NOT NULL""")
    if db.execute("""SELECT 1 FROM page_hint p LEFT JOIN upstream u ON u.ship=p.ship AND u.page=p.page
                      WHERE u.basis IS NOT 'ocr_candidate' LIMIT 1""").fetchone():raise ValueError('Page owner drift')
    totals=dict(sorted(counts.items()))
    totals.update(imported=new,wiki=len(with_wiki),returns=len(known),pages=len(leaves),editions=len(documents))
    return {'documents':totals, 'pageHints':{'index':assets['basis'],'volumes':assets['volumes'],'engine':assets['engine']} }
