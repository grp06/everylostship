# Where to open the return

If three readers find the same giant book, the next reader should be able to open the right page. Ship names repeat, full text searches fail on old scans, and the voyage column often reads more clearly than the description of the casualty. So the unit of navigation is one **printed row**. Try [Ira D Sturgis on physical page 14](https://archive.org/download/HECCR1890/1906.pdf#page=14). Compare the printed 14 February with 15 February in the catalog. Check what each date denotes.

The [selection protocol](Protocol.md) separates layouts by page. The two readings used a PDF text layer and an on-device text recognizer on a freshly rendered image. Both had to find the catalog name and agree on the row. Both had to read each attribute in the right column. A missing cell, qualified date, shifted row, absent gross header, crossing into another section or disagreeing reader can remove a hint. Do not use the catalog's day to recognize the print. Never publish a damaged month reconstructed from context.

| Attribute | All 877 questions | 436 on unseen pages |
| --- | ---: | ---: |
| Physical row lookup | 444 | 222 |
| Section label | 334 | 162 |
| Month and day | 169 | 85 |
| Both section and day | 133 | 64 |
| Gross tonnage | 36 | 12 |
| Whitelisted broad wording | 3 | 1 |

The check of the reserved predictions used selected scan rows with the proposed values masked. The checker saw the expected name. The machine had selected the row and the columns to check, so this measures readable predictions, with selection bias. The [check file](scan-checks.json) records the accepted name, heading, month and day, gross number and broad term in that order. A null is an abstention. Name matching ignores punctuation, adornments and some typography. The 222 displayed name rows, 162 emitted headings and 85 offered days agreed with the scan inspection. This says nothing about missed entries. The dates spanned 70 pages. Twelve gross readings and one broad term are tiny tests. Do not use those to claim general precision.

On 83 of the 85 reserved day readings a full catalog date was available. 56 had the same month and day. Of 27 differences, 14 were one day apart. Across the entire trial, 97 of 166 comparable dates agreed, 69 differed including 33 by one day. A development-only experiment on damaged text did not qualify for distribution. Readers need to distinguish date of casualty, declaration, later breakup, rescue, abandonment or belated report. A section such as “Wrecked” is not necessarily a grounding. The lookup is never an independent claim, score, evidence of vessel identity, resolution or position.

## Reproduction

Use the same pinned PDF hashes as [the historical library](../archive/README.md), Node with `node:sqlite`, the repository's `unpdf`, Swift 6 with macOS Vision and the local document index. Work outside the checkout with owner-only files. Rebuilding Vision output on another OS may change cells, even on the same input. Treat a different digest as a new experiment.

```sh
node research/campaign/returns-sample.mjs
swiftc -O -enable-bare-slash-regex research/campaign/scan.swift -o "$private/read"
node research/campaign/pages.mjs "$volumes" "$private" "$private/read"
for set in pilot development hold
do
  node research/campaign/check-returns.mjs "$private" "$set"
done
node research/campaign/materialize.mjs "$private" --check
node --test tests/campaign-scan.test.js
```

Volume reference and attribution from the [library manifest](../../public/data/library.json). [Lloyd’s Register Foundation, Heritage & Education Centre via Internet Archive](https://archive.org/details/HECCR1890). Links and lookup metadata only. Consult the original source for access and reuse terms. No scan, transcript or precise incident position is included. The Worker validates the library edition, page, vessel, year, subject and ambiguity before showing a lookup. A contributor performing an independent reading gets no scan answer from the assignment.
