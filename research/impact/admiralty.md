# British merchant losses in the First World War

Gordon Smith’s Naval-History.Net transcribes the uncorrected 1919 HMSO volume *British Vessels Lost at Sea, 1914–1918* in [Part 1](https://www.naval-history.net/WW1LossesBrMS1914-16.htm), [Part 2](https://www.naval-history.net/WW1LossesBrMS1917.htm) and [Part 3](https://www.naval-history.net/WW1LossesBrMS1918.htm). All three parts count as **one source**. A second transcription of that volume is still the same source. The [UKHO profiles](../histories/ukho.md) may draw on some of the underlying reports too. A shared value alone cannot establish independent corroboration.

The pages name Gordon Smith and carry a 2009 copyright notice. No open license was evident in the pages. Keep the cached pages and bulk working table private. Link to the source when discussing individual observations. No positions, personal details, images or narrative passages enter the extracted table.

## Reproduce the comparison

From the project root, download the three public documents once, then run the offline reader with Python 3.10 or later. The script checks each document’s SHA-256 before parsing it. Review the layout and extraction rules again if a page changes.

```sh
umask 077
mkdir -p .staging/impact
base=https://www.naval-history.net
curl -fsSL "$base/WW1LossesBrMS1914-16.htm" -o .staging/impact/WW1LossesBrMS1914-16.htm
curl -fsSL "$base/WW1LossesBrMS1917.htm" -o .staging/impact/merchant
curl -fsSL "$base/WW1LossesBrMS1918.htm" -o .staging/impact/WW1LossesBrMS1918.htm
python3 -B research/impact/admiralty.py
```

The output is `.staging/impact/admiralty.json`. Each row links a public UKHO slug to one dated entry by normalized vessel name, year and exact gross tonnage. The key must occur once in each of the eligible sets. Name matching ignores case, periods, apostrophes and repeated whitespace. The parser requires a complete date in the expected field matching the month and year heading. The source calls this a loss date. Capture, attack, abandonment and final sinking can occur on different days.

## Checks on the pinned edition

Of 2,412 rows passing the date and format checks, 827 matched profiles. Part 1 accounts for 237, Part 2 for 218 and Part 3 for 372. The table contains **candidate readings**. It excludes entries that lack the relevant details, unrecognized formats and unmatched vessels. These counts measure parser coverage and catalog overlap.

- The day or month differs from UKHO in 16 matches. For example, the 1,460 gross ton *Dulwich* appears on 10 June 1917 in Part 2 and on 10 April in UKHO. The 3,289 gross ton vessel of the same name in Part 1 is a different entry.
- A restricted list of complete clauses yielded 510 torpedo, 133 mine, 84 gunfire, 73 bomb and 4 scuttling readings. The bomb category does not establish an aerial attack. The other 23 rows leave the method blank. *Oriole* has a qualified cause, and the phrase about *Cito* names a torpedo boat.
- *Lady Salisbury*, *Counsellor*, *Pegu* and *Bessy* have different method descriptions in the UKHO profile and the transcription. A discrepancy needs additional evidence before anyone can infer which account is more reliable.
- Spot checks against the source paragraphs included *Runo*, *Glitra*, *Malachite*, *Durward*, *Ikaria* and *Acadian*, covering every method. The spot checks compared each extraction with the transcription. They did not validate the original HMSO print.

To repeat the checks on the local extract, run the following from the repository root.

```sh
python3 -B - <<'PY'
from collections import Counter
from research.impact.admiralty import match_profiles, sources
rows = list(match_profiles())
assert len(list(sources())) == 2412
assert len(rows) == len({r["slug"] for r in rows}) == 827
assert Counter(r["method"] for r in rows) == {
    "torpedo": 510, "mine": 133, "gunfire": 84, "bomb": 73, "scuttled": 4, None: 23,
}
for name, day, tons, method in [
    ("RUNO", "1914-09-05", 1679, "mine"),
    ("GLITRA", "1914-10-20", 866, "scuttled"),
    ("MALACHITE", "1914-11-23", 718, "gunfire"),
    ("DURWARD", "1915-01-21", 1301, "bomb"),
    ("IKARIA", "1915-01-30", 4335, "torpedo"),
    ("ORIOLE", "1915-01-30", 1489, None),
    ("CITO", "1917-05-17", 819, None),
    ("DULWICH", "1917-06-10", 1460, "mine"),
    ("ACADIAN", "1918-09-16", 2305, "torpedo"),
]:
    assert [r["method"] for r in rows if (r["name"], r["date"], r["tons"]) == (name, day, tons)] == [method]
PY
```
