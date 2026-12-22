# When should another researcher step in?

Start with one reader and make the full result list available. Check that the answer covers every part of the brief. When a consequential claim still lacks evidence, send the next reader after a record that could change it. A question about what happened to the other ship deserves a separate search. Curiosity about the hour of an already documented return usually does not.

## Same evidence, three workflows

Twenty selected historical briefs covered dates, unnamed ships, namesakes, salvage and conflicting accounts. Each workflow got the same six web excerpts and any available archive pointers. Two reviewers scored each masked answer. To count as resolved both had to accept it. A single wrong vote counted as wrong.

| Workflow | Resolved | Partial | Wrong | Net | Reports | Answer words | Citations per final |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Solo | 15 | 5 | 0 | 15 | 20 | 1,304 | 4.85 |
| Three independent readers and an editor | 15 | 4 | 1 | 14 | 80 | 5,000 | 5.70 |
| Three sequential readers and an editor | 16 | 4 | 0 | 16 | 80 | 5,121 | 5.55 |

There were no abstentions. Excluding the pilot gives 14, 14 and 15 resolved out of 19. The three workflows agreed on resolution for 19 cases. The exact two-sided paired test gives p = 1 for each comparison. There is little evidence of an advantage for the sequential team.

[SS Mendi](https://plimsoll.southampton.gov.uk/SOTON_Documents/Plimsoll/21285a.pdf) was the exception. The independent team said the captain of Darro organized no rescue. One reviewer marked that partial and the other wrong, the only disagreement in 60 pairs of ratings. The sequential team attributed a narrower claim to a source. Both accepted that account. All three missed the emergency boat towing a raft, a detail outside the excerpts. Requiring that detail would erase the apparent win. The independent team's wrong answer was high confidence. So were all five partial solo answers.

| Contribution | Second reader | Third reader |
| --- | ---: | ---: |
| Added a material fact | 10 | 5 |
| Qualified an inference | 6 | 5 |
| Repeated earlier work | 4 | 10 |
| Corrected an error or regressed | 0 | 0 |
| Flagged as distinct underlying evidence, overlapping the rows above | 7 | 6 |

Researchers saw 120 distinct web URLs and 41 archive pointers across 14 briefs. Only the independent team cited the archive in final answers, on five cases. The original references and research packets share at least one URL on 17 cases. The key is an independently prepared reading, with substantial source overlap.

Repeated reader citations within cases numbered 0, 3 and 91 respectively, before team editing. Most repetition in a chain is inherited provenance. Unique web retrieval was fixed by design. Word counts cover answer text including intermediate reports and editors. Batch completion times for cases 2–20 were 80, 117 and 127 seconds from the last packet being ready to the last answer file for each workflow. Readers started in batches and editors shared waits for both teams. These timings include scheduling and exclude retrieval and judging. Token usage and charges were unavailable.

## Spending an extra search

With the four unresolved sequential cases, two fresh readers got the same original evidence and two additional excerpts each. One request concerned the whole story. The other sought a specific missing record.

| Missing fact | Broad | Targeted | Decisive evidence |
| --- | --- | --- | --- |
| Did Florida survive the collision with Republic? | Resolved | Resolved | Return to New York |
| Did Storstad survive the collision with Empress of Ireland? | Partial | Resolved | [Photograph catalog](https://commons.wikimedia.org/wiki/Category:Storstad_(ship,_1911)) showing the damaged bow in Montreal |
| What happened to the wooden Victoria? | Resolved | Resolved | [Sale for breaking](https://www.pdavis.nl/ShowShip.php?id=9) |
| Was the later Edinburgh a different ship? | Partial | Resolved | [Royal Navy decommissioning](https://www.gov.uk/government/news/last-type-42-warship-decommissions) |

Two wins, two ties and no losses give p = 0.5. These were selected gaps with an additional search budget.

A fresh agent screened all 20 solo reports without seeing grades. It requested six checks, including all five incomplete answers. Two new reviewers compared each revision and its original. They agreed with the initial grades on all six originals and accepted all six revisions. Carrying forward the other 14 gives **20 of 20 on the development cases**, using 20 screening decisions and six extra searches and readings. The rule was written after inspecting the initial failures.

## Testing the rule on fresh questions

Eight new briefs went through the frozen screen. All eight solo answers passed with six web excerpts. The screener stopped on all eight. This gave it no opportunity to detect a failure.

We repeated those briefs with fresh agents and only the first two excerpts plus the same archive cards. Only one first answer passed. The screener requested five checks. Reading results three and four brought the total to four. A new targeted search also reached four. Targeting recovered Olympic’s final disposition, while the original list recovered the earlier Oceanic’s fate. Both missed Nottingham’s return to service because a parliamentary forecast is insufficient. The sixth original result documents her [actual return](https://www.seaforces.org/marint/Royal-Navy/Destroyer/D-91-HMS-Nottingham.htm). Random assignment put the same reader on all five targeted searches.

The screen missed two cases. One reader cited a 1948 dismantling date for Eastland, at odds with [ShipScribe’s record of scrapping by March 1947](https://www.shipscribe.com/usnaux/IX3/IX029.html). Both reviewers marked it wrong even though the claim was attributed. For General Slocum one reviewer accepted an undated account of the barge sinking and the other wanted evidence distinguishing the final loss from an earlier sinking and refloating. That split counts as partial.

A second reader then checked every two-excerpt draft against all six already retrieved results. Both new judges accepted all eight revisions. When they rescored the drafts, one was resolved, six were partial and one was wrong. The reader caught the conflicting Eastland dates and dated the barge’s final loss to December 1911. This used eight extra readings and zero additional searches. A solo reader with all six results from the start also scored eight. That makes evidence coverage the first thing to fix.


## Applying this to Every Lost Ship

1. Start with the existing results and archive card. Ask which record supports each required fact. Compare precise dates and distinguish plans from events. Search the available material before requesting another web call.
2. For an unresolved case, keep the [existing handoff rules](../../HANDOFFS.md). Prefer explicit requests, respect blind tasks, and share only permitted evidence. Give the next reader one open question, a specific record to seek and the already used URLs. Have them look for evidence against the claim.
3. Stop if the brief is covered or the remaining uncertainty is itself the answer. Escalate contradictions that affect the outcome. Count changed claims and independent evidence separately from repeat citations. A pointer, a repeated account or a reviewer vote cannot verify a wreck.

These are selected questions, public source excerpts and agent judgments. This study did not measure volunteers, credit, retention or fully autonomous browsing. The real handoff service has visibility and source restrictions that this private research exercise did not simulate. No live accounts, submissions or production data were changed.

## Replay and use locally

From this directory with Python 3.10 or later, run the following commands. No network or credentials are needed.

```sh
python3 -B test_score.py
python3 -B score.py
python3 -B handoff.py review --case 25
python3 -B handoff.py screen --case 12
python3 -B handoff.py check --case 12
```

The first two validate the ledger and recompute scores. The helper prints private research prompts for a human or agent to use locally. For review, attach the cited material and any unread results. Examples 21–28 use the limited-evidence draft for this step. The archived example includes URLs only. Screen prints the original question and answer without grades, reference or future evidence. Check prints a new request from the recorded decision, or null for a stop. It omits the earlier answer to reduce anchoring. This last design choice has not been tested.

For a new public brief, omit --case and supply JSON on stdin with id, topic, question, sources (ID to URL) and solo (answer, refs, confidence, next). For check, add the screener's decision as screen. Validate proposed queries before use and never forward private observations. This utility does no fetching, posting or scheduling.

The [methods](methods.md) describe retrieval, masking, scoring and limitations. The [original ledger](cases.json) and [eight additional briefs](holdout.json) preserve role outputs, sources and reviews, including errors.
