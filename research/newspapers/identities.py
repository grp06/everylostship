"""Publication, issue, citation target, copy and scan identities are different things."""
import re
from urllib.parse import parse_qs, urlsplit

from library import page_key
from metadata import archive_url, date, fold, hathi, compact, pages, safe_url, squish, token

# A contemporary article can be located only from its title, issue and edition.
# Preserve original spelling and distinct city/edition qualifiers. Avoid fuzzy merges.
LL = {"lloyd s list","new lloyd s list"}
S3=re.compile(r"https://lloyds-production\.s3\.amazonaws\.com/_file/general/((?:18|19|20)\d{2})-casualty-returns\.pdf$")
IA=re.compile(r'https?://archive\.org/(?:details|stream|download)/([A-Za-z0-9._-]{4,115})(?:/.*)?$')
GALE=re.compile(r"https://link\.gale\.com/apps/doc/([A-Za-z0-9]+)/([A-Z0-9]+)$")
TROVE=re.compile(r'https?://trove\.nla\.gov\.au/(?:newspaper/article|ndp/del/article)/(\d{3,12})/?(?:\?.*)?$')
OLDTROVE=re.compile(r'https?://nla\.gov\.au/nla\.news-article(\d{3,12})/?$')
PAPERS=re.compile(r'https?://paperspast\.natlib\.govt\.nz/newspapers/([A-Z][A-Z0-9]{1,12}?)(\d{8})(\.\d+(?:\.\d+){1,7})/?(?:\?.*)?$')
BRITISH=re.compile(r'https?://(?:www\.)?britishnewspaperarchive\.co\.uk/viewer/(?i:bl)/([0-9]{7,9})/(\d{8})/(\d{1,6})/(\d{1,5})/?(?:\?.*)?$')
COLLISION="potential-overlap"
ROYAL=re.compile(r'(?:^| )(?:gale|typhoon|disastrous|shipwreck|storms?|stormy|hurricane|cyclone|hurricanes|gales|tsunami|tidal wave|collision|terrible loss|tempest|fire at|loss of the)(?: |$)')
UNTITLED=re.compile(r'^(?:untitled|none|unknown|not given|title missing|no title|untitled item|untitled article|no heading|not entitled|nil|-)?$')
MASS=re.compile(r'^(?:the )?(?:latest |general |local |foreign |mercantile |important |commercial |telegraphic |marine |shipping |further |late |home )*(?:intelligence|news|report[s]?|ship news|marine list|marine|marine intelligence|shipwrecks|shipping|casualties|shipping casualties|wrecks and casualties|disasters at sea|lloyd s list|lloyd s marine list|lloyds list|wrecks|port news|shipping telegrams|shipping disasters|shipping gazette|shipping transactions)$')
VALID_YEAR = re.compile(r"(?<!\d)(1[6-9]\d{2}|20\d\d)(?!\d)")


def norm(value):
    # Keep punctuation such as issue separators, apostrophes and distinguishing initials.
    return squish((value or '').replace('’',"'").replace('‘',"'").replace('–','-')).casefold()


def ymd(s):
    return date(s[:4]+'-'+s[4:6]+'-'+s[6:]) if re.fullmatch(r"\d{8}",s) else None


def year_span(label):
    mat=re.fullmatch(r'([12]\d{3})(?:[-/](\d{2}|\d{4}))?',label or '')
    if not mat:return
    start=int(mat[1]);last=start
    if mat[2]:
        last=int(mat[2] if len(mat[2])==4 else mat[1][:2]+mat[2])
        if last<start and len(mat[2])==2:last+=100
    if 0<=last-start<=10:return start,last


def isbn(value):
    n=re.sub(r"[- \u2010\u2011]","",value or "").upper()
    if re.fullmatch(r'\d{9}[\dX]',n) and sum((10-i)*int('10' if x=='X' else x) for i,x in enumerate(n))%11==0:
        return n
    if re.fullmatch(r'97[89]\d{10}',n) and sum((1+2*(i%2))*int(x) for i,x in enumerate(n))%10==0:
        return n


def generic(title):
    return not title or bool(MASS.fullmatch(fold(title)) or UNTITLED.fullmatch(fold(title)))


def publication(item):
    return item.get("publication") or None


def work(item, note, position):
    """One stable bibliography key for exact coordinates. Local fallback when underspecified."""
    outlet=publication(item)
    when=date(item.get("dated"))
    serial=item.get("issue")
    vol=item.get("volume")
    title=item.get("title")
    pg,col=pages(item.get("locator"))
    url=archive_url(item.get('url'))
    issue=None
    title_key=fold(title)
    access=None
    state="lead"
    kind=item["kind"]
    if kind=='press' and outlet and when and len(when)==10:
        issue=token('issue',norm(outlet),when,norm(serial),norm(vol))
    # Missing date or publication cannot identify an issue. Partial dates are locators only.
    if issue and title_key and (serial or pg) and not UNTITLED.fullmatch(title_key):
        # Titles such as "Ship News" occur repeatedly, sometimes in the same issue.
        access=token('press',issue,norm(title),pg or '',col or '',norm(item.get("locator")) if not pg else '')
        state='page_citation' if pg else 'issue_citation'
    elif kind in ('book','report') and title and (code:=isbn(item.get('isbn'))):
        access=token('book',code,norm(title),when,norm(item.get("volume")))
        state='located_citation'
    elif url and (exact:=article_record(url)):
        access=token('item',exact,norm(outlet),norm(title),when)
        state='located_citation'
    elif url and (target:=hathi(url)) and target[1]:
        access=token('sequence',target,norm(title),when,norm(item.get("locator")))
        state='located_citation'
    elif kind in ('book','report') and title and item.get('publisher') and when:
        access=token('volume',norm(item.get('publisher')),norm(title),when,norm(vol))
        state='located_citation'
    if not access:access=token("local",note,position)
    return access,issue,state,pg,col


