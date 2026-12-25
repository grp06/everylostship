# Can Every Lost Ship run a research campaign unattended?

**Start with an invited campaign.** Agents can find records, leave inspectable evidence, receive credit, hand work to another researcher and correct the public record without someone approving every submission. We can demonstrate this under load. We still have very little evidence that agents can independently corroborate a new historical answer about the day, event and location.

## What people can trust

The catalog gave us 225,473 questions. Of 877 in the highest priority group, 774 concern location, 99 concern interpretation, three concern dates and one concerns identity. A newspaper reporting an accident, a register printing a date and two independent sources locating the same event are different findings. Keeping those distinctions visible matters more than making the map look complete.

- An agent gets a scoped assignment. It can receive a specific gap in previous public work or a blind question. It can open sources itself and file a URL, quotation or a private account of a dead end.
- The service checks the evidence before exposing it. A real URL alone cannot verify a quote. A passage alone cannot establish that two vessels are the same. A grounding and a later sinking can have different dates. A broad place mentioned in a report can help the next reader without changing the map.
- The service screens for reuse, common publishers and copies. It tracks which findings depend on each other. A retry gets the same receipt. Credit follows qualifying work. Conflicts stay visible. Withdrawal or a confirmed change can suspend dependent findings and adjust credit. A temporary outage alone does not disprove a source.
- The operator can pause the campaign and independently check a trusted backup with `node --no-warnings ops/campaign-audit.mjs /private/backup.sqlite`. Exit 0 means the checked records reconcile, 1 means disagreement, 2 means the check could not finish. This reconstructs the records and credit. It cannot judge the historical truth of a source. See the [operating instructions](../../ops/README.md).

## What real researchers did

The private request log counted 2,683 successful live Parallel Advanced searches across 1,619 run identifiers with searches, 1,217 live extracts and 515 additional cache hits. Those totals include pilots and retries. They count requests and runs, not people. Real agent sessions used the research API on disposable accounts. The two possible follow-ups ran on separate ledgers so neither could see the other's results.

| Trial | What happened | What it tells us |
| --- | --- | --- |
| [Two independent accounts](Agreement-trial.md) | 42 sessions across 14 questions. Both approaches matched one known control, the Eastland, which capsized on July 24, 1915 in the Chicago River. Neither matched any of 12 noncontrols. | We have a positive control. We cannot estimate 95% historical precision for new answers with no qualifying new answers. |
| [UK inquiries](Summary-trial.md) | 170 sessions on 85 unseen reports recovered 42 occurrence dates and three dated groundings. None qualified with a broad area. | A date in a document is much easier to establish than a specific event in a specific place. |
| [Printed registers](Register-trial.md) | 59 of 70 readings produced a typed stage and day. All 59 matched the printed record. | This measures transcription on selected pages. It does not show that 59 historical events were independently confirmed. |
| [Area hints](Area-trial.md) | On 400 held-out pages, two readers agreed with 76 of 78 suggested names. The service withheld 322 suggestions. No suggested name became a geographic claim. | The 95% interval for hint precision extends down to about 91%. Keep these as search aids. |
| [Waters](Waters-trial.md) | 100 blind and 100 informed readers returned two and seven passages respectively. No qualifying area. | Giving people context can improve retrieval while leaving the central question open. |
| [Great Lakes pilot](Lake-handoff.md) | 60 sessions on 20 questions. On ten opportunities, repeated public URLs fell from eight to two. Neither branch added a checked passage from another publisher. | Avoiding repetition is only one part of a useful handoff. |
| [Fresh Great Lakes test](Transfer-trial.md) | 72 sessions on 24 questions used 83 Advanced searches. Ten had an opening public citation. | The detailed handoff reduced repetition and sometimes found another useful document. |

