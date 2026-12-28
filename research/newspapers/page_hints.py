"""Revisit the pinned public archive leads without copying rows, evidence or locations.

Read only the existing historical snapshot and locally cached volume index.
A name can occur somewhere other than a casualty line, e.g. a port or header.
The second OCR is another reading of the SAME printed page, not a second report.
"""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
import gzip
import json
import re
import sqlite3
from pathlib import Path
from collect import ROOT, digest
from metadata import pack
import sys
sys.path.insert(0,str(ROOT))
from catalog.build import search as target

VOLUMES=ROOT/'research/archive/volumes.json'
OCR_PIN=ROOT/'research/geography/manifests/audit.json'


def checked(file,sha):
    raw=file.read_bytes()
    if digest(raw)!=sha:raise ValueError('Archive checksum drift: '+file.name)
    return raw


def leads(app):
    for s in app.execute("""SELECT s.slug,s.year,s.name,e.document,c.number,l.id,e.digest,o.priority
        FROM subject s JOIN citation c ON c.subject=s.id JOIN edition e ON c.edition=e.id
        JOIN leaf l ON l.edition=e.id AND c.number=l.number
        LEFT JOIN opportunity o ON o.subject=s.id
        WHERE s.kind='catalog' AND c.basis='ocr_candidate' ORDER BY e.document,c.number,s.slug"""):
        slug,year,name,doc,number,leaf,sha,tier=s
        if doc!='return-'+str(year)or number<1:raise ValueError('Different candidate edition')
        yield str(year),number,slug,name,leaf,sha,tier

# Same constrained cell grammar as the public geographic audit. Never run an
# edit-distance search, trust unrestricted OCR substrings or splice columns.
def entries(cell):
    words=re.findall("[a-z0-9]+",cell.lower())
    for i in range(min(len(words),4)):
        if any(len(z)>1 and z.isalpha()for z in words[:i]):break
        for k in range(1,min(4,len(words)-i)+1):
            if i+k==len(words)or words[i+k][0].isdigit():
                yield ' '.join(words[i:i+k])


def find_rows(page,name):
    if page['directory']:raise ValueError('Unexpected directory entry')
    keys=list(dict.fromkeys([target(name),target(re.sub(r" \((?:SS|MV|RMS)\)$","",name))]))
    for i,label in enumerate(keys):
        a=[]
        for ix,r in enumerate(page["rows"],1):
            for col,cell in enumerate(r,1):
                if label in entries(cell):a.append([ix,col])
        b=[n for n,w in enumerate(page.get("alternate",()),1) if label in entries(w)]
        if a or b:return ('catalog' if not i else 'without-type'),label,a,b
    return 'review','',[],[]


def text_bands(words,wanted):
    # Return percent down the PDF crop. Token boundaries and a common baseline
    # prevent a split header or a yard name in an adjacent column being joined.
    index=defaultdict(list)
    for n,(word,x,y)in enumerate(words):index[word].append(n)
    found={}
    for label in wanted:
        parts=label.split()
        if not parts:continue
        rows=[]
        for pos in index.get(parts[0],[]):
            span=words[pos:pos+len(parts)]
            if [k[0] for k in span]!=parts:continue
            x,y=span[0][1:]
            if x>0.54 or y<0.02 or y>0.98:continue
            if any(abs(b-y)>.005 or a>.56 or a<x-.01 for _,a,b in span):continue
            # Ignore nearby alphabetic prefixes and suffixes in longer names.
            # Non-contiguous OCR can still move these cues to different columns.
            start=pos-1
            end=pos+len(parts)
            if start>=0:
                q,u,v=words[start]
                if abs(v-y)<.004 and 0<=x-u<.052 and len(q)>1 and q.isalpha():continue
            if end<len(words):
                q,u,v=words[end]
                if abs(v-y)<.004 and 0<=u-span[-1][1]<min(.14,.01*len(parts[-1])+.018) and q.isalpha():continue
            rows.append(round(y*1000))
        if len(rows)==1:found[label]=rows[0]
    return found


