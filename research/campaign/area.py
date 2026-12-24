"""A broad word from a historical table for finding better sources.

Only the opening event and a controlled search region may leave this module.
It does not infer a map area for a subject. There are no new assertions about
the physical location, position or chronology of a ship.
"""

import argparse
import gzip
import hashlib
import json
import re
import sqlite3
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

import news
from narrative import clean, fold

HERE = Path(__file__).resolve().parent
SOURCE = news.ROOT / "worker/campaign-news.json"
RELEASE = news.ROOT / "worker/campaign-areas.json"

# The vessel must be the grammatical subject. Never interpret an embedded
# heading, a neighboring ship, or the name of the reporting or rescue ship.
CRAFT = r"ship|steamship|barque|brig|brigantine|steamer|barquentine|corvette|schooner|cutter|barge|trawler|sloop|smack|ketch|tug|yacht|whaler|lugger|ferry|freighter|destroyer|dredger|launch|tugboat|sailboat|gunboat|bark|vessel|tanker|liner|oil tanker|bulk carrier|coaster|sailing ship|motor ship|submarine|cruiser|battleship|minesweeper|torpedo boat|frigate|collier|lighter|paddle steamer|ironclad|schooner-rigged ship|schooner barge|dhow|smack|landing craft|patrol boat|auxiliary"
MODIFIER = r"(?:(?:[a-z]+[- ]masted|three|four|five|[\d,]+[- ](?:ton|gross register ton)|sailing|cargo|wooden|auxiliary|fishing|iron|steel|full[- ]rigged|passenger|coastal|screw|steam|paddle|motor|mail|whale|oil|whale oil refining|refrigerated|container|car|general cargo|deep sea|British|Norwegian|Danish|American|Swedish|Irish|Italian|Dutch|French|Portuguese|Spanish|Canadian|Australian|German) ){0,4}"
WORDS = news.PREFIX.pattern.removeprefix("^(?:").removesuffix(r")\b")
START = re.compile(
    r"^(?:The )?"
    + MODIFIER
    + r"(?:"
    + CRAFT
    + r") ("
    + WORDS
    + r") (off|near|at|in|on|outside|close to|north of|south of|east of|west of) (?:the )?",
    re.IGNORECASE,
)
# Stop at a change of subject or event. Reject middles that could indicate an
# alternative, a voyage, a reporting location, or a site reached after the event.
BREAK = re.compile(
    r"\b(?:and|when|during|where|as|with|on board|by|whilst|while|she|afterwards|then|later|subsequently|which|causing|leaving|resulting|prior|subsequently)\b|[;()\[\]:!?]|\.(?:\s|$)",
    re.IGNORECASE,
)
AVOID = re.compile(
    r"\b(?:en route|destination|origin|crew|arriv\w*|depart\w*|search|rescu\w*|(?:on|her) way|disappear\w*|rescu\w*|sail\w*|depart\w*|flag|repair\w*|port of registry|could|should|would|err\w+|neither|no|unless|doubt\w*|rumou?r\w*|after|previously|before|between|not|instead|or|never|evidently|last|left|route|from|report\w*|destination|alleg\w+|claim\w*|may have|unconfirm\w+|may be|doubtful|wrong|unknown|uncertain|salvag\w*|recover\w*|sighting|sighted|vi[ae]|taken|towed|heading|heading for|journey|track|set out|may have|yet|belonging|passage|voyage|carrying|bound|target|distress|warning|to|during|caused|damage\w*|but|wreckage|registry|surviv\w+)\b",
    re.IGNORECASE,
)
# Never turn small places into precise assertions. Withhold ambiguous homonyms.
SKIP = {
    "georgia",
    "mississippi",
    "victoria",
    "new york",
    "isle of man",
    "washington",
    "the great lakes",
}


def vocabulary():
    code = "import {incidentLabels} from './worker/campaign-prose.js';process.stdout.write(JSON.stringify([...incidentLabels().values()]))"
    return {
        fold(area): (role, area)
        for role, area in json.loads(
            subprocess.check_output(
                ["node", "--no-warnings", "--input-type=module", "-e", code],
                cwd=news.ROOT,
            )
        )
        if fold(area) not in SKIP
    }


def explicit(x, areas):
    s = x.strip(" ,")
    s = s.removeprefix("the ")
    if not s[:1].isupper() or re.search(r"[^A-Za-z -]", s):
        return
    return areas.get(fold(s))


def opening(raw):
    line = news.display(raw)
    match = START.match(line)
    if not match:
        return
    first = line.split(". ")[0]
    if any(c in first for c in ("?", "°", "º", "′", "″", "@")) or news.FLAG.search(
        first
    ):
        return
    group = BREAK.split(line[match.end() :], maxsplit=1)[0].strip(" ,")
    if not group or len(group) > 132 or AVOID.search(group):
        return
    return match[1].lower(), match[2].lower(), group, match.end()