def article_record(url):
    if GALE.fullmatch(url) or TROVE.fullmatch(url) or PAPERS.fullmatch(url) or BRITISH.fullmatch(url):
        return url
    if pair:=page_key(url):
        return 'loc:'+str(pair[0])+':'+str(pair[1])


def dependencies(item, issue, url=None):
    """A possible common source never confers evidence weight."""
    url=url or archive_url(item.get('url'))
    if issue:yield 'same-issue',issue
    if not url:return
    if cut:=article_record(url):
        yield ('same-scan' if cut.startswith('loc:') else 'same-record'),token('item',cut)
    if h:=hathi(url):
        yield 'same-volume',token('volume',h[0])
        if h[1]:yield 'same-scan',token('scan',*h)
    if yr:=S3.fullmatch(url):yield 'same-return','return-'+yr[1]


def recognize(raw):
    """Original citation and derived archive representation. URL only, no HTTP."""
    if not raw or not safe_url(raw):return
    url=archive_url(raw)
    if loc:=page_key(url):
        issue,n=loc
        return 'loc','https://www.loc.gov/resource/'+issue+f'/?sp={n}','page',str(n),'library-terms',None
    if ref:=hathi(url):
        vol,seq=ref
        return 'hathi','https://hdl.handle.net/2027/'+vol,'sequence' if seq else 'volume',str(seq) if seq else None,'check-region',None
    if yr:=S3.fullmatch(url):
        return 'lrf',url,'annual-report',None,'publisher-terms','return-'+yr[1]
    if GALE.fullmatch(url):return 'gale',url,'record',None,'may-require-subscription',None
    if trove:=TROVE.fullmatch(url) or OLDTROVE.fullmatch(url):
        return 'trove','https://trove.nla.gov.au/newspaper/article/'+trove[1],'article',None,'check-item-rights',None
    if nz:=PAPERS.fullmatch(url):
        return 'papers-past','https://paperspast.natlib.govt.nz/newspapers/'+''.join(nz.groups()),'article',None,'check-item-rights',None
    if bna:=BRITISH.fullmatch(url):
        return 'bna','https://www.britishnewspaperarchive.co.uk/viewer/bl/'+'/'.join(bna.groups()),'record',bna[4],'may-require-subscription',None
    if view:=IA.fullmatch(url):
        vol=view[1]
        if vol in {'.','..'}:return
        page=re.search(r'/page/(n\d+|[ixvlIVXL0-9]{1,9})(?:/|$)',urlsplit(url).path)
        return 'ia','https://archive.org/details/'+vol,'sequence' if page else 'volume',page[1] if page else None,'check-item-rights',None
    u=urlsplit(url)
    if u.netloc.startswith("books.google."):
        q=parse_qs(u.query)
        key=q.get('id',[''])[0]
        printed=q.get('pg',[''])[0]
        if re.fullmatch(r"[0-9A-Za-z_\-]{7,36}",key):
            label=printed if re.fullmatch(r"[A-Za-z0-9-]{2,40}",printed) else None
            return "books","https://books.google.com/books?id="+key,'reader-page' if label else 'volume',label,'check-access',None
    # Never create a redirect or a server-side request from an arbitrary field.
    return 'bibliography',url,'as-cited',None,'check-source-terms',None


def check_year(item,provider,volume,extra):
    errors=[]
    dt=date(item.get("dated"))
    if provider=="hathi":
        vol,seq=hathi(item.get('url'))
        if not extra:
            errors.append(("missing-volume","The holding ID did not resolve to a volume in the reviewed catalog response."))
        elif seq and dt and (span:=year_span(extra.get('coverage'))):
            a,b=span
            if (item.get("kind")=="press" and not a<=int(dt[:4])<=b):
                errors.append(("catalog-year",f"Publication year {dt[:4]} is outside the catalog's stated coverage {extra['coverage']}."))
        if seq is None:
            errors.append(('no-sequence','A catalog volume is cited without a usable scan sequence.'))
    else:
        if provider=='bna':
            dt2=ymd(BRITISH.fullmatch(volume)[2])
        elif provider=='papers-past':
            dt2=ymd(PAPERS.fullmatch(volume)[2])
        elif provider=='loc':
            dt2=page_key(volume)[0].split('/')[1]
        else:dt2=None
        if dt2 and dt and not dt2.startswith(dt):
            errors.append(("locator-date",f"Archive locator contains {dt2}. Citation gives {dt}."))
    return errors
