"""Read only explicitly dated incident rows. Text never enters release files."""

import re
import unicodedata
from datetime import datetime
from html import unescape
from urllib.parse import unquote

TABLE = re.compile(r"<table\b[^>]*>\s*<caption[^>]*>(.*?)</caption>(.*?)</table>", re.S | re.I)
ROW = re.compile(r"<tr\b[^>]*>(.*?)</tr>", re.S | re.I)
CELL = re.compile(r"<td\b[^>]*>(.*?)</td>", re.S | re.I)
LINK = re.compile(
    r'<a\b[^>]*?href="(?:https://en.wikipedia.org/wiki/|/wiki/|\./)([^"#]+)"[^>]*>(.*?)</a>', re.S
)
INCIDENT = re.compile(
    r"^(?:The [\w -]{1,48}? (?:was |had been )?|She (?:was )?)"
    r"(wrecked|lost|stranded|driven ashore|driven aground|ran aground|ran ashore|went ashore|"
    r"grounded|foundered|sank|sunk|capsized|scuttled|abandoned|burnt|destroyed|beached)"
    r" (off|near|at|in|on|outside|ashore at|close to) (?:the )?",
    re.I,
)
ROUTE = re.compile(
    r"\b(?:voyage|passage|bound for|sailed from|departed|destination|en route|left port)\b", re.I
)
FEATURE = [
    ("reef or bank", r"reefs?|shoals?|sands|banks?|rocks?"),
    ("island", r"island[s]?|isles?|islets?"),
    ("headland", r"cape|point|head|lighthouse|ness|lightship"),
    ("port", r"harbou?r|docks?|port|pier|quay|breakwater"),
    ("water", r"ocean|sea|channel|gulf|bay|strait|river|estuary|sound|loch|inlet"),
    ("coast", r"coast|beach|shore"),
]


def feature(s):
    for label, pattern in FEATURE:
        if re.search(r"\b(?:" + pattern + r")\b", s, re.I):
            return label
    return "untyped"


def fold(s):
    return " ".join(
        re.findall(
            r"[^\W_]+",
            "".join(c for c in unicodedata.normalize("NFKD", s.casefold()) if not unicodedata.combining(c)),
        )
    )


def clean(s):
    return " ".join(unescape(re.sub("<[^>]*>", "", s)).split())


def parse(s, *, keep_references=False):
    for title, table in TABLE.findall(s):
        hit = re.fullmatch(r"List of shipwrecks: (\d{1,2} [A-Za-z]+ \d{4})", clean(title))
        if not hit:
            continue
        try:
            day = datetime.strptime(hit[1], "%d %B %Y").date().isoformat()
        except ValueError:
            continue
        for row in ROW.findall(table):
            cells = CELL.findall(row)
            if len(cells) != 3:
                continue
            name, _, desc = [re.sub(r"<sup\b.*?</sup>", "", c, flags=re.S) for c in cells]
            yield (fold(clean(name)), day), cells[2] if keep_references else desc


def incident(desc):
    s = clean(desc)
    m = INCIDENT.match(s)
    if not m:
        return ("voyage" if ROUTE.search(s) else "unresolved"), "", ""
    if ROUTE.search(m[0]) or re.search(
        r"\b(?:not|possibly|probably|reportedly|believed|either|again)\b", m[0], re.I
    ):
        return "unresolved", "", ""
    tail = s[m.end() :]
    if re.match(
        r"(?:a |an |the )?(?:voyage|passage|collision|storm|gale|fog|heavy|ballast|tow|bad weather|fire|unknown|route)\b",
        tail,
        re.I,
    ):
        return "unresolved", "", ""
    for link in LINK.finditer(desc):
        if clean(desc[: link.start()]) == s[: m.end()].strip() and clean(link[2]):
            return m[2].lower(), clean(link[2]), unquote(link[1]).replace("_", " ")
    return (
        "unlinked",
        re.split(r"[.,;()]|\b(?:and|while|whilst|during|when|from|to)\b", tail)[0].strip()[:72],
        "",
    )


