# Three searches for the same history

Each of 14 selected questions went to three fresh real research sessions. All 42 used Parallel Advanced through a restricted broker. A looked for an institution. B looked separately for a different account without seeing A. R got the actual follow-up after A on a separate copy of the ledger. A and its evidence are shared by both comparisons.

The [design](Agreement-protocol.md) and [question order](agreement.json) were frozen at `b90b459`. The first two questions are controls. These are familiar historical casualties, selected to make a hit more likely. No publication or award reached the live project.

| Result across 14 questions | A and B, blind | A and R, follow-up |
| --- | ---: | ---: |
| Exact same URL | 4 | 0 |
| Wording overlap screen | 6 | 2 |
| Eligible joint day, stage and area | 1 | 1 |
| Of those, outside the controls | 0 | 0 |

The one positive in both branches was the **same control**. The National Archives, Britannica and Newberry all put Eastland's capsizing on July 24, 1915 in the Chicago River. Both arms reproduced this result. Both include the same Archives receipt. The cases were chosen, the searches happened at different times, and the overlap screen is only a diagnostic. This is promising evidence for suggesting different publishers. It does not measure a causal effect on discovery.

## Follow the attempts through the whole system

- 47 live searches. Of 53 requested opens, 38 were live extracts and 15 used exact request cache hits. No search response came from this test cache. For validation the server made another 34 provider requests and received ten direct web responses, plus two transport failures. The direct count includes redirects. An HTTP response need not be a newly crawled document.
- All 42 filed a result. Ten retry attempts were needed. The original reader at `e98861d` found 24 passages and four typed readings. Ten did not match, three readers could not supply an exact passage and one reported a block. An unmatched citation is not a verified passage. A missed match does not prove a fabrication.
- Only the three Eastland readings contributed votes and credit. The fourth typed reading was a nonvoting lead. "Wrecked" can describe a particular stage. The single-passage reading of that case favored grounding. None of the 36 fresh filings contributed a vote. Three credited receipts exist across the two experimental ledgers combined. Do not add the two ledgers’ scores.
- Ten follow-ups had a publisher to avoid. Four inherited progress without a publisher exclusion. B and R were compared separately to A. There is no B plus R result for any question.
- The live harness used temporary grants, isolated test accounts and a real worker with a local database. Every result was retried. Private withdrawal and restoration were exercised on the visible filings. The context replay used both A+B and A+R, 56 filing steps in total. It used recorded server responses, without new searches. At `dda1e46` one missed citation became a located passage and one Parallel retrieval path switched to a direct open. There was no new vote. All three previously credited readings could be checked again. Three publisher comparisons reproduced the original, one was unavailable. Unavailability left support unchanged.

## Why different sites are insufficient

The blinded provenance check used 22 distinct URL and passage combinations and nine distinct nonidentical pairs with usable passages on both sides. It did not have the ledger decisions. Among singles it found 17 affirmed dates, 11 explicit broad areas, 20 editorial accounts and two copies. Five pairs printed a shared day. Just two pairs gave the same stage, day and water. Both were for Eastland. The single-passage check missed the area in two Eastland excerpts. Comparing the pair and reading the printed words found the river explicitly in both. We keep the single-passage misses in the data.

Seven pairs appeared separately written. Two had uncertain origins. **No pair established that its underlying historical accounts were independent.** Distinct institutions can read the same log. The site can report which accounts agree and flag some forms of reuse. This experiment cannot estimate historical precision or show that an agreement establishes a site.

## Reproduce

Run `node --no-warnings research/campaign/agreement-score.mjs` at the repository root. It recomputes the counts from [the redacted results](agreement-scores.json). Rows follow the pinned order. Fields list the types, not the submitted prose. Each credit is a binary ledger entry, not a point total. The labels for an individual and for a pair use different packets.

For a full comparison with the private study folder, append its absolute path and `replay-context`. The scorer verifies checksums of server response bodies, connects opens, filings, masked labels and the two replay branches, and compares with the public file. Keep grants, prompts, unredacted upstream material, article bodies and note text out of the public results. See [publisher rechecks](Checks.md) for suspension and restoration rules.
