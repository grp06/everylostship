"""Extract bibliographic identifiers. No fetching, no claims about actual content."""
import datetime as dt
import hashlib
import json
import re
import unicodedata
from urllib.parse import parse_qs, unquote, urlsplit, urlunsplit

MAX_URL = 640
COUNTS = re.compile(r"^(?:col\.\s*([A-Z](?:\s*[-–]\s*[A-Z])?),\s*)?(?:p\.\s*-?\s*)?(\d+[a-z]?(?:\s*[-–,]\s*\d+[a-z]?)*)$",re.I)
CONTROL=re.compile(r'[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\u200b\ufeff]')
WORDS = re.compile(r"[\w]+", re.UNICODE)
HOST=re.compile(r"(?=.{3,250}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,32}")
# Keep direct source locators only for known public libraries, publishers and catalogs.
# No server ever follows these links. Additional providers must be reviewed first.
HOSTS = frozenset("""
babel.hathitrust.org hdl.handle.net catalog.hathitrust.org archive.org books.google.com
books.google.co.uk books.google.com.au books.google.ca books.google.nl books.google.de
www.thegazette.co.uk www.london-gazette.co.uk www.edinburgh-gazette.co.uk
www.britishnewspaperarchive.co.uk britishnewspaperarchive.co.uk link.gale.com
trove.nla.gov.au nla.gov.au paperspast.natlib.govt.nz natlib.govt.nz
chroniclingamerica.loc.gov www.loc.gov loc.gov www.newspapers.com newspaperarchive.com
www.newspaperarchive.com www.nytimes.com timesmachine.nytimes.com www.thetimes.co.uk
lloyds-production.s3.amazonaws.com hec.lrfoundation.org.uk www.lrfoundation.org.uk
www.gov.uk assets.publishing.service.gov.uk www.nationalarchives.gov.uk discovery.nationalarchives.gov.uk
history.navy.mil www.history.navy.mil www.uscg.mil www.history.uscg.mil www.navsource.org
www.nps.gov www.usni.org maritime.org www.maritimequest.com
www.fisheries.noaa.gov www.noaa.gov www.ntsb.gov www.atsb.gov.au www.tsb.gc.ca www.taic.org.nz
www.ibiblio.org ibiblio.org www.historyofwar.org www.dreadnoughtproject.org
www.naval-history.net naval-history.net fleetairarmarchive.net www.heritage.nf.ca
archives.canada.ca central.bac-lac.gc.ca digital.library.unt.edu digitalmaine.com
www.gutenberg.org digitallibrary.un.org www.biodiversitylibrary.org gallica.bnf.fr
www.british-history.ac.uk www.canadiana.ca canadiana.ca digital.nls.uk doi.org www.jstor.org
www.oireachtas.ie www.nzlii.org www.bailii.org www.parliament.uk api.parliament.uk
publications.parliament.uk www.maritimequest.com www.wartimememoriesproject.com
""".split())
TRACK = re.compile(r"^(?:utm_\w+|fbclid|gclid|ref_src|sourceid|sig|signature|spm|u|auth|token|key|session|sessionid|accesskey|x-amz-.*)=",re.I)


def squish(s):
    return ' '.join(CONTROL.sub(' ',unicodedata.normalize("NFC",s or "")).split())


def heading(s):
    return squish(s).replace("Nº","No.").casefold()


def fold(s):
    return ' '.join(WORDS.findall(unicodedata.normalize("NFKC",squish(s).replace("’","'")).casefold()))


def compact(**v):
    return {k:x for k,x in v.items() if x and (not isinstance(x,str) or len(x)<=MAX_URL)}


def pack(obj):
    return json.dumps(obj, ensure_ascii=False,sort_keys=True,separators=(',',':'))


def token(tag, *items):
    return tag+'-'+hashlib.sha256(pack(items).encode()).hexdigest()[:24]