# Whitelisted article targets. The value is the broad context for review.
# Codes are modern landmark associations, never offshore sovereignty.
AREAS = {
    "GB": {
        "England": "Goodwin Sands|Great Yarmouth|Whitby|Haisborough Sands|Ramsgate|Scroby Sands|Dover|Margate|Sunderland, County Durham|Bridlington|Whitehaven|Lowestoft|Wells-next-the-Sea|St. Ives, Cornwall|Padstow|Southwold|River Thames|Falmouth, Cornwall|Corton, Suffolk|River Humber|River Mersey|Kentish Knock (England)|Isles of Scilly|Scarborough, North Yorkshire|Dungeness (headland)",
        "Wales": "Holyhead|Milford Haven|Cardigan, Ceredigion",
        "Scotland": "Aberdeen|Peterhead|River Clyde|Cape Wrath",
    },
    "FR": {"France": "Calais|Boulogne-sur-Mer|Brest, France|Ushant"},
    "IE": {"Ireland": "Dublin|Wexford|Cork (city)|Tuskar Rock, Ireland"},
    "NL": {"Netherlands": "Terschelling|Brielle|Texel"},
    "DK": {"Denmark": "Skagen|Helsingør|Anholt (Denmark)"},
    "CA": {"Atlantic Canada": "Portuguese Cove, Nova Scotia|Halifax, Nova Scotia|Sable Island"},
    "US": {
        "US Atlantic coast": "Sandy Hook, New Jersey|New York City|Cape Hatteras|Florida Reef|Virginia Beach, Virginia|Ajax Reef"
    },
    "DE": {"Germany": "Heligoland|Düne"},
    "BS": {"Bahamas": "Bahamas|The Bahamas|Abaco Islands|Hogsty Reef"},
    "ES": {"Spain": "Alicante"},
    "CO": {"Colombia": "Isla Barú"},
    "BE": {"Belgium": "Ostend"},
    "ZA": {"Southern Africa": "Cape of Good Hope"},
    "SE": {"Sweden": "Gothenburg"},
    "PH": {"Philippines": "Manila Bay"},
    "BM": {"Bermuda": "Bermuda"},
}
TARGETS = {
    t: (country, area)
    for country, zones in AREAS.items()
    for area, titles in zones.items()
    for t in titles.split("|")
}
ALIASES = {
    ("Memel", "Klaipėda"): ("LT", "Lithuania"),
    ("Danzig", "Danzig"): ("PL", "Poland"),
    ("Bombay", "Bombay"): ("IN", "India"),
    ("Rettimo", "Rettimo"): ("GR", "Crete, Greece"),
    ("Constantinople", "Constantinople"): ("TR", "Türkiye"),
}
WATERS = {
    "Atlantic Ocean",
    "Pacific Ocean",
    "North Sea",
    "English Channel",
    "Mediterranean Sea",
    "Irish Sea",
    "Baltic Sea",
    "Bay of Fundy",
    "Bristol Channel",
    "South China Sea",
    "East China Sea",
    "Bay of Biscay",
    "Adriatic Sea",
    "Indian Ocean",
    "Caribbean Sea",
    "Gulf of Mexico",
    "Black Sea",
    "Arabian Sea",
    "Bering Sea",
}


def resolve(desc, gaz):
    relation, label, title = incident(desc)
    if relation in ("voyage", "unresolved"):
        return dict(reason=relation)
    if "?" in title or ":" in title:
        return dict(reason="unverified_link", clue=feature(label))
    matches = gaz.get(fold(label), [])
    clue = feature(label + " " + title)
    info = dict(
        reason="event_text",
        clue=clue,
        relation=relation,
        lookup=("absent", "single", "ambiguous")[min(2, len(matches))],
    )
    if not title:
        return info
    if (label, title) in ALIASES:
        code, area = ALIASES[label, title]
        method = "historical"
    elif title in WATERS and fold(label) == fold(title):
        code, area, method = "", title, "water"
    elif title in TARGETS and fold(label) == fold(title.split(",")[0].split(" (")[0]):
        code, area = TARGETS[title]
        method = "landmark"
    else:
        return info
    return dict(info, reason="proposal", area=area, country=code, method=method)
