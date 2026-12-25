"""Replay the issue experiment from a LOCAL directory containing private receipts.

Run issues.py --audit --check-lock against the raw pinned inventory first.
Reads no agent traces, images or free text into the release. Exports only totals.
"""
import json
import re
import sys
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).parent
RAW = HERE.parent.parent / "worker/campaign-issues.json"


def check(ok):
    if not ok:
        raise ValueError("Unmatched, incomplete or altered research material")


def digest(x):
    return sha256(x).hexdigest()


def load(path):
    return json.loads(path.read_bytes())


def census(folder):
    public = load(RAW)["subjects"]
    live = load(folder / "issue-live.json")
    shown = {r["key"] for r in live["hints"]}
    check(len(shown) == len(live["hints"]) == live["stats"]["emitted"])
    check(live["stats"]["ambiguous"] == sum(r["ambiguous"] for r in live["visibility"]))
    check(len(live["visibility"]) == len(public))
    check({r["key"] for r in live["visibility"]} == set(public))
    check(all((r["key"] in shown) == (r["eligible"] and not r["ambiguous"] and not r["blocked"])
              for r in live["visibility"]))
    check(all(len(public[r["key"]][3]) == r["citations"] for r in live["hints"]))
    return (public, shown, dict(keys=len(public), questions=len(shown),
                                citations=sum(len(public[k][3]) for k in shown),
                                ambiguous=live["stats"]["ambiguous"]))


def readings(folder, public):
    sample = HERE / "issue-sample.json"
    check(digest(sample.read_bytes()) == "418fa09c3c1539c5c095a3e88b32e0521a47a992a4dfbdd019b66a3ce8c290f6")
    selection = load(sample)
    wanted = {(k, d, g) for g, days in selection.items() for d, keys in days.items() for k in keys}
    counts = defaultdict(Counter)
    ledger = {}
    for i, (slug, name, event, num, day, arm, literal) in enumerate(load(folder / "issue-hidden.json")):
        wanted.remove((slug, day, arm))
        key, = [s for s in ("gap-" + slug, "record-" + slug) if s in public]
        line, n, loss, refs = public[key]
        check(n == name and loss == event and [num, day] in refs)
        text = (folder / f"type-ledger/{i}.packet").read_bytes()
        item = load(folder / f"type-ledger/{i}.typed")
        check(item["source"] == digest(text) and literal == [text.decode()])
        choice = item["read"]
        check(choice["newspaper"] == "Lloyd's List")
        verdict = counts[arm]
        verdict["total"] += 1
        verdict["publication"] += choice["day"] == day
        verdict["issue"] += choice["number"] == num
        verdict["missingIssue"] += choice["number"] is None
        verdict["both"] += choice["day"] == day and choice["number"] == num
        ledger[key] = (n, day, arm, line, num)
    check(not wanted and len(ledger) == 112)
    return dict(counts), ledger


def pages(folder, ledger):
    from locators import attempts

    read = load(folder / "pages-results.json")
    check(read == list(attempts(folder, ["crowded", "solo"])))
    reserve = {k for k, v in ledger.items() if v[2] != "pilot"}
    counts, availability = defaultdict(Counter), {}
    for r in read:
        reserve.remove(r["subject"])
        name, day, arm, line, number = ledger[r["subject"]]
        check((r["day"], r["group"], r["reference"], r["issue"]) == (day, arm, line, number))
        check(availability.setdefault(day, r["scanned"]) == r["scanned"])
        c = counts[arm]
        c["attempted"] += 1
        c["completeCalendar"] += r["available"]
        c["located"] += r["matches"] == 1
        c["multiple"] += r["matches"] > 1
        if r["matches"] == 1:
            check(r["digest"] == digest((folder / ("LLN-" + day.replace("-", "") +
                                                      "-%03d.jpg" % r["page"])).read_bytes()))
            reader = load(folder / "plate-check/key.json")
            check(reader["source"] == digest((folder / "plate-check/strip.png").read_bytes()))
            check(reader["name"].casefold() == name.casefold() and reader["type"] == "casualty")
            c["confirmedOnPage"] += 1
    check(not reserve and sum(c["located"] for c in counts.values()) == 1)
    return dict(days=len(availability), images=sum(availability.values()), groups=dict(counts))


def trials(folder, shown, ledger):
    cases = []
    for group, n in [("crowded", 10), ("solo", 2)]:
        order = load(HERE / "issue-sample.json")[group]
        for day, keys in list(order.items())[:n]:
            first, = [k for k, v in ledger.items() if k.endswith("-" + sorted(keys)[0]) and v[1] == day]
            cases.append(dict(key=first, day=day, label=group, allowed=first in shown))
    check([r for r in load(folder / "paper-search-sample.json") if r["label"] in ("crowded", "solo")] == cases)
    fixed = folder / "assistance-test.json"
    check(digest(fixed.read_bytes()) == "028431474094487c3b2c7ba00bca49eb2cd9284948786c3ca8933bad3434ef4c")
    aided = load(fixed)
    check(len(aided) == len({r["day"] for r in aided}) == 30)
    check(all(r["label"] == "assisted" and r["key"] in shown and r["allowed"]
              and r["day"] not in {v[1] for v in ledger.values()} for r in aided))
    calls = defaultdict(list)
    for line in (folder / "requests.jsonl").read_text().splitlines():
        call = json.loads(line)
        calls[call["run"]].append(call)
    out = {}
    for prefix, rows in (("edition", cases), ("access", aided)):
        counter = Counter()
        for row in rows:
            code = row["label"]
            n = [r for r in rows if r["label"] == code].index(row)
            for arm in ["blind", "open"]:
                run = f"{prefix}-{code}-{arm}-{n}"
                receipt = load(folder / (run + ".receipt"))
                response = receipt["response"]
                check((response["counted"], response["points"], response["visible"], receipt["opened"])
                      == (False, 0, True, False))
                check(response["status"] == receipt["body"]["outcome"]
                      and response["status"] in ("cannot_quote", "no_record", "unclear"))
                counter[arm + "Runs"] += 1
                counter[arm + "Citations"] += row["allowed"] and arm == "open"
                counter[arm + "-" + response["status"]] += 1
                tally = Counter()
                for call in calls[run]:
                    if call.get("cache"):
                        check(call["method"] == "extract")
                        counter[arm + "CachedExtracts"] += 1
                    else:
                        check(call["status"] == 200 and call["id"])
                        if call["method"] == "search":
                            check(call["mode"] == "advanced")
                            counter[arm + "Searches"] += 1
                        else:
                            check(call["method"] == "extract")
                            counter[arm + "Extracts"] += 1
                    tally[call["method"]] += 1
                check(1 <= tally["search"] and tally["extract"] <= 2)
        out[prefix] = dict(counter, questions=len(rows), supported=0, points=0)
    return out


if __name__ == "__main__":
    private = Path(sys.argv[1])
    subjects, eligible, plan = census(private)
    typed, slips = readings(private, subjects)
    result = dict(availability=plan, citations=typed, lookup=pages(private, slips),
                  field=trials(private, eligible, slips))
    print(json.dumps(result, indent=2))

