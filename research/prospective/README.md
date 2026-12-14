# Can two researchers recover more names than one?

We hid 50 known ship names. Each researcher saw a date, flag, vessel type and gross tonnage. Could they find the names in Lloyd’s casualty returns? Would two independent searches beat one researcher who could learn from a first pass?

**Both approaches gave the same answer on every case.** Each recovered 35 register names, gave six other names and left nine blank. The two independent researchers agreed on 40 names, including all six discrepancies. A second reader can repeat the first reader’s mistake when both rely on the same book.

| Strategy | Match | Different name | Blank | Score | Reported page inspections |
| --- | ---: | ---: | ---: | ---: | ---: |
| One researcher, two passes | 35 | 6 | 9 | 29 | 21 |
| Two researchers, one pass each | 35 | 6 | 9 | 29 | 78 |

The solo first pass had 31 matches, five differences and 14 blanks. The team’s first reader had 34, six and ten. The other reader supplied the one extra name, Sinar Jaya, and on their own got the same name results as the team. These are three AI research sessions. No volunteer accounts, public reports or points were created.

## What we learned about the ships

- Case 25 shows how both approaches went astray. [Erik Boye](https://archive.org/download/HECCR1890/1979.pdf#page=56) matches the Danish flag and 499 gross tons, but its collision was ten days early. [Peter Sif](https://archive.org/download/HECCR1890/1979.pdf#page=53), the name in the UK record, appears at 1,599 gross tons and one day early. Checking a separate ship register would help.
- Case 13 may simply be a spelling dispute. [Lloyd’s](https://archive.org/download/HECCR1890/1978.pdf#page=67) prints Trans Sapphire. The UK record gives Trans Saphire. The flag and tonnage agree. The difference still costs one point.
- We linked 44 cases to 40 distinct scan pages. A separate reading of the images supported a build year for 26 ships. The solo answer had 25 matching names with the same build year. The team had 26. This secondary count requires a matching name and a proposed year, with no competing year for that name. Missing or unclear years stay blank.

See the [case results](results.json), [four saved passes](predictions.json) and [scan notes](review.json). Page numbers include covers. In the predictions, `first` and `solo` are the first and final solo answers. The two other readers are `a` and `b`. The notes were written with the UK labels available and can refer to different pages from the predictions. They have no effect on the name score.

## What we fixed before the first search

We started with the October 2026 UK Hydrographic Office register and the 14 December catalog. We excluded the [earlier 100 cases](../TRIAL.md), linked pages, status warnings and entries that mentioned Lloyd’s in the source or narrative fields checked. We kept named ships with full dates in 1976 through 1985, a flag, a type and at least 100 gross tons. We required a unique normalized name in that pool. We sorted the 164 candidates by a salted hash of the catalog slug and took the first 50. See [the selection code](freeze.py).

We saved [the instructions](protocol.md), [questions](questions.json), [hidden labels](labels.json) and selection code hashes in [the study record](frozen.json) before the pilot. Its SHA-256 was `8bc113eba88b62bd32af4d35b61d88e9d564a007375460be015ce78ea3acbb75`. This lets you check for changes. We did not register the experiment with a third party. Case 1 was the pilot for each reader and stayed in the results.

Each strategy had two passes through the same annual volume. Pass A searched Internet Archive OCR. Pass B searched text extracted from the PDF. Each pass allowed any number of text queries and at most one visual page inspection per case. The solo researcher could use their own first answer in the second pass. The other two worked separately. Instructions restricted access to other material. We did not enforce isolation with a technical sandbox.

We uppercase names and keep only ASCII letters and digits. A match earns one point, a different name loses one and a blank scores zero. For the team, a sole answer stands. Different nonempty names would have counted as a blank. That never happened.

## Limits

We selected relatively well documented ships with known names. This measures name recovery among those ships. It cannot estimate the odds of identifying unnamed remains, making a new discovery or attracting volunteers. The UK register could share sources with Lloyd’s even when it gives no explicit credit. A match does not prove an identification and a different spelling can still refer to the same ship.

We counted reported inspections per case and pass, including repeated pages. Actual effort differed. We did not meter cost, tokens or time. No independent historian verified these readings. A tie in this sample does not rule out an advantage with a different archive or task.

## Check the numbers

Run from the repository root with Python 3.10 or later. These commands need no downloads. They check the frozen inputs, replay the saved answers, validate page bounds and compare the result with the published file. They cannot verify that every historical reading is correct.

```sh
python3 -B research/prospective/score.py
python3 -B -m unittest discover -s research/prospective
```

To repeat the selection, follow [the full catalog rebuild](../../catalog/README.md). Keep all publisher files and temporary work outside the repository. In that same shell run the following.

```sh
study=$(mktemp -d)
python3 -B research/prospective/freeze.py "$root/ukho.zip" "$out/catalog.sqlite" "$study"
cmp "$study/questions.json" research/prospective/questions.json
cmp "$study/labels.json" research/prospective/labels.json
```

To repeat retrieval, download and verify the scans and OCR using [the earlier study instructions](../TRIAL.md). With the files in `$dest`, these macOS commands prepare the archive using PDFKit.

```sh
mkdir -p "$study/work/bench" "$study/work/corpus" "$study/work/prospective"
cp "$dest"/19??.pdf "$study/work/bench/"
cp "$dest"/19??.txt "$study/work/corpus/"
cp "$study/questions.json" "$study/work/prospective/"
swiftc research/prospective/index.swift -o "$study/work/bench/index"
swiftc research/prospective/page.swift -o "$study/work/bench/page"
(cd "$study/work/bench" && ./index 19??.pdf)
```

Use fresh readers with access only to the instructions, questions, their own scratch folder and their assigned archive materials. Keep the repository, labels and web out of reach. The page helper path in [the archived instructions](protocol.md) is `../../bench/page` from each reader’s directory. After all answers are final, collect `solo/A.json`, `solo/B.json`, `team_a/A.json` and `team_b/B.json` under `$study/work/prospective`. Review for safe content before sharing any new results.

```sh
cp "$study/labels.json" "$study/work/prospective/"
python3 -B research/prospective/score.py --fresh "$study/work/prospective"
```

The command writes new predictions and results in that scratch folder. It uses the same scan notes for comparison. Readers can make different choices and PDF text extraction may vary by system. These answers are now public, so a future blind test should use new records.

## Sources

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). We filtered and reformatted the [UKHO data](../../catalog/manifest.json) for this study. UKHO does not endorse this project. Never use it for navigation.

The [annual casualty volumes](https://archive.org/details/HECCR1890) are available via Internet Archive. The [scan checksums](../trial-volumes.json) and [OCR checksums](../years.txt) identify the copies used. We publish our own notes and page references. The scans and OCR remain with their publishers.
