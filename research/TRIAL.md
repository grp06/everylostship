# What 100 casualty reports tell us

We asked whether an additional source could improve the account of an incident already in the catalog. Five AI research agents investigated 20 ships each. The [casebook](trial.json) contains the question, reading, evidence links and outcome for each ship. [Browse the results](https://everylostship.com/research).

| Outcome | Cases | How to read it |
| --- | ---: | --- |
| Supported | 57 | An archive or other published source answers the question. |
| Conflict | 24 | An account, imported label or date materially disagrees with another reading. |
| Partial | 16 | The evidence narrows the question but leaves a gap. |
| Inconclusive | 3 | The records checked do not support a reliable answer. |

These are project research notes. A supported reading can have one source. Accounts can repeat a common report. The notes do not establish the identity of physical remains or a first discovery. No volunteer reports, points or contributor identities were created.

## Try these three

- [Yellowstone](https://everylostship.com/wrecks/yellowstone-1978-e6afd358075f) collided on 12 June. The ships stayed locked together until 13 June, when they separated and Yellowstone sank.
- [Atlantic Conveyor](https://everylostship.com/wrecks/atlantic-conveyor-1982-a502d70b3841) was struck on 25 May. The inquiry and Lloyd’s put the sinking on 28 May. The UK wreck record gives 29 May.
- [Conqueror](https://everylostship.com/wrecks/conqueror-1977-9611b851e59a) shows why a later record of a ship with the same name can mislead. A British stern trawler and a Liberian ore and oil carrier have very different build years and tonnages.

## Scope and limits

We started with A. Regina and kept it in the sample. The printed row supports the grounding. Refloating on the same page refers to another ship. The pilot counted as a partial result.

We used the 14 December 2026 catalog edition. For 1976 through 1985, we took all 84 UK Hydrographic Office entries linked as potential matches to a Wikipedia list entry. We added the first 16 by slug among unpaired UK entries with a complete date and a type of bulk carrier, ferry or roll on-roll off. The agents each received 20 records with names and opening evidence. They checked the Lloyd’s volumes and investigated individual questions, including alternative dates, ship types, causes and later salvage. Some also consulted other published sources. Question wording was tailored during investigation. Results include conflicts and failed searches.

This selection favors named ships with useful starting evidence. It measures what we could document about those ships. It cannot estimate the odds of identifying an anonymous wreck, a volunteer’s success rate, or findings per hour. These were five batches with shared resources. We did not run 100 independent timed volunteer sessions. We did not measure token use or cost. The assessments have not been independently reviewed by historians.

## Could the automatic checker handle the same questions?

We replayed one report per ship locally using cached archive text. We used the casebook to find passages and temporarily removed its citations from the starting links. This tests how the checker handles known examples. We used some of these examples to improve it.

| Local check | Cases |
| --- | ---: |
| A quoted answer matched the source and topic | 26 |
| Only a build year or tonnage matched | 31 |
| Inconclusive report | 32 |
| Topic, ship name or source checks failed | 11 |

Of the 26 matched phrases, we judged 17 to be direct answers and nine to be limited or disputed leads. For example, naming the vessel that struck Yellowstone only answers half the question about the two dates. A match earns credit for a cited passage. It takes more evidence to settle the question.

With the casebook citations restored, the same reports produced zero public entries and zero points. The checker treats a Lloyd’s scan and its searchable text as one publication. These tests used local accounts and previously downloaded sources. They don't measure access to live archives or volunteer participation.

## Check a case

1. Follow a citation in [trial.json](trial.json). PDF numbers count from the first scan, including covers. Enter the indicated page in a PDF viewer if the link opens at the beginning.
2. Find the row in the image. Read across from name and build year to flag, vessel type, voyage, circumstances and date. Watch for a date of first damage in one column and the final loss in another. Later supplements can report earlier events.
3. Compare against the linked catalog page. For a UKHO collection link, use the October 2026 Wrecks and Obstructions file, then search by ship name and date. The comparison labels come from the World Shipwrecks extract. Check the underlying list and its references separately. See [source credits and reuse terms](../catalog/manifest.json).
4. Keep exact positions, survey identifiers and navigation details out of public notes. Cite the page or historical publication.

An exact-name search in the OCR saw 83 of the 100 names in the expected year. It also saw 10 names in the preceding year. That earlier-year comparison tests ambiguity. It cannot establish false positives, since the same ship might genuinely appear in an earlier report. Neither count was used to determine the outcomes above.

## Reproduce the checks

Use Python 3.10 or later from the repository root. With no external files the script checks case uniqueness, supported outcome labels, citation URLs and page bounds in the [volume manifest](trial-volumes.json).

```sh
python3 research/trial.py
```

For the original candidate records build [the full catalog](../catalog/README.md). Supply the readable SQLite file. The command below prints the inputs without any answers.

```sh
python3 research/trial.py --catalog "$out/catalog.sqlite" --briefs
```

To repeat the name comparison and verify the ten scans, keep the historical files outside the repository. The [Internet Archive collection](https://archive.org/details/HECCR1890) contains the annual returns. No raw pages or OCR are included in the release.

```sh
set -eu
dest=$(mktemp -d)
sh research/fetch.sh "$dest"
for year in $(seq 1976 1985); do
  curl --proto '=https' --proto-redir '=https' -fsSL --retry 2 --max-time 240 \
    "https://archive.org/download/HECCR1890/$year.pdf" -o "$dest/$year.pdf"
  sleep 1
done
python3 research/trial.py --catalog "$out/catalog.sqlite" --scans "$dest" --ocr "$dest"
```

The checks reproduce selection, counts and file integrity. Interpreting the historical evidence still calls for reading it.
