"""Pinned list annotations. Emit broad context only, never a source phrase or position."""

import gzip
import hashlib
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import unquote

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "geography"))
from common import PUBLIC, check, rows
from fetch import filename
from narrative import LINK, TARGETS, WATERS, clean, fold, incident, parse

# Require both the linked target AND the visible label. No geocoding of raw
# strings, especially common names such as Portland, Newcastle or Victoria.
GROUPS = {
    (
        "GB",
        "England",
    ): "Liverpool|Plymouth|Hartlepool|South Shields|Formby|Lindisfarne|Spurn Point|Flamborough Head|Bideford|Portsmouth|Penzance|Winterton-on-Sea|Harwich|Redcar|Saltfleet|Shoreham-by-Sea|Grimsby|Southport|Filey|King's Lynn|Mundesley|Maryport|Aldeburgh|Cromer|Hoylake|New Romney|Littlehampton|Happisburgh|Pakefield|Sheerness|North Shields|Orfordness|London",
    ("GB", "Wales"): "Beaumaris|Swansea|Breaksea Point|Porthdinllaen",
    ("GB", "Scotland"): "Campbeltown|Loch Indaal|Ayr|Leith|Islay|Stromness|Fraserburgh|Rattray Head|Lamlash",
    ("GB", "Northern Ireland"): "Belfast",
    ("DK", "Denmark"): "Læsø|Dragør|Bornholm|Thisted",
    ("SE", "Sweden"): "Gotland|Öland|Falsterbo|Marstrand",
    ("IE", "Ireland"): "Waterford|Old Head of Kinsale|Youghal",
    ("NL", "Netherlands"): "Vlissingen|Ameland|Hook of Holland|Vlieland|Eierland|Rotterdam|Amsterdam",
    ("DE", "Germany"): "Cuxhaven|Sylt|Hamburg",
    ("ES", "Spain"): "Cádiz",
    ("PT", "Portugal"): "Lisbon|Porto|Madeira|São Miguel Island",
    ("FR", "France"): "Gravelines|Dunkirk|Cherbourg|Le Havre",
    ("CA", "Atlantic Canada"): "Cape Sable Island|Cape Breton Island",
    ("CU", "Cuba"): "Havana",
    ("BB", "Barbados"): "Barbados",
    ("LV", "Latvia"): "Riga",
    ("GG", "Guernsey"): "Guernsey",
    ("GI", "Gibraltar"): "Gibraltar",
    ("RU", "Russia"): "Arkhangelsk",
}
BROAD = {title: key for key, items in GROUPS.items() for title in items.split("|")}
WATER = {
    "Paraná River",
    "Liverpool Bay",
    "Dogger Bank",
    "Saint Lawrence River",
    "Mississippi River",
    "Elbe",
    "Grand Banks of Newfoundland",
    "Lake Michigan",
    "Lake Erie",
    "Yangtze",
    "River Shannon",
    "Scheldt",
    "Ohio River",
    "Weser",
    "Thames Estuary",
    "Chesapeake Bay",
    "Mount's Bay",
    "Bigbury Bay",
    "Stokes Bay",
}
TARGET = {**TARGETS, **BROAD, **{s: ("", s) for s in WATER | WATERS}}


def broad(label, title):
    if title in TARGET and fold(label) == fold(title.split(",")[0].split(" (")[0]):
        return TARGET[title]


def contexts(desc):
    relation, label, title = incident(desc)
    found = broad(label, title)
    if found and relation not in {"unresolved", "voyage"} and (title in WATER or title in BROAD):
        yield "incident", found[1], found[0], "linked_" + relation.replace(" ", "_")
    seen = set()
    for link in LINK.finditer(desc):
        title = unquote(link[1]).replace("_", " ")
        found = broad(clean(link[2]), title)
        if not found:
            continue
        prefix = clean(desc[: link.start()]).lower()
        if re.search(r"\b(?:(?:voyage|passage|departed|sailed) from|left port at)$", prefix):
            role = "departure"
        elif re.search(r"\b(?:bound for|en route to|(?:voyage|passage) from [\w ,’'-]{2,65} to)$", prefix):
            role = "destination"
            if re.search(r"\b(?:towed|taken|rescued|driven|carried|returned|diverted)\b", prefix[-85:]):
                continue
        elif re.search(r"\bregistered (?:at|in)$", prefix):
            role = "registration"
        else:
            continue
        if role not in seen:
            seen.add(role)
            yield role, found[1], found[0], "linked_context"


def from_cache(cache, pins):
    wanted = defaultdict(list)
    for r in rows(PUBLIC / "wiki.csv.gz"):
        if r["list_url"] in pins and len(r["date"]) == 10:
            wanted[r["list_url"]].append((r["slug"], (fold(r["name"]), r["date"])))
    result = {}
    for url, pin in pins.items():
        raw = gzip.decompress(filename(cache, url).read_bytes())
        check(hashlib.sha256(raw).hexdigest() == pin["sha256"], "Article drift: " + url)
        table = defaultdict(list)
        for key, desc in parse(raw.decode()):
            table[key].append(desc)
        frequency = Counter(k for _, k in wanted[url])
        for slug, k in wanted[url]:
            if frequency[k] == 1 and len(table[k]) == 1:
                result[slug] = list(contexts(table[k][0]))
    return result
