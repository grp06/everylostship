# Three dated groundings, many dates without an event

For 85 held-out UK reports there were **42 reproducible occurrence readings, three dated groundings and no typed areas**. All three groundings had the same day and stage in a masked reading, the printed report and a separate Advanced search of the original publication. No outside publisher met that test. We found no qualifying second account for any of the three.

## What went into the check

The [selection](summary-draw.mjs) and [protocol](Summary-protocol.md) were committed at `110c7f2`. We fixed the reader in `e47d85e` before transfer. The 12 development records produced four stages and six dated readings including those stages. The earlier 87 indexed cases gained one collision on replay in development. Neither the original 59 comparison nor the later 18 gained a stage. Keep those readings out of the 85.

This is a transfer test of a pinned report adapter. These civilian reports are deliberately unlinked to our catalog. It cannot create an account, event, citation or points for a new ship. The selection assumes a name from a simple headline, and there are 78 distinct normalized subjects in 85 editions. The test overrepresents one class of event. All intervals below are descriptive Wilson 95% intervals at the report level. Reports from one publication and repeated subjects can be dependent.

Two fresh retrieval sessions per subject ran in separate tool-limited contexts. They could open only public search hits. They got a vessel and year, no selected story, day, stage, summary, claim, result page, response from the other arm or catalog answer. They saw at most two searches and two additional retrievals per session. We also fetched the agency's content and the rendered page separately. The [older work](Inquiry-trial.md) had ten development and 77 comparison records.

| On the 85 new reports | Find a public inquiry | Seek a different publisher |
| --- | ---: | ---: |
| Parallel Advanced searches, all live | 87 | 146 |
| Article opens, live plus local reuses | 87 + 4 | 56 + 2 |
| Readers choosing an opened publication | 82 | 29 |
| Readers who declined | 3 | 56 |
| Distinct selected links | 79 | 29 |
| Extracted event labels | 88 | 31 |
| Continuous normalized quotations in the cited extraction | 88 | 30 |
| Including name and complete printed date | 48 | 10 |
| Supported day for the same emitted stage | 3 | 0 |

The inquiry search returned 46 government pages, 35 government files and one other publication. Of the 46 pages, 45 used the exact pinned URL. Different formats count as one agency. Among the other 85 sessions, 29 landed beyond the UK government domain. This is a necessary screening step here. Another publisher could still quote the same report. One label in this arm agreed with the proposed stage and day but the words were not continuous in the extraction and missed the event word. Do not accept it.

## Check the actual sentence

- The direct field and public page agreed in 85 of 85. Only the printed occurrence, title, report, subject, summary, publication identity and calendar checks together could support a dated reading. There were 37 cases where the adapter would not link and six index-only matches. The 42 accepted dates reproduced in the rendered summary and had a second search label for the day. Coverage was 42/85 (39.04% to 59.83%). Reproduction was 42/42 (91.62% to 100%). Reproducing a field says nothing about a later loss.
- Of 48 safe opening lines with a masked subject, 46 returned a usable response. Two formatting errors, eight abstentions and 37 unavailable passages remain in the denominator. The reader marked 38 strong dated events. All 38 days matched the occurrence field. The reader did not see the heading, navigation details, search answer or machine result. A shared date and masked clause do not establish that the selected ship and verb belong together.
- Three groundings on three different subjects had an exact first sentence in the rendered page, a complete calendar date, named event and agreement with both independent readers of the same account. One search opened the target page and two opened government PDFs. All three passages also appeared in the target report’s own opening paragraph. Only one of the two PDF paths still matches a current attachment path. Do not treat the other PDF as a pinned edition. Coverage was 3/85 (1.21% to 9.87%). Among emitted stages the agreement interval was 43.85% to 100%. No other publisher met the separate check, 0/3 (0% to 56.15%). These intervals are too wide for a claim of high accuracy. There is no geographic precision estimate.
- The other 39 occurrence readings still need the event to be attached. In 32 of them a strong masked day agreed with the printed day and a public reader supplied a reproducible fragment with the subject, day and an incident word. This exploratory count is useful for finding missing constructions. The word may name a different event. It is no reason to count those 32 as correct event labels.

## Replay boundaries

Run `node --no-warnings research/campaign/summary-score.mjs` to validate the [opaque measurements](summary-results.json), order and scoring. Results are flags, group numbers, narrow event codes, commitments, counts and intervals only. Both host and quote checks are screening devices. They cannot prove that a document is independent, that a vessel's identity is correct or that an event historically occurred.

A local operator with the pinned index and private test folder can run the same command with `--replay /private/folder` against the worker in `e47d85e`. It checks session boundaries, search and extract receipts, normalized exact citations on opened URLs, masked card digests, both publisher representations and the fixed reader, then compares the complete aggregate to this run. No HTTP or spending in replay. Document bodies and the opaque token to URL association stay private. Future grammar changes need a new transfer set.
