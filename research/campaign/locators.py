"""Find page candidates in a private scan cache without publishing its text.

Reproduction requires legally obtained page copies from public calendars.
No downloads. The .ink stream is word boxes in thousandths of page width
and height. The other input has four overlapping vertical strips, in
thousandths of strip width, with y in thousandths of the full page. Never
derive another fact just because two programs can read the same document.
"""
import argparse
import hashlib
import json
import re
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAPER = HERE.parents[1] / "worker/campaign-issues.json"
STAGE = re.compile(
    r"\b(?:wreck(?:ed)?|total loss|strand(?:ed)?|went (?:ashore|down)|"
    r"ashore|on shore|grounded|sunk|sank|foundered|lost|abandoned|"
    r"beating to pieces|struck|aground|capsized)\b", re.I
)
TITLE = re.compile(r"^the ([A-Z]{2,}(?: [A-Z]{2,}){0,4})(?=[,;(]|\s|$)", re.I)


def clean(w):
    s = unicodedata.normalize("NFKD", w)
    return "".join(c for c in s if not unicodedata.combining(c))


def candidates(first, second, full):
    """Use whole, emphasized words at one position on both readings."""
    if not re.fullmatch("[a-zA-Z]{2,}(?: [a-zA-Z]{2,}){0,3}", full) or len(full.replace(" ", "")) < 5:
        return []
    words = full.upper().split()
    name = " ".join(words)
    raw = [clean(t["word"]) for t in second]
    tsv = [clean(t["word"]).rstrip(",;") for t in first]
    # Deliberately skip any split names, prefixes or capitalized continuations.
    a = []
    for i in range(1, len(tsv) - len(words) + 1):
        block = first[i:i + len(words)]
        if tsv[i: i + len(words)] != words:
            continue
        if tsv[i - 1].lower() != "the" or not re.search("[,;(]$", block[-1]["word"]):
            continue
        if min(t["conf"] for t in block) < 55:
            continue
        if any(t["board"] != first[i - 1]["board"] or abs(t["y"] - first[i - 1]["y"]) > 6 for t in block):
            continue
        if any(u["x"] <= v["x"] or u["x"] - v["x"] > v["w"] + 25
               for v, u in zip([first[i - 1]] + block, block)):
            continue
        a.append((first[i - 1]["x"], first[i - 1]["y"]))
    if len(a) != 1:
        return []
    b = []
    for i, v in enumerate(second):
        line = raw[i]
        x = round(v["col"] * 250 + (max(0, v["x"]) * 268) / 1000)
        y = v["y"]
        if not re.search(r"^(?i:the) " + re.escape(name) + r"[,;(]", line):
            continue
        if abs(y - a[0][1]) > 10 or abs(x - a[0][0]) > 29:
            continue
        # A mixed strip or missing casualty words is an unresolved lookup.
        span = [line]
        for j in range(i + 1, min(i + 7, len(raw))):
            w = second[j]
            if w["col"] != v["col"] or w["y"] - y not in range(1, 50):
                break
            if abs(w["x"] - v["x"]) > 120 or TITLE.match(raw[j]):
                break
            span.append(raw[j])
        if STAGE.search(" ".join(span)):
            b.append((a[0][0], y))
    return b if len(b) == 1 else []


def attempts(directory, phase):
    sample = json.loads((HERE / "issue-sample.json").read_text())
    issues = json.loads(PAPER.read_text())["subjects"]
    for draw in phase:
        for day, keys in sample[draw].items():
            tag = day.replace("-", "")
            paths = sorted(directory.glob("LLN-" + tag + "-00[1-8].jpg"))
            indexes = [int(p.stem[-1]) for p in paths]
            pages = {}
            checks = {}
            # Require a complete local issue matching the calendar links.
            menu = directory / ("menu-" + day[:7])
            if menu.exists():
                links = set(re.findall(
                    r"href='https://www\.uspcs\.org/wp-content/uploads/\d{4}/\d\d/"
                    r"LLN-" + tag + r"-00([1-8])\.jpg'", menu.read_text()))
            else:
                links = set()
            for p, k in zip(paths, indexes):
                image = p.read_bytes()
                checks[k] = hashlib.sha256(image).hexdigest()
                if not image.startswith(b"\xff\xd8\xff"):
                    continue
                t = p.with_suffix(".ink")
                v = p.with_name(p.name + ".3040.4.data")
                if t.is_file() and v.is_file():
                    pages[k] = (json.loads(t.read_text()), json.loads(v.read_text()))
            available = (len(pages) >= 2 and len(set(checks.values())) == len(indexes)
                         and indexes == list(range(1, len(pages) + 1)) == sorted(map(int, links)))
            for key in keys:
                id = "gap-" + key if "gap-" + key in issues else "record-" + key
                line, name, loss, refs = issues[id]
                issue, = [num for num, date in refs if date == day]
                hits = [(page, x, y) for page in pages for x, y in candidates(*pages[page], name)] if available else []
                r = dict(subject=id, group=draw, reference=line, day=day, issue=issue,
                         scanned=len(pages), available=available, matches=len(hits))
                if len(hits) == 1:
                    k, x, y = hits[0]
                    r["page"] = k
                    r["digest"] = checks[k]
                    r["band"] = ["top", "middle", "bottom"][min(2, int(y * 3 / 1000))]
                    r["side"] = "left" if x < 500 else "right"
                yield r


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("cache", type=Path)
    cli.add_argument("groups", nargs="+", choices=["pilot", "crowded", "solo"])
    opts = cli.parse_args()
    print(json.dumps(list(attempts(opts.cache, opts.groups)), ensure_ascii=False, separators=(",", ":")))