def positioned(pg,wanted):
    left,bottom,right,top=pg.get_bbox()
    if right<=left or top<=bottom or pg.get_rotation():return {}
    txt=pg.get_textpage()
    try:
        s=txt.get_text_range()
        if len(s)!=txt.count_chars():return {}
        words=[]
        for mat in re.finditer(r'[a-zA-Z0-9]+',s):
            start=mat.start();end=mat.end()-1
            p,lo,q,hi=txt.get_charbox(start)
            a,b,c,d=txt.get_charbox(end)
            # Text readers can return a different character count from the PDF
            # when replacement glyphs occur. Ignore impossible positions.
            if a<p-2 or abs(lo-b)>4 or hi<=lo:continue
            words.append((s[start:end+1].lower(),(p-left)/(right-left),(top-(lo+hi)/2)/(top-bottom)))
        return text_bands(words,wanted)
    finally:txt.close()


def trace(index,app,folder=None):
    pins=json.loads(app.execute("SELECT value FROM snapshot WHERE key='manifest'").fetchone()[0])['pins']
    if pins['volumes']!=digest(VOLUMES.read_bytes()) or pins["ocr"]!=json.loads(OCR_PIN.read_bytes())['archive']['ocr']:
        raise ValueError('Use the archive for this document snapshot')
    data=json.loads(gzip.decompress(checked(index,pins["ocr"])))
    if data["version"]!=2:raise ValueError('Unknown archive index')
    books={v["year"]:v for v in data['data']}
    wanted=defaultdict(list)
    for year,num,slug,ship,leaf,sha,tier in leads(app):
        if sha!=books[year]["sha256"]:raise ValueError('Wrong annual return '+year)
        wanted[year,num].append((slug,ship,leaf,tier))
    versions=json.loads(VOLUMES.read_bytes())
    rows={}
    if set(books)!=set(versions):raise ValueError('Missing OCR volume')
    for year,book in sorted(books.items()):
        v=versions[year]
        if v["pages"]!=len(book["pages"]) or v['sha256']!=book['sha256']:
            raise ValueError('Unpinned volume '+year)
        if folder:
            # Separate optional local layer. Do not export any part of the PDFs.
            import pypdfium2 as pdf
            doc=pdf.PdfDocument(checked(folder/(year+'.pdf'),v["sha256"]))
            if len(doc)!=v["pages"]:raise ValueError('Page number drift')
        for i,p in enumerate(book['pages'],1):
            if (year,i)not in wanted:continue
            segment=[]
            for slug,name,leaf,tier in wanted[year,i]:
                basis,word,pdf_cells,alternative=find_rows(p,name)
                segment.append((word,slug))
                if slug in rows:raise ValueError("Repeated document candidate")
                rows[slug]={'page':leaf,'number':i,'printed':p.get('printed'),'mode':basis,
                    'row':pdf_cells[0][0] if len(pdf_cells)==1 else None,'cell':pdf_cells[0][1] if len(pdf_cells)==1 else None,
                    'other':alternative[0] if len(alternative)==1 else None,
                    'positions':len(pdf_cells),'lines':len(alternative),'down':None}
            if folder:
                page=doc[i-1]
                bands=positioned(page,{v for v,k in segment if v and rows[k]['positions']==1})
                page.close()
                for word,slug in segment:
                    if word in bands:rows[slug]['down']=bands[word]
        if folder:doc.close()
        if int(year)%20==0:print(year,len(rows),flush=True)
    return {'basis':pins['ocr'],'volumes':pins['volumes'],'engine':pdf.__version__ if folder and hasattr(pdf,'__version__') else
              str(pdf.PYPDFIUM_INFO) if folder else None,'rows':rows}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('documents',type=Path)
    p.add_argument('index',type=Path)
    p.add_argument('output',type=Path)
    p.add_argument('--scans',type=Path)
    args=p.parse_args()
    with closing(sqlite3.connect(args.documents.resolve().as_uri()+'?mode=ro&immutable=1',uri=True))as app:
        facts=trace(args.index,app,args.scans)
    print(len(facts['rows']),Counter((r['mode'],bool(r['row']),bool(r['other']),bool(r['down']))for r in facts['rows'].values()).most_common())
    with args.output.open("xb")as f:
        f.write(gzip.compress((pack(facts)+'\n').encode(),compresslevel=9,mtime=0))


if __name__=='__main__':main()
