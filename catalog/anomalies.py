"""Find researchable disagreements in an already public catalog snapshot.

Run from the project root with Python 3.10 or newer. The only database
operation is a read. No raw source files or volunteer data are needed.
"""
import argparse
import collections
import datetime
import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path

if __package__:
    from .build import FLAGS, HERE, MONTHS, search
else:
    from build import FLAGS, HERE, MONTHS, search


# Compare only recognized national flag values. Unrecognized spellings cannot
# trigger a disagreement. The questions preserve what each field actually says.
WIKI_FLAGS = {**FLAGS, "Nazi Germany": "DE", "Denmark": "DK", "New Zealand": "NZ"}
OFFICE_FLAGS = set(WIKI_FLAGS.values()) | {"DO", "LB", "CY"}
NAME = re.compile(r"[^\W\d_][^\W_]*(?:[ .’'-]+[^\W_]+)*\.?", re.UNICODE)
TOPICS = {"date", "registry", "connection"}
SIZE_LIMIT = 200_000

# Original project research. Preserve the imported dates and first question
# alongside the follow-up. No volunteer submissions or scores are involved.
FALMOUTH = "falmouth-1916-62f182a5f09c"
FALMOUTH_READING = {
    "summary": (
        "Two torpedoes struck HMS Falmouth on 19 August 1916. The cruiser kept moving under her own "
        "steam overnight, and tugs took over the next morning. Two more torpedoes hit at noon on "
        "20 August, but Falmouth stayed afloat for another eight hours before sinking."
    ),
    "links": [
        ["Henry Newbolt, Naval Operations, volume IV, “Falmouth Torpedoed”",
         "https://www.naval-history.net/WW1Book-RN4a.htm#:~:text=The%20Falmouth%20was%20struck%20on%20the%20starboard%20side"],
        ["uboat.net, the two attacks on Falmouth", "https://uboat.net/wwi/ships_hit/2116.html"],
    ],
    "outstanding": (
        "What time did the first tug take HMS Falmouth in tow on 20 August 1916? "
        "Look for a timed entry in an escort’s log."
    ),
    "nextTopic": "tow",
}


def excluded():
    features = json.loads((HERE / "features.json").read_text(encoding="utf-8"))
    study = json.loads((HERE.parent / "research/trial.json").read_text(encoding="utf-8"))
    return {(search(label), row["year"]) for row in features + study
            for label in [row["name"], *row.get("aliases", [])]}


def display_date(d):
    return f"{d.day} {MONTHS[d.month - 1]} {d.year}"


