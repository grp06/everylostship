"""Conservative finding aid for newspaper issues. No article matches.

Extract just relevant code/date pairs from the open British Library metadata
on Zenodo. Never fetch an article, guess a viewer URL or copy the newspaper.
"""
from collections import defaultdict
import csv
import io
import re
import zipfile
from collect import digest
from identities import BRITISH, ymd
from metadata import fold, pack

RECORD='15102269'
DIRECTORY='https://doi.org/10.5281/zenodo.'+RECORD
CREDITS={
 'label':'T. Hobson, K. Westerling, K. McDonough, D. Wilson, N. Pedrazzini & K. Beelen (2025). LwMDB Simplified Exports. Zenodo.',
 'url':DIRECTORY, 'license':'CC BY 4.0','terms':'https://creativecommons.org/licenses/by/4.0/',
 'changes':'Filtered, joined and grouped dated issue metadata. Cite the issue code and DOI. Archive access may require a subscription.',
 'caution':'Only a date and title or cited code match. No article contents, vessel identity, edition, printed page or issue number verified.',
}
FILES={
 'lwmdb_issues.zip':'b00e359decd5fe3a79c108bbaf3aefd824130a466a4e72e2e3d70a7622e91abc',
 'lwmdb_titles.csv':'562de43221ae2f18b67d368211447279fb26d5bbaf1b7d6456b20ea6d6c1321d',
}
# Seven-digit publication codes for reviewed mastheads. Sometimes a regional
# name corresponds to several series. Avoid generic names (Star, Times, Mail).
# Daily News (0000051 London) and The Standard (0000183 London) also recur
# in dated references with an archive ID. These are still candidate holdings.
ALLOW=frozenset({
  31,33,34,38,45,47,51,53,54,56,60,61,62,63,64,65,69,71,73,74,75,76,
  78,79,81,82,83,85,86,87,92,94,104,155,156,160,162,165,174,177,180,
  183,186,269,499,502,503,504,570,609,748,861,1702,1941,
})


def name_key(s):
    bare=re.sub(r"^the ","",fold(s.replace('&',' and ')))
    return re.sub(r" etc$","",bare)


def name_options(label,index):
    # One local short label refers to the London Standard, supported by the
    # transcribed BL codes. Avoid the unqualified "Standard" regional title.
    if name_key(label)=='standard' and fold(label)!='the standard':return set()
    return index.get(name_key(label),set())


def titles_for(rows):
    titles={}
    choices=defaultdict(set)
    for t in rows:
        code=t['publication_code']
        if not re.fullmatch(r'\d{7}',code):continue
        if code in titles and titles[code]['newspaper_title']!=t['newspaper_title']:
            raise ValueError("Conflicting titles in issue directory")
        titles[code]=t
        if int(code)in ALLOW:
            choices[name_key(t["newspaper_title"])].add(code)
    return titles,choices


def checked_tables(cache):
    for name,want in FILES.items():
        if digest((cache/name).read_bytes())!=want:raise ValueError('LwMDB changed, review metadata version')
    with (cache/'lwmdb_titles.csv').open(encoding='utf8',newline='') as f:
        return titles_for(csv.DictReader(f,delimiter='|'))


def load_records(meta,wanted):
    by_id=defaultdict(set)
    # Keep leading zeroes. An issue code is not an article ID.
    with zipfile.ZipFile(meta) as z:
        if z.namelist()!=['lwmdb_issues.csv'] or z.infolist()[0].file_size>400_000_000:raise ValueError('Incorrect release')
        with io.TextIOWrapper(z.open('lwmdb_issues.csv'),encoding='utf8',newline='') as f:
            if f.readline().strip()!='issue_id|issue_code|date|data_provider|newspaper_id|publication_code':
                raise ValueError("Different issue fields")
            for line in f:
                row,identifier,day,org,paper,code=line.rstrip('\r\n').split('|')
                if (code,day) not in wanted:continue
                if not(row.isdigit() and paper.isdigit() and identifier==code+'-'+day.replace('-','')):
                    raise ValueError('Invalid BL locator')
                by_id[code,day].add((identifier,row,paper,org))
    return by_id


def match(library,day,candidates,external):
    """An explicit locator can veto a date or a title. Missing coverage proves nothing."""
    if external:
        if len(external)!=1:return None,'inconsistent-addresses'
        k,when=next(iter(external))
        if day!=when:return None,'address-date'
        if candidates and k not in candidates:return None,'address-title'
        return (k,'code') if (k,when) in library else (None,None)
    matches=[p for p in sorted(candidates) if (p,day)in library]
    if len(matches)>1:return None,'ambiguous-series'
    if matches:
        code=matches[0]
        return code,'masthead' if len(candidates)==1 else 'title-range'
    return None,None