def date(value):
    if not re.fullmatch(r"\d{4}(?:-\d\d(?:-\d\d)?)?",value or ""):return
    try:
        dt.date.fromisoformat(value+"-01"*((10-len(value))//3))
    except ValueError:
        return
    return value


def pages(raw):
    if not raw:return None,None
    m=COUNTS.fullmatch(squish(raw))
    if not m:
        cols=re.fullmatch(r"col\.\s*([A-Z](?:\s*[-–,]\s*[A-Z])*)(?:,\s*pp?\.\s*-?(\d+(?:\s*[-–,]\s*\d+)*))?",squish(raw),re.I)
        if cols:return re.sub(r"\s+","",cols[2]).replace("–","-") if cols[2] else None,re.sub(r"\s+","",cols[1]).replace("–","-").upper()
        return None,None
    return re.sub(r"\s+","",m[2]).replace("–","-"), re.sub(r"\s+","",m[1]).replace("–","-").upper() if m[1] else None


def safe_url(raw):
    if not raw or len(raw)>MAX_URL or CONTROL.search(raw) or re.search(r'[\s<>"\\]',raw):
        return
    if raw.startswith('//'): raw='https:'+raw
    try:
        u=urlsplit(raw)
        h=u.netloc.lower()
        if u.scheme not in {"https","http"} or not HOST.fullmatch(h) or h not in HOSTS:
            return
        if re.search(r"[\x00-\x1f\\\x7f]",unquote(raw)) or re.search(r"(?:^|/)\.\.?(?:/|$)",unquote(u.path)):
            return
        if not u.path or u.path=='/':return
        if re.search(r"(?:javascript|file|data):|https?://|\b(?:redirect|login|logon|sign[-_]?in|auth)(?:[/?=]|$)",unquote(u.path+'?'+u.query),re.I):
            return
        if h=='link.gale.com':
            if not re.fullmatch(r'/apps/doc/[a-zA-Z0-9]+/[A-Z0-9]+',u.path):return
            return 'https://link.gale.com'+u.path
        q='&'.join(p for p in u.query.split('&') if not TRACK.match(unquote(p)))
        if re.search(r'(?:^|[&;])[^=]*(?:user|email|pass|token|key|session|secret|credential|sid|auth)[^=]*=',unquote(q),re.I):
            return
        # Fragments can contain private state or search strings. Only printed page jumps survive.
        anchor=u.fragment if re.fullmatch(r"page=\d{1,5}",u.fragment) else ''
        return urlunsplit((u.scheme,h,u.path,q,anchor))
    except (ValueError,UnicodeError):return


def hathi(url):
    u=urlsplit(url or '')
    parts=parse_qs(unquote(u.query).replace(';','&'))
    if u.netloc=='hdl.handle.net' and u.path.startswith('/2027/'):
        ident=u.path.split('/',2)[2]
    elif u.netloc=='babel.hathitrust.org' and u.path=='/cgi/pt':
        ident=parts.get('id',[''])[0]
    else:return
    if not re.fullmatch(r"[a-z0-9]{2,10}\.[A-Za-z0-9.+_\-:]{3,76}",ident):return
    val=parts.get('seq',[''])[0]
    seq=int(val) if re.fullmatch(r"[1-9]\d{0,4}",val) and len(parts.get('seq',[]))==1 else None
    return ident,seq


def archive_url(url):
    """Stable identity for explicitly cited archive records, independent of tracking/view options."""
    if not url:return
    u=urlsplit(url)
    h=hathi(url)
    if h:
        volume,seq=h
        return 'https://babel.hathitrust.org/cgi/pt?id='+volume+(f'&seq={seq}' if seq else '')
    if u.netloc=='link.gale.com' and re.fullmatch(r'/apps/doc/[a-zA-Z0-9]+/[A-Z0-9]+',u.path):
        return 'https://link.gale.com'+u.path
    if u.netloc in {'nla.gov.au','trove.nla.gov.au'}:
        m=re.fullmatch(r'/(?:nla\.news-article|newspaper/article/)(\d+)/?',u.path)
        if m:return 'https://trove.nla.gov.au/newspaper/article/'+m[1]
    return url


def metadata(span):
    """OpenURL fields inside a specific note. Skip non-bibliographic template internals."""
    try:q=parse_qs(span.get('title'),max_num_fields=90)
    except ValueError:return
    def field(k):
        for v in q.get(k if k=='rft_id' else 'rft.'+k,[]):
            v=squish(v)
            if v and len(v)<=350:return v
        return ''
    cite=span.getprevious()
    while cite is not None and cite.tag in {'link','style'}:cite=cite.getprevious()
    role=''
    if cite is not None and cite.tag=='cite':
        role=next((k for k in cite.get('class','').split() if k in ('web','news','book','report','journal','encyclopaedia','magazine','periodical','pressrelease','thesis','map','document')),'')
    title=field('atitle') or field('btitle')
    journal=field('jtitle')
    if journal and fold(journal) in {'world casualty statistics','wreck returns','casualty returns'}:role='return'
    elif role=='news' or fold(journal) in {"lloyd s list","new lloyd s list"}:role='press'
    elif not role:role='periodical' if journal else 'other'
    dt=field('date')
    if not title and not journal:return
    return compact(kind=role,title=title,publication=journal,dated=dt,issue=field('issue'),locator=field('pages'),
                   publisher=field('pub'),volume=field('volume'),isbn=field('isbn'),
                   url=safe_url(field('rft_id')))
