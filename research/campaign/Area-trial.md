# What the first incident clause can tell the next reader

If someone searches for a loss they may need a word like “North Sea” or “Cornwall” long before they have enough evidence to publish an area. The Worker gives them the opening event term, its preposition and one controlled water, region or country label. They can jump straight to the dated table and find the printed words. The clue has zero support, goes only into the lookup packet and the source list, and is absent in blind assignments.

Of the 562 name and day matches on pinned historical lists, [184](../../worker/campaign-areas.json) passed the initial test. The server filters uncertain catalog records and possible same-year namesakes and rechecks the document, exact dated row fingerprint, vocabulary, subject slug, heading, edition and revision before showing the clue. The list also supplied the catalog. Neither a footnote, an index column, a search term nor an independent transcription of the table can count as a second publisher. Do not map a country, coastline or nearby port as a wreck position.

## Blind historical reading

See [selection and scoring](Protocol.md). The frozen reader fingerprint for [area.py](area.py) is `edec7ca557a4977907e7fc12c452ea77d7d7a226e93898b25dd4d2064a11addd`. The program grammar and scoring rules were held fixed during the test. We opened the 28 additional [page snapshots](unseen-areas.json) only after fixing this reader. The 28 pages had 4,705 eligible records and 4,615 unique dated row matches with sections. The [published readings](row-readings.json) are from 100 isolated agent sessions, two panels of fifty reading ten masked rows per session, using the same underlying research client. This was a document-reading task with no web tool or geographic search. Neither group saw the answer or another group's guesses. They saw a truncated opening sentence, sometimes no usable words. Both saw the same controlled vocabulary including labels the program excludes. Subject, header and day were not supplied as separate fields. They could abstain or disagree. A reading identifies only what is reported in the passage.

| Opening clause question | Priority transfer | Outside earlier pages |
| --- | ---: | ---: |
| Fixed assignments | 100 | 400 |
| Readers agreed even when no hint was offered | 96 | 379 |
| No proposed search region | 68 | 322 |
| Search regions proposed | 32 | 78 |
| Both readers confirmed event term | 32 | 78 |
| Both confirmed event and same broad word | 31 | 76 |
| Strict agreement among proposals | 96.88% | 97.44% |
| 95% Wilson interval | 84.26 to 99.45% | 91.12 to 99.29% |
| Supported lookup / all assignments | 31.0% | 19.0% |
| Automatically promoted geographic claims | 0 | 0 |

A coastal state and its country can appear together. A model can reasonably prefer a province to a water. The preserved disagreements include US country versus Florida, British country versus the North Sea, and a Norwegian qualifier one reader left blank. All three fail the original term comparison. A regional clue can be safe enough for search even if the preferred granularity differs. It is inadequate as location evidence. A separate challenge also shows why phrases about towing still need scrutiny. Avoiding that language entirely should be scored as a new version before extending the grammar.

The intervals here describe row agreement under a simple binomial calculation. Shipwreck lists are clustered by page, both readers used the same research client and rows can come from related source traditions. The historical precision of a verified wreck location remains unmeasured. These numbers do not establish the 95% historical target. The second group is outside the earlier pages and priority population. It measures transfer to older English tables within the selected size bands. Do not scale these percentages to the whole world.

## Check it

Run `node --no-warnings research/campaign/area-score.mjs` to score the readings offline. Use `python3 -B research/campaign/test_area.py` for synthetic routes, ambiguity, coordinate suppression and placement. Run `node --test tests/campaign-news.test.js` with the pinned library for the full prompt, attribution and visibility tests. The second input to the scorer, if provided through a directory argument, verifies the private response files. To check all source pages using the original private cache run `python3 -B research/campaign/area.py CACHE` and `python3 -B research/campaign/area-check.py --folder CACHE`.

The [priority lookup](../../worker/campaign-news.json) and [transfer revision list](unseen-areas.json) point to the original titles, revisions and dated rows. Open `https://en.wikipedia.org/w/index.php?title=TITLE&oldid=REVISION#SECTION` for the matching public edition. See [source and licence](Press-trial.md) and [the original audit](../geography/Report.md). The redacted test material consists of table identifiers, restricted vocabulary and source digests. Original lists by Wikipedia contributors under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Keep document text out of the repository and never publish precise positions or sites.
