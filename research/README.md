# Can an extra search produce useful evidence?

## First screen, December 2026

We searched one annual volume per case for 50 entries with an empty name field. The 28 volumes of [Lloyd’s casualty returns](https://archive.org/details/HECCR1890) cover all the years represented. The screen counts occurrences of the words or measurements supplied with each brief. It ignores punctuation and accents, and checks both joined and split thousands.

| Result | Cases |
| --- | ---: |
| At least one search term in the expected volume | 23 |
| At least one term appearing one to three times, included in the 23 | 14 |
| No term found | 27 |

One hit can mean a city, a number in the wrong column or a different vessel entirely. Normalization also turns a decimal into separate tokens. Many small vessels fall outside the scope of these returns. Old losses appear in supplements. An empty result says little about the fate of the vessel.

We followed a selection of leads into the original page images and other publications. These are qualitative examples. We did not exhaustively evaluate all hits.

- [Sleipner](https://everylostship.com/case/loss-19760712) matches the collision partner, timber and tonnage. Three dates remain to reconcile.
- [Dai Lung](https://everylostship.com/case/loss-19831121) matches a voyage from Sabah to Kaohsiung, logs, 4,016 gross tons and heavy weather. The table image restores the name that OCR separated. A US Navy rescue photograph caption supplies the date.
- The [1894 scan, PDF page 30](https://archive.org/download/HECCR1890/1894.pdf#page=30) gives Strathspey at 1,549 gross tons, but its row gives December. The opening record gives February. We withheld the match.
- The [1985 scan, PDF page 33](https://archive.org/download/HECCR1890/1985.pdf#page=33) names Na Mataisau under the Fiji flag during Cyclone Eric. Our entry gives Vanuatu. The storm alone is insufficient.
- The 1976 return mentions Tobruk as a place in an earlier casualty. The brief refers to a vessel called Tobruk.

Both proposed matches concern previously documented losses. Neither establishes a new wreck discovery or a unique physical identification. The screen used public files and deterministic lookups. It cannot measure autonomous research quality, novelty, cost per discovery or volunteer retention.

## Reproduce the screen

Run from the repository root with Node 24, curl and shasum. Use a separate folder for the raw files. The manifest pins SHA-1 checksums from the Internet Archive item metadata for reproducibility. Do not commit the files or post excerpts containing positions.

```sh
folder=$(mktemp -d)
sh research/fetch.sh "$folder"
node research/screen.js "$folder"
```

The script also checks five hand-selected records from 1976. For each it searches by build year, gross tonnage and a third clue without the name, then checks the name immediately before the row. It recovered all five. Swapping the third clue with the next row produced zero hits across five synthetic decoys. These small controls were selected from readable records and test the lookup code only.

## Run a blind trial

`node research/briefs.js 1` prints a single historical question. Give only the output to a fresh research session. Use a different fresh session for each question. Do not share the repository, this key, or a previous answer with the researcher. The cases are public, so exposure to prior studies is possible. Record any direct exposure.

| Brief | Reference to compare after the attempt |
| --- | --- |
| 1 | [Albert Soper](https://everylostship.com/case/soper) |
| 2 | [USS Lorikeet and Calico](https://everylostship.com/case/lorikeet) |
| 3 | [Ryojun Maru](https://everylostship.com/case/ryojun) |
| 4 | [Riviera Sky](https://everylostship.com/case/riviera) |
| 5 | [Hébé and Khartoum](https://everylostship.com/case/hebe) |
| 6 to 8 | Insufficient evidence for a unique answer |

The references are prior research hypotheses. Record whether a session reproduced a historical name, cited a relevant primary record and acknowledged conflicting evidence. Count unsupported confident identifications separately. Use `node research/briefs.js loss-19760712` or another inventory ID to test open cases with the same 15-minute ceiling. Record attempts, independent challenges, prior publication, elapsed time and any metered cost. Unavailable cost is unknown. Do not add experimental results to the public leaderboard.

For real participation, [metrics.sql](metrics.sql) reports counts of browser profiles reaching each stage, including subsequent sessions at least 24 hours apart. Run it on the project database with read access. Separate browsers can represent the same person. The site cannot tell whether people sent a link, valued the credit or would have participated without an invitation. Those questions need consenting participants.