def expand(cache,db):
    titles,index=checked_tables(cache)
    direct=defaultdict(set)
    for issued,url in db.execute("""SELECT s.issued,c.url FROM copy c JOIN address a ON a.copy=c.id JOIN mention m ON m.id=a.mention
        JOIN source s ON m.source=s.id WHERE c.provider='bna' AND s.issued IS NOT NULL ORDER BY s.issued,c.url"""):
        k=BRITISH.fullmatch(url)
        if k:direct[issued].add((k[1],ymd(k[2])))
    records=db.execute("""SELECT i.id,i.key,i.dated,p.name,i.number,i.volume
        FROM issue i JOIN publication p ON p.id=i.publication ORDER BY i.id""").fetchall()
    wanted=set()
    options={}
    for issue,key,day,name,serial,volume in records:
        options[issue]=name_options(name,index)
        wanted.update((k,day)for k in options[issue])
        wanted.update(direct.get(issue,set()))
    return populate(records,titles,load_records(cache/'lwmdb_issues.zip',wanted),options,direct)


def populate(records,titles,catalog,options,direct):
    matches={}
    rows={}
    conflicts={}
    numbers=defaultdict(set)
    for iid,key,day,publication,serial,volume in records:
        code,basis=match(catalog,day,options[iid],direct.get(iid))
        if not code:
            if basis:conflicts[key]=basis
            continue
        stored=sorted(catalog[code,day])
        ident,_,_,_=stored[0]
        if any(a!=ident for a,b,c,d in stored):raise ValueError('Same publication code/day with distinct issue keys')
        record=titles.get(code)
        if record and {item[2]for item in stored}!={record["newspaper_id"]}:raise ValueError('Publication ID mismatch')
        if not record or name_key(record['newspaper_title'])!=name_key(publication):
            if basis!='code':raise ValueError('Unreviewed title')
            basis='code-only'
        label=record['newspaper_title'] if record else None
        rows[ident]=[ident,day,code,label,sorted({b for a,b,c,d in stored}),
                       sorted({c for a,b,c,d in stored}),sorted({d for a,b,c,d in stored})]
        matches[key]=[ident,basis]
        if serial:numbers[ident].add(clean_serial(serial))
    return {'credits':CREDITS,'inputs':FILES,'issues':rows,'found':matches,'attention':conflicts,
      'numbers':sorted(ident for ident,ns in numbers.items() if len(ns)>1)}


def clean_serial(s):
    return re.sub(r"(?<=\d)[,\s]+(?=\d)",'',s or '').strip().upper()


def apply(db,data):
    """Keep contextual serial metadata apart from addresses supplied by citations."""
    db.executemany("INSERT INTO uk_issue VALUES(?,?,?,?,?,?,?)",
      [(k,d,c,t,pack(n),pack(p),pack(providers)) for k,d,c,t,n,p,providers in sorted(data["issues"].values())])
    db.execute('CREATE TEMP TABLE holding(key TEXT PRIMARY KEY,code TEXT,basis TEXT)')
    db.executemany("INSERT INTO holding VALUES(?,?,?)",[(k,code,basis) for k,(code,basis) in sorted(data["found"].items())])
    db.executemany("INSERT INTO holding VALUES(?,NULL,?)",sorted(data["attention"].items()))
    db.execute("""INSERT INTO uk_match SELECT i.id,h.code,h.basis FROM holding h JOIN issue i ON h.key=i.key ORDER BY i.id""")
    db.execute('DROP TABLE holding')
    db.execute("""INSERT OR IGNORE INTO dependency SELECT 'uk-issue',h.issue_code,s.id
                   FROM source s JOIN uk_match h ON h.issued=s.issued WHERE h.issue_code IS NOT NULL AND h.basis!='code-only' """)
    db.execute("""INSERT OR IGNORE INTO problem SELECT m.id,'archive-variant','Dated issue references have conflicting archive title codes or dates. Check each transcribed link.'
      FROM mention m JOIN source s ON m.source=s.id JOIN uk_match h ON h.issued=s.issued
      WHERE h.basis IN ('inconsistent-addresses','address-date','address-title','code-only')""")
    db.executemany("""INSERT OR IGNORE INTO problem
        SELECT m.id,'issue-number','Different serial numbers cite the same archive title and day. Check supplements and printed issue numbers.'
        FROM uk_match h JOIN source s ON s.issued=h.issued JOIN mention m ON m.source=s.id WHERE h.issue_code=?""",[(v,)for v in data['numbers']])
    if db.execute("SELECT 1 FROM uk_match m JOIN uk_issue g ON m.issue_code=g.code JOIN issue i ON i.id=m.issued WHERE i.dated<>g.dated LIMIT 1").fetchone():
        raise ValueError('BL date mismatch')