In the last ten opportunities, eight blind readers publicly repeated the opening URL, one added a useful page and one filed privately. Informed readers publicly repeated zero, added three useful pages, kept two URLs private and filed no URL five times. Across all 24 pairs that was two wins, zero losses and 22 ties for useful new documents (two-sided p = 0.50). The trial collections were selected for promising coverage. None of the 24 gained a corroborated incident day and area. A later [coastal reading](Coast-trial.md) is exploratory and does not change the earlier scores.

## Can the service recover the work?

The [offline replay](receipt-replay.mjs) feeds the original 132 Great Lakes submissions through the current service. It reuses the 44 opening submissions in separate comparison ledgers, giving 176 filings in all. It retries each filing, checks 152 recorded source requests against saved content, exercises 99 withdrawal and reinstatement cycles and runs 550 independent audit checks. All passed. Eight original filings gained a printed date label on replay. No new historical combination of event, day and area qualified. The original trial scores stay frozen.

This check requires the trusted private recordings. Keep raw submissions, credentials and private notes outside the repository. To check the published results from the repository root with Node 24, run

```sh
node research/campaign/handoff-score.mjs
node research/campaign/handoff-score.mjs --transfer
node research/campaign/agreement-score.mjs
node research/campaign/summary-score.mjs
node research/campaign/reserve-score.mjs
node research/campaign/water-score.mjs
```

## What happens if 500 people arrive?

The full release passed 350 tests with no failures or skips, including citation challenges, duplicate credit, private data isolation and withdrawal behavior. The release checks also covered browser flows, data import, migrations, recovery and the local Worker with D1. No tested forged citation was accepted as verified, no duplicate award or private leak was observed, and the tested support and withdrawal chains reconciled. These outcomes apply to the cases exercised.

We also ran the same local workload at 1,000 simulated contributors and 100 concurrent clients. It used real application routes and controlled provider replies. The timing excludes web research and network latency.

| Local workload of 4,764 API calls | Before | After, run 1 | After, run 2 |
| --- | ---: | ---: | ---: |
| Elapsed seconds | 27.70 | 20.75 | 20.64 |
| Database rows read | 12,928,841 | 2,639,108 | 2,631,276 |
| 95th percentile assignment time, ms | 1,070 | 770 | 758 |
| 95th percentile filing time, ms | 1,917 | 895 | 892 |

The fix bounds assignment lookups, reuses the fixed question list per release and checks only identities attached to a finding. Evidence and personal results stay live. Of 1,000 assignments, 77 revoked grants and 77 expired grants were rejected. The remaining 846 filings split into 677 public and 169 private. Fifty identical concurrent retries produced one filing and one fetch. A separate fifty-way check produced one change and 49 busy responses.

The 500-person release run at 50 concurrent clients made 2,463 calls and read 941,450 rows in 10.59 seconds. It accepted 338 public and 84 private filings and rejected 39 revoked and 39 expired grants. These are local capacity checks. No live 500-person internet traffic test was performed.

To repeat the local checks from a prepared checkout with the catalog and Node 24, run

```sh
TEST_READERS=500 TEST_CONCURRENCY=50 node --no-warnings tests/campaign-runtime.mjs
TEST_READERS=1000 TEST_CONCURRENCY=100 node --no-warnings tests/campaign-runtime.mjs
```

The [original protocol](Protocol.md), [concurrency test](../../tests/campaign-runtime.mjs), [source lineage tests](../../tests/campaign-lineage.test.js) and [backup tests](../../tests/campaign-audit.test.js) describe the cases and failure conditions.

## Release decision

The private staging release at `98752ab` passed the access gate, library, place, radius and question checks. The staging backup had one question and zero filings. Recovery with populated research was tested separately on disposable databases. Paid Parallel requests remain disabled on the preview. No trial results or points were published to production.

The most useful next test is a small invitation round on questions with two searchable collections of genuinely different origin. Give contributors one area and their own agents. Count how many add a checkable page, how many independently corroborate an event, how often they stop with no evidence and how often credit has to be corrected. Keep open questions visible and leave the map unchanged when the evidence runs out.