def cue(raw, areas):
    reading = opening(raw)
    if not reading:
        return
    verb, prep, group, _ = reading
    # Keep the loss with its event. An attack, later repair grounding,
    # disappearance or last sighting cannot answer an incident lookup.
    if verb in (
        "was lost",
        "sunk",
        "disappeared",
        "was abandoned",
        "was beached",
        "was scuttled",
        "scuttled",
        "sprang a leak",
        "was torpedoed",
        "was destroyed",
        "caught fire",
        "collided",
    ):
        return
    first = news.display(raw).split(". ")[0].lower()
    if re.search(
        r"\b(?:disappeared|last sighted|doubt|unconfirmed|not verified|later found elsewhere|nowhere near|last seen|believed|around the time|retracted|unsubstantiated|never|rumou?red|correction|allegedly|possibly|hypothetical|stated in error|unsure|unknown|presumed|alleged|possibly|likely|probably|reportedly)\b",
        first,
    ):
        return
    if re.search(
        r"\b(?:or|instead|rather|mistakenly|in error|not|was refloated and|initially thought|contrary|rumou?red|no such)\b",
        first,
    ):
        return
    if (
        len(
            re.findall(
                r" (?:sank|sunk|foundered|wrecked|lost|collided|driven ashore|driven aground|went aground|grounded|ran aground|ran ashore|capsized|went ashore|stranded)\b",
                first,
            )
        )
        > 1
    ):
        return
    # Take the stated broad water after the incident or the final region in
    # an appositive. No geocoding, network calls, coordinates or free text.
    if re.search(
        r"\b(?:tug|steamer|schooner|ship|steamship|barque|smack|vessel|brig|destroyer|lifeboat|boat|warship|steamer|pilot|harbou?r master|rescue|help|assistance|distress|carried|people|voyages?|struck|collision|earthquake|convoy|wintering|alongside|her way|material|waterline|held|in tow|sailing|sailed|cruise|patrol|lifesaving|name|flag|passengers?|arriving|harbou?r of origin)\b",
        group,
        re.IGNORECASE,
    ):
        return
    found = []
    main = group.split(", ")
    for i, part in enumerate(main):
        direct = explicit(part, areas)
        if direct:
            found.append(("literal" if not i else "qualifier", direct))
            continue
        hit = re.fullmatch(
            r"(.{3,50}) (?:off|near|close to|outside|north of|south of|east of|west of) .{2,74}",
            part,
        )
        if i == 0 and hit and (a := explicit(hit[1], areas)) and a[0] == "water":
            found.append(("water", a))
        else:
            named = re.fullmatch(
                r"(?:coast of |(?:north|south|east|west|northern|southern|western|eastern) coast of )([A-Z][a-zA-Z -]+?)(?: near .+| off .+)?",
                part,
            )
            if i == 0 and named and (a := explicit(named[1], areas)):
                found.append(("coast", a))
    # Explicit place wins over a modern landmark association.
    if found:
        if len({v[1] for _, v in found if v[0] == "country"}) > 1:
            return
        if len({v[1] for _, v in found if v[0] == "water"}) > 1:
            return
        method, (field, area) = min(
            found, key=lambda x: {"water": 0, "region": 1, "country": 2}[x[1][0]]
        )
        return [verb, prep, method, field, area]
    # Historical landmark aliases require an external check of the link's
    # meaning in this year. An unexplained place name is a safe abstention.


def scan(folder, wider=False):
    # Run selection and output are deterministic at this library revision.
    rows = json.loads(SOURCE.read_text())
    texts = {}
    manifests = json.loads((news.GEO / "manifests/lists.json").read_text())
    sql = news.QUERY if not wider else news.QUERY.replace("AND o.priority='A' ", "")
    grouped = defaultdict(list)
    with sqlite3.connect(f"file:{news.ROOT}/index.sqlite?immutable=1", uri=True) as db:
        db.row_factory = sqlite3.Row
        for r in db.execute(sql):
            grouped[r["original"]].append(dict(r))
    for url, subset in grouped.items():
        buf = gzip.decompress(
            (
                folder / (url.split("List_of_shipwrecks_in_")[1] + ".html.gz")
            ).read_bytes()
        )
        digest = hashlib.sha256(buf).hexdigest()
        matches = defaultdict(list)
        for k, r in news.rows(buf.decode()):
            matches[k].append(r)
        if not wider:
            assert digest == manifests[url]["sha256"]
        for r in subset:
            k = r["key"]
            assert r["digest"] == digest
            if wider and k in rows:
                continue
            if not wider:
                assert k in rows
            picked = matches[fold(r["name"]), r["date"]]
            if len(picked) != 1:
                continue
            n, anchor, name, description, raw = picked[0]
            if clean(name).casefold() != r["name"].casefold():
                continue
            sig = hashlib.sha256(raw.encode()).hexdigest()
            if not wider:
                assert [
                    r["edition"],
                    r["version"],
                    r["name"],
                    r["date"],
                    anchor,
                    n,
                    sig,
                ] == rows[k][:7]
            assert k not in texts
            texts[k] = (description, sig)
    if not wider:
        assert texts.keys() == rows.keys()
    return texts


def read(texts):
    broad = vocabulary()
    return {k: [sig, *c] for k, (raw, sig) in texts.items() if (c := cue(raw, broad))}


def replay(folder, write=False, wider=False):
    texts = scan(folder, wider)
    data = read(texts)
    print("unique matching rows", len(texts), "suggestions", len(data))
    if wider:
        return
    reserved = set(json.loads((HERE / "waters.json").read_text())["reserve"])
    for cohort in (set(texts) - reserved, reserved):
        hits = [data[k] for k in cohort if k in data]
        print(len(cohort), len(hits), Counter((x[3], x[4]) for x in hits))
    if write:
        RELEASE.write_text(
            json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
            + "\n"
        )
    else:
        assert json.loads(RELEASE.read_text()) == data


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("lists", type=Path)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--wider", action="store_true")
    options = cli.parse_args()
    replay(options.lists, options.write, options.wider)
