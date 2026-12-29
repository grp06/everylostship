# Reading UKHO loss notes

Run `python3 -B -m research.histories.events` from the repository root for synthetic regression cases. The extractor takes one private circumstances note at a time. Keep that input local.

* `built` is a single explicit year from a sentence beginning with a build statement. The range is 1500 to 2026. The caller must drop years later than a known loss year. Launches, conversions and refits do not establish a build year.
* `events` lists distinct mentions in source order. For example, “sank after striking a mine” yields `["sank", "struck a mine"]`. Never join the labels with “then”. A grounding, refloating or sinking can describe an earlier incident. The notes do not always establish the final fate or cause.
* `weather` is a condition mentioned in an accepted event sentence. It does not necessarily explain the event. “Dense fog” becomes “fog”.

The parser skips notes with common negation or uncertainty markers, even if this loses unrelated facts. It looks for a short casualty statement or a vessel subject at a sentence boundary, with a few explicit compound forms. This misses many later clauses. In “grounded in fog and sank” it captures only grounding and fog. A change of subject across sentences can still mislead the parser. Omitted fields mean no safe match. No free text passes through.

## Local audit

With 21,996 eligible UKHO joins, 11,366 had at least one of these fields after the year check. There were 5,501 build years, 9,671 event lists and 971 weather mentions. These counts overlap and depend on the join filters.

For each field I sorted positive matches by the SHA-256 digest of the UTF-8 string `field|slug` and checked the first 12 against the source wording, including all labels for sampled event lists. The wording supported all 36 sampled fields. This is a small extraction check. It does not establish historical accuracy or measure missed information.

To reproduce the counts with the pinned archive, set `UKHO_ZIP` to its path and run the following from the repository root.

```sh
python3 -B - <<'PY'
import os
from collections import Counter
from research.histories.events import extract
from research.histories.ukho import rows

counts = Counter()
for row in rows(os.environ["UKHO_ZIP"]):
    fields = extract(row["note"])
    if row["date"] and fields.get("built", 0) > int(row["date"][:4]):
        del fields["built"]
    counts["eligible"] += 1
    counts["any"] += bool(fields)
    counts.update(fields.keys())
print(counts)
PY
```
