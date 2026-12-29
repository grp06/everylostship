# Lloyd’s Register page leads

`returns.load()` joins mapped UKHO profiles in `Atlas.sqlite` to candidate citations in
`index.sqlite`. Each slug maps to a return volume year, a one-based PDF page and an
optional machine reading of the month and day (`MM-DD`). Use the PDF page in the URL
fragment, even when the printed page number differs.

The current index points 2,156 profiles to 855 pages across 100 annual volumes,
before any profile filters. The machine readers agreed on 157 month-day pairs.
Of these, 120 match the UKHO month and day, 35 differ and two lack a comparable
UKHO date. All 157 were visually checked against the name and date cells in the
scans. The other 1,999 profiles retain their page leads with `day=None`.

The two readings come from the same scan. Neither the name nor a matching
day establishes vessel identity or the event being dated. UKHO and the returns
may share sources. Use discrepancies to prioritize research, keep predictions
out of blind transcription prompts and leave catalog dates untouched. A useful
check identifies the vessel from other details and explains whether the dates
refer to different events.

## Reproduce the readings

The normal Python build needs the two local databases and `returns.json`. It checks
the citation URL, edition digest, page bounds and a digest of the candidate slugs,
names, years and pages. To recheck the OCR on macOS, install the project Node
dependencies and point `VOLUMES` to a private directory of year-named PDFs matching
[the pinned editions](../archive/volumes.json). From the repository root run

```sh
scratch=$(mktemp -d)
swiftc -O -enable-bare-slash-regex research/campaign/scan.swift -o "$scratch/read"
python3 -B research/histories/returns.py "$VOLUMES" "$scratch/read"
```

The command compares results with the checked-in file. Append `--write` to
regenerate it and review any changes, especially after a Vision upgrade.
The script verifies each PDF, reads the embedded text with unpdf and runs
Apple Vision on potentially readable pages. Both passes use the
[campaign table checks](../campaign/returns.mjs) for a single aligned name
and a complete date. The first pass also rejects nearby candidate name rows
within 13 units on a 1,000-unit page width. Damaged month readings are excluded.
Only the candidate digest and paired month-day hints are saved in the index.

Scans courtesy of Lloyd’s Register Foundation, Heritage & Education Centre,
via the [Internet Archive](https://archive.org/details/HECCR1890).
See [licensing](https://heritage.lrfoundation.org.uk/licensing) and
[project credits](../../CREDITS.md).
