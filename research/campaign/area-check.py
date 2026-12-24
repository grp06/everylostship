"""Score a broad suggestion against independent readings of the pinned public table.

Freeze challenge rows before running a reader. Derived files include version,
hashes, controlled labels and anonymous dispositions only. The raw page cache
and private research journals are optional replay inputs.
"""

import argparse
import gzip
import hashlib
import json
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path

import area
from news import HERE, QUERY, ROOT, display, fold, rows

sys.path.insert(0, str(ROOT / "research/geography"))
from fetch import filename


def sha(s):
    return hashlib.sha256(s if isinstance(s, bytes) else s.encode()).hexdigest()


def order(k):
    return sha("broad-opening/1/" + k)


def stored(p):
    return json.loads(p.read_text())


def save(p, data):
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


CANDIDATES = HERE / "unseen-areas.json"
reserved = stored(HERE / "waters.json")["reserve"]


def pages():
    # Previous audit pages and any unversioned titles sharing them are excluded.
    sql = QUERY.replace("AND o.priority='A' ", "").replace(
        "e.version!='unversioned'", "e.version='unversioned'"
    )
    previous = set(stored(ROOT / "research/geography/manifests/lists.json"))
    groups = defaultdict(list)
    with sqlite3.connect(f"file:{ROOT}/index.sqlite?immutable=1", uri=True) as db:
        db.row_factory = sqlite3.Row
        for r in db.execute(sql):
            if r["original"] in previous or not 1790 <= r["year"] <= 1913:
                continue
            groups[r["original"]].append(dict(r))
    # Favor a variety of periods. Sample whole held-out pages within a
    # declared size range. No textual features or proposals in the order.
    result = {}
    for left, right in [(1790, 1830), (1830, 1870), (1870, 1890), (1890, 1914)]:
        pool = [
            k
            for k, v in groups.items()
            if left <= v[0]["year"] < right and len(v) >= 84
        ]
        orderPages = sorted(pool, key=order)
        assert len(orderPages) >= 7
        for url in orderPages[:7]:
            result[url] = groups[url]
    assert len(result) == 28
    return result


def external(folder):
    pool = pages()
    seeds = {}
    data = {}
    count = Counter()
    for url, subjects in pool.items():
        buf = gzip.decompress(filename(folder, url).read_bytes())
        digest = sha(buf)
        html = buf.decode()
        rev = set(re.findall(r'"wgRevisionId":([1-9]\d{5,12})\b', html))
        if len(rev) != 1:
            raise ValueError("Can't pin public snapshot")
        version = int(next(iter(rev)))
        parsed = defaultdict(list)
        for k, v in rows(html):
            parsed[k].append(v)
        count["table"] += sum(map(len, parsed.values()))
        handle = url.split("/wiki/")[1]
        seeds[handle] = [version, digest, len(subjects)]
        for r in subjects:
            count["eligible"] += 1
            matches = parsed[fold(r["name"]), r["date"]]
            if len(matches) != 1:
                continue
            num, section, spelling, description, source = matches[0]
            if display(spelling).casefold() != r["name"].casefold() or not section:
                continue
            k = r["key"]
            if not k.startswith(("gap-", "compare-", "record-", "review-")):
                continue
            count["matched"] += 1
            assert k not in data
            data[k] = [
                description,
                sha(source),
                handle,
                r["date"],
                section,
                num + 1,
                spelling,
            ]
    cases = sorted(data, key=order)[:400]
    assert len(cases) == 400
    return seeds, count, {k: data[k] for k in cases}


def test_set(folder):
    broad = area.vocabulary()
    seeds, stats, collection = external(folder)
    new = {}
    for k, (description, digest, handle, day, section, n, ship) in collection.items():
        result = area.cue(description, broad)
        new[k] = {
            "source": handle,
            "day": day,
            "section": section,
            "row": n,
            "digest": digest,
            "candidate": result,
        }
    trials = {"revisions": seeds, "counts": stats, "unseen": new}
    public = stored(area.RELEASE)
    pinned = area.scan(folder)
    assert area.read(pinned) == public
    reference = stored(area.SOURCE)
    samples = {}
    for k in reserved:
        text, sig = pinned[k]
        _, _, ship, day = reference[k][:4]
        samples[k] = [ship, day, text, sig]
    samples.update({k: [x[-1], x[3], x[0], x[1]] for k, x in collection.items()})
    return trials, samples


def blind_input(samples, journal):
    assert not (ROOT in journal.resolve().parents or journal.resolve() == ROOT)
    assert journal.is_dir()
    packets = []
    for (ship, day, html, sig) in samples.values():
        # Only a masked first sentence leaves the local reader. Remove site
        # identifiers, relative bearings, numbers, URLs, personal details,
        # contact information and anything outside the context question.
        source = display(html)
        source = re.sub(
            r"\b(?:St|Mt|Pt|Capt|S|N|E|W|Dr|Co|Mr|Mrs|Gen|U|C|G|SS|M|H|F|R)\.",
            lambda m: m[0][:-1],
            source,
        )
        line = re.split(r"\. (?=[A-Z])", source, maxsplit=1)[0]
        line = re.split(
            r"\b(?:The crew|[Aa]ll |[Ss]he (?:then|was|had|subsequently|later)|with the loss|[Hh]er crew|[Tt]he survivors)\b",
            line,
            maxsplit=1,
        )[0]
        line = re.sub(
            r"\b\d[\d,.]*(?:\s*(?:kilometres?|km|miles?|nm|nmi|nautical miles?|feet|fathoms?|m|yd))?\b",
            "[measure]",
            line,
            flags=re.IGNORECASE,
        )
        if re.search(
            r"(?:[°º′″@<>]|https?://|\b(?:coordinate|bearing|dive|diving|depth|cemetery|war grave|restricted|naval|confidential|password)\w*\b)",
            line,
            re.IGNORECASE,
        ):
            line = ""
        packets.append({"id": sig, "prompt": line[:510]})
    packets.sort(key=lambda x: sha("masked-rows/" + x["id"]))
    private = journal / "assignments.json"
    if private.exists():
        assert stored(private) == packets
    else:
        save(private, packets)
    print("packets", len(packets), "blank", sum(not x["prompt"] for x in packets))


def overview(trials):
    print("whole pages", len(trials["revisions"]), trials["counts"])
    print("transfer questions", len(trials["unseen"]))
    print(
        "predicted",
        Counter(
            x["candidate"][2] if x["candidate"] else "hold"
            for x in trials["unseen"].values()
        ),
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--folder", type=Path)
    cli.add_argument("--private", type=Path)
    cli.add_argument("--freeze", action="store_true")
    cli.add_argument("--show-selection", action="store_true")
    args = cli.parse_args()
    if args.show_selection:
        print(len(pages()), sum(map(len, pages().values())))
    elif args.folder:
        trial, archive = test_set(args.folder)
        if args.freeze:
            if CANDIDATES.exists():
                raise RuntimeError("Already frozen")
            save(CANDIDATES, trial)
        else:
            assert stored(CANDIDATES) == trial
        overview(trial)
        if args.private:
            blind_input(archive, args.private)
    else:
        overview(stored(CANDIDATES))