def lead(office, wiki):
    """Compare one name/year occurring once in each of the two collections."""
    primary, other = office["source"], wiki["source"]
    if not office["kind"] or not office["region"] or not other.get("link"):
        return
    if primary.get("status", "") not in {"", "historic"} or other.get("status"):
        return
    if not all(NAME.fullmatch(r["name"]) for r in (office, wiki)):
        return
    if len(office["search"]) < 5 or not re.search(r"[^\W\d_]{3}", office["search"]):
        return
    if not all(re.fullmatch(r"\d{4}-\d\d-\d\d", s.get("date", "")) for s in (primary, other)):
        return
    left, right = (datetime.date.fromisoformat(s["date"]) for s in (primary, other))
    gap = abs((left - right).days)
    flag, second = primary.get("flag"), other.get("flag")
    if flag not in OFFICE_FLAGS or second not in WIKI_FLAGS:
        return
    same_flag = flag == WIKI_FLAGS[second]
    same_area = wiki["region"] == office["region"]
    different_area = bool(wiki["region"]) and not same_area
    a, b = display_date(left), display_date(right)
    name = office["name"]
    if name.isupper():
        prefix = re.match(r"^(HMS|USS|HMAS|HMCS|SS|MV|RMS) ", name)
        name = (prefix[0] if prefix else "") + wiki["name"]
        if search(name) != office["search"]:
            name = office["name"]
    if len(name) > 40:
        return
    reason = f"The UK Hydrographic Office gives {a}. The Wikipedia shipwreck list places {wiki['name']} under {b}."
    if gap == 0 and not same_flag and not different_area:
        topic = "registry"
        reason = (f"For {a}, the UK Hydrographic Office gives the flag as {flag}. "
                  f"The Wikipedia shipwreck list gives {second}.")
        question = (f"Which flag was {name} registered under on {a}? "
                    "Check the register for a transfer or a difference between ownership and registration.")
        score = 68
    elif gap >= 30 and not same_flag and different_area:
        topic = "connection"
        reason = (f"The UK Hydrographic Office lists {a} and flag {flag}. "
                  f"The Wikipedia shipwreck list gives {b} and flag {second}.")
        question = (f"Were there two vessels called {name} in {office['year']}? "
                    "Compare their owners and build years in that year’s register.")
        score = 62
    elif 1 <= gap <= 7 and same_flag and not different_area:
        topic = "date"
        cause = other.get("cause")
        if cause == "torpedo":
            question = (f"Do the {left.year} dates for {name} refer to a torpedo hit and a later sinking? "
                        "Look for both dates in a ship’s log or a casualty report.")
        elif cause in {"wrecked/aground", "collision", "fire/explosion", "mine", "aircraft"}:
            incident = {"wrecked/aground": "grounding", "collision": "collision",
                        "fire/explosion": "fire or explosion", "mine": "mine incident",
                        "aircraft": "air attack"}[cause]
            question = (f"When was the reported {incident} involving {name} in {left.year}? "
                        "Check whether a casualty report dates the incident and its aftermath separately.")
        else:
            question = (f"Which date does a contemporary report give for the incident involving {name} in {left.year}? "
                        "Check the event date against the date the news reached port.")
        score = 62 + (8 - gap) + 3 * (cause in {"torpedo", "collision", "wrecked/aground"})
    else:
        return
    # Prioritize precise, readily traceable questions. Scores only order work.
    # They express neither confidence in a match nor the importance of a ship.
    score += 12 * same_area + 5 * (len(office["search"]) >= 8)
    score += 4 * (" " in office["search"]) + 3 * (office["kind"] != "steam ship")
    score += 2 * (primary.get("status") == "historic")
    result = dict(slug=office["slug"], name=name, year=office["year"], region=office["region"],
                kind=office["kind"], related=wiki["slug"], topic=topic, priority=score,
                question=question, reason=reason)
    if office["slug"] == FALMOUTH:
        if (wiki["slug"], topic, primary["date"], other["date"]) != (
            "falmouth-1916-4e30ebe80869", "date", "1916-08-19", "1916-08-20"
        ):
            raise ValueError("HMS Falmouth records changed, review project research")
        result.update(FALMOUTH_READING)
    return result


def queue(db, skip):
    # Only retain two indexed collections. An ambiguous name within a single
    # source disqualifies the entire pairing, even if only one date is complete.
    db.row_factory = sqlite3.Row
    pairs = collections.defaultdict(lambda: collections.defaultdict(list))
    for row in db.execute("""
        SELECT slug, name, year, region, kind, search,
               json_extract(detail,'$.sources[0]') AS source
        FROM wrecks
        WHERE year BETWEEN 1891 AND 2000 AND length(search)>=5
        AND json_array_length(detail,'$.sources')=1
        AND json_extract(detail,'$.sources[0].id') IN ('wiki','ukho')
        AND json_type(detail,'$.aliases') IS NULL
        AND json_type(detail,'$.redirect') IS NULL
        AND json_type(detail,'$.grouped') IS NULL
    """):
        key = row["search"], row["year"]
        if key in skip:
            continue
        source = json.loads(row["source"])
        pairs[key][source["id"]].append(dict(row) | {"source": source})
    found = []
    for pair in pairs.values():
        if len(pair["ukho"]) == len(pair["wiki"]) == 1:
            item = lead(pair["ukho"][0], pair["wiki"][0])
            if item:
                found.append(item)
    return sorted(found, key=lambda r: (-r["priority"], r["slug"]))


def encode(rows):
    """One line per pair so editorial changes produce reviewable diffs."""
    items = [json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows]
    return ("[\n  " + ",\n  ".join(items) + "\n]\n").encode("utf-8")


def run():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("snapshot", type=Path)
    p.add_argument("--out", type=Path, default=HERE / "anomalies.json")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    with closing(sqlite3.connect(args.snapshot.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        items = queue(db, excluded())
    if not any(row["slug"] == FALMOUTH for row in items):
        p.error("HMS Falmouth is no longer in the queue. Review the follow-up before publishing.")
    raw = encode(items)
    ids = {row[key] for row in items for key in ("slug", "related")}
    if not items or len(ids) != 2 * len(items) or len(raw) > SIZE_LIMIT:
        p.error("Check for missing cases, repeated pages or an oversized queue")
    if args.check:
        if raw != args.out.read_bytes():
            p.error("Queue differs from the catalog or project study")
    else:
        args.out.write_bytes(raw)
    print(len(raw), "bytes", len(items), "pairs", dict(collections.Counter(x["topic"] for x in items)))


if __name__ == "__main__":
    run()
