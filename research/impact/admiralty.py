"""Match the 1919 merchant loss list to UKHO profiles. See admiralty.md."""
import datetime
import hashlib
import html
import json
import re
from collections import Counter, defaultdict
from pathlib import Path


CACHE = Path(".staging/impact")
PARTS = (
    ("1914-16", "89fc79d802e1c7ccdc6befaf64f74d548401cb401a1f1d07c77019938faa346d"),
    ("1917", "63ee1a860240324426541408a973fcae995a5f130ad809c83a4ed2c8ce359a08"),
    ("1918", "44dc2be55564cdcb60a41e8a63a25806056ae8f71365038c553b3bf2759a1326"),
)
MONTHS = "January February March April May June July August September October November December".split()
# The three pinned HTML files use one paragraph per entry. Require the full
# structured prefix and an exact date. Unknown or approximate days stay out.
ENTRY = re.compile(
    r"([A-Z0-9][A-Z0-9 .'&()-]+), "
    r"(?:(?:sailing vessel|hospital ship|tug|motor|barge|motor barge|dredger|pilot cutter|sailing barge), )?"
    r"([1-9]\d{0,2}(?:, ?\d{3})?|[1-9]\d{3,4})grt, (?:defensively[- ]armed, )?"
    r"(\d{1,2}) ([A-Z][a-z]+) (191[4-8]), (.+)"
)
# Complete unqualified clauses only. A torpedo boat is not a torpedo.
METHODS = {
    "torpedoed without warning and sunk by submarine": "torpedo",
    "sunk by torpedo": "torpedo",
    "mined and sunk": "mine",
    "sunk by gunfire": "gunfire",
    "sunk by submarine gunfire": "gunfire",
    "sunk by bombs": "bomb",
    "sunk by bomb": "bomb",
    "captured by submarine and scuttled": "scuttled",
}


def key(name, year, tons):
    # Keep prefixes, accents and word boundaries to reduce namesake matches.
    return (" ".join(re.sub(r"[.']", "", name.upper()).split()), year, tons)


def sources():
    for part, (period, digest) in enumerate(PARTS, 1):
        file = f"WW1LossesBrMS{period}.htm"
        data = (CACHE / ("merchant" if period == "1917" else file)).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"Review changed source before parsing {file}")
        heading = None
        for block in re.findall(r"(?is)<p(?: [^>]+)?>(.*?)</p>", data.decode("cp1252")):
            line = " ".join(html.unescape(re.sub("<[^>]+>", "", block)).split())
            if re.fullmatch(r"[A-Z]+ 191[4-8]", line):
                heading = line
            match = ENTRY.fullmatch(line)
            if not match:
                continue
            name, tons, day, month, year, detail = match.groups()
            if heading != f"{month.upper()} {year}" or month not in MONTHS:
                continue
            if re.search(r"\b191[4-8]\b|date (?:uncertain|unknown|not known)|\?", detail):
                continue
            date = datetime.date(int(year), MONTHS.index(month) + 1, int(day))
            methods = {METHODS[c] for c in detail.split(", ") if c in METHODS}
            yield key(name, date.year, int(tons.replace(",", "").replace(" ", ""))), {
                "date": date.isoformat(),
                "url": "https://www.naval-history.net/" + file,
                "locator": f"Part {part} · {month} {year} · {name}",
                "method": next(iter(methods)) if len(methods) == 1 else None,
            }


def match_profiles():
    profiles = defaultdict(list)
    for shard in sorted(Path("public/histories/data").glob("*.json")):
        for slug, ship in json.loads(shard.read_text()).items():
            tons = re.fullmatch(r"([1-9]\d*) gross", ship["facts"].get("tonnage", ""))
            if tons and ship["date"]:
                identity = key(ship["name"], int(ship["date"][:4]), int(tons[1]))
                profiles[identity].append((slug, ship["name"]))
    rows = list(sources())
    counts = Counter(k for k, _ in rows)
    for k, row in rows:
        if counts[k] != 1 or len(profiles[k]) != 1:
            continue
        slug, name = profiles[k][0]
        yield dict(slug=slug, name=name, year=k[1], tons=k[2], **row)


if __name__ == "__main__":
    matches = sorted(match_profiles(), key=lambda item: item["slug"])
    if not matches or len({item["slug"] for item in matches}) != len(matches):
        raise ValueError("Missing profiles or repeated slugs")
    (CACHE / "admiralty.json").write_text(json.dumps(matches, ensure_ascii=False, indent=2) + "\n")
    print(len(matches), "matches", dict(Counter(item["method"] for item in matches)))
