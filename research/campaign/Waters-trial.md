# What a search can recover without opening the catalog

## Frozen design

Use the [sample file](waters.json) chosen before the first reader. Take dated, pinned, single-row list matches for priority A. Remove previously allocated list and register comparisons. Sort the 358 remaining keys by SHA-256 of `incident-water/1/` followed by the catalog question key. The first hundred form this trial and the second hundred stay reserved. Run `node research/campaign/waters.mjs --check` to verify the order. There is no filter on the availability of a printed return, an area, an incident verb, a report or a publisher.

Ask an isolated reader to discover another historical account. Supply a catalog name and year. Require an opened source and a short supporting passage from outside the general lists. Ask about the stage of loss, its own clock and broad incident region. Distinguish routes, last sightings, ports of origin and later recoveries. Never request exact sites. Keep all questions in the denominator, including unknowns. A proposed answer is a candidate for a second look. Keep excerpts and searches private. No historical outcome on a search card enters the product.

## Search results

100 new research sessions completed 191 Parallel Advanced searches, 84 extract actions (77 network and seven cache hits) and 100 dispositions. The sources included court decisions, public agency reports, museums, maritime histories and period reporting. The two-search limit is a time control for the trial.

| Result | Questions |
| --- | ---: |
| No suitable independent passage reported | 80 |
| Opened source put forward | 20 |
| Self-rated high confidence | 3 |
| Self-rated medium confidence | 14 |
| Self-rated low confidence | 3 |

The name and year can send a reader to the wrong casualty. The first return on Copenhagen had a 1928 disappearance, while its catalog incident is a 1927 grounding. A ship can run aground, be abandoned and sink on different days. Archive paragraphs also use relative dates. Assessing the year or trusting the reader’s confidence would miss all of those distinctions.

## Separate measures

1. **Discovery.** Did an agent find something they considered usable? This measures research yield. A failed search cannot show that no other record exists.
2. **Reproducibility.** Does a privately retained extract from the cited URL actually contain the returned words? Normalize only spacing, punctuation, case and markup. Preserve original event order. Do not move a result to another subject to improve the count.
3. **Passage support.** Pass the submitted answer through the existing server sentence checker frozen at `41f0751`. Require the dated historical vessel and incident in the checked sentence, publisher eligibility and support for a broad exposure. Score only explicitly stated broad regions. Do not infer an incident area from the flag or the last port.
4. **Catalog as a lead.** Separately test whether a first incident clause in a revision-pinned table can expose a broad water, region or country through an exact linked name. This is a document lookup, never a second account, public site, vote, credit or a change to the position layer. Reserve the second hundred to check the code and measure abstention on unfamiliar rows.

### Passage replay

Of the first events returned for the 20 candidate documents, 14 included some form of proposed region, including guesses from context. Eighteen short texts matched the normalized retained extract at their own URL. Only seven first quotations named the assigned vessel, twelve included its catalog year and five had all of name, year, size limit and matching words. A name reproduced in a passage may still be a namesake, and in one case the phrase is a web list referring to several incidents. Of 36 passages overall, 32 matched by the same test. Across the 20 first readings only three URLs belonged to a recognized publisher family. The unmodified prose checker reproduced two passage leads and **no typed area readings** from these submissions. No votes, no ground truth precision estimate, no map changes.

Do not label the other passages fabricated. Parallel's extract can be partial, the author can use a different spelling, and several stage excerpts were fragments of a longer paragraph. For reproducibility the passage comparison folds accents, punctuation, case and spacing, then compares tokens in order within one result for the same URL. The Worker uses the stricter unaltered sentence check, which can abstain if the complete sentence cannot be recovered. A saved extract is a local replay input, not a second retrieval. The strict check did not contact the publishers during the replay.

Only three readers’ first event dates matched the catalog exactly. Seven first events had another complete date, one a different year and nine a date too coarse for a day comparison. These are prompts to compare stages and check the printed records, not seven corrections. Using outside link count, or points for filing a location of any kind, would reward false confidence here.


## Paired search with the dated list and archive

The second arm used fresh research sessions. The question key and two-search ceiling were identical. The task included the catalog day, craft and cause, any *earlier* scan, register and news suggestions, and guidance for taking a quotation with a subject. No new geographic hints, previous reader answers, placement, original report, credentials or answer key went to either arm. Both arms used the same Advanced search and Extract client with URL-only private caching for opens, so results of a previously opened article can recur. The agents decided what to look for and whether to return an account. The two arms ran in sequence. Differences estimate the effect of this entire package in one trial with a time and cache order effect. A changed yield cannot be credited to an isolated term.

| Questions | Name and year | More context |
| --- | ---: | ---: |
| Asked | 100 | 100 |
| No result returned | 80 | 67 |
| Candidate from an open document | 20 | 33 |
| First passage found in its own retrieved text using folded words | 18 | 33 |
| First passage with the ship, year, folded words and allowed length | 5 | 8 |
| First URL has a known source family | 3 | 6 |
| Worker prose gate recovered first passage on local replay | 2 | 7 |
| Worker supported a typed incident area from any reading | 0 | 0 |
| Fresh Advanced searches | 191 | 171 |
| Extracts over the network | 77 | 60 |
| Local extract hits | 7 | 35 |

Agents returned a public URL in both groups on 17 questions and the identical URL on 11. Sixteen questions gained a proposed account, three lost one and 64 returned neither. This is a useful improvement in navigation on this set. It did little for continuous quoted evidence. One of those first-passage matches passed the replay gate in both arms, six only with guidance and one only without. Large pages over the per-block cap, multiple accounts, changed subject, incomplete words, a rescue or a day not confirmed by its year can all prevent a reading. A date on an index row is particularly unsafe to copy into a passage.

The informed readers returned 52 event fragments. Every one matched its normalized retrieved text. Of the 33 first events, 15 named the subject, 18 mentioned its year and 21 carried a proposed region. Ten proposed dates were the same day as the catalog and twelve were a different complete day. Nine had a partial year match and two had no date. No wrong day was automatically endorsed. The informed brief got researchers to better pages while the more difficult check still routinely abstained.

### Reproducing the result

Run `node research/campaign/waters.mjs --check` and `node research/campaign/water-score.mjs` offline with a recent Node. That scores [redacted receipts](water-results.json), including failures. The paired probabilities printed by the script describe the returned trials only. It also accepts a private adapter directory for replay against the extracts from each reader's own session. The check applies the version in the current checkout and fails loudly if it changes the replay. Receipt SHA-256 `ca028611146928cfe9971e86736b2adff87b436294de360f621f5403bdc70534`. The reader's passage check compares strings from the private research receipt. The server uses a single dated assertion for typed fields and independently opened words for passage recognition. Eligibility in this measurement is only a publisher-family lookup, with no live receipt, user trust or database insertion implied. The check of documents is independent of any trust a reader expresses. We keep all excerpts, negatives, provider bodies and dialogue private.
