# What happened on the day in the index?

The 59 comparison cases yielded **38 checked readings of a printed incident day**. They produced only **one supported date attached to a particular event**, the [grounding of Royal Iris of the Mersey](https://www.gov.uk/maib-reports/grounding-of-passenger-vessel-royal-iris-of-the-mersey). Treat those as separate results. An investigation into multiple ships, a rescue or a loss that took days to unfold cannot safely answer “when did this ship sink?” with its index date.

## What was frozen

The [selection and scoring rule](Protocol.md) and three reader hashes at `1f86a94` precede the transfer cases. The one-to-one institutional filter found 69 dated catalog subjects in scope. We used ten development cases, then all 59 reserved cases. Researchers had the vessel name and approximate year, with the UK investigation as the explicit search task. The filing researchers received no title, source URL, catalog day or previous findings. The server could see the candidate URL from the pinned library. This trial measures interpretation of unusually well indexed sources. It is a poor proxy for obscure nineteenth-century losses.

Each question had two live readers in separate sessions. The reference reader opened a source and recorded stage-specific dates in advance. A separate volunteer searched, opened a page and filed through an expiring assignment. Both used Parallel Advanced. We counted 119 successful Advanced searches across the 118 research assignments. Some opens reused the cache. The agents never had direct database access. All writes hit the real Worker API in disposable local test accounts, with the live public authority answering the system’s own verification request. The archive fallback later checked a second view of every report.

## First pass

| Observation | Questions |
| --- | ---: |
| Found and opened the pinned official page | 59 of 59 |
| Dated reading with title, incident index and printed paragraph | 38 of 59 |
| Linked report only, no typed claim or points | 9 of 59 |
| No accepted match or points | 12 of 59 |
| Any two-publisher corroboration within the experiment | 0 of 59 |
| Counted printed incident dates matching both rendered publication and other reader’s first event day | 38 of 38 |
| Distinct typed stage and full day compared to the same stage in the reference | 1 of 1 |
| Broad regions automatically supported by the inquiry reader | 0 of 59 |

One 2016 grounding also returned the year. It was the same ship, same day and same source as the dated stage. Twelve returns yielded no public citation. All 59 assignments passed identical-delivery, completion and withdrawal checks. The 47 public records also returned to the prior supporting state on republication. A link alone earned zero. A research reward for one qualified reading from the publisher signals useful work, never a new independent vote.

For the 38 calendar comparisons, six readers cited the very same link and 32 used the UK agency’s own PDF. Twenty reported more than one event. The dates are textually reproduced, **with no second publisher behind those 38 agreements**. Even interpreted narrowly as agreement on this kind of report, the two-sided Wilson interval has a 90.82% lower endpoint. For the one exact event/day match the corresponding lower endpoint is 20.65%. The transfer run cannot establish 95% historical precision. We also missed 20 cases where the reference contained a matching day.

There is one different calendar reading in the 59. [Shark’s discontinued investigation](https://www.gov.uk/maib-reports/sinking-of-long-liner-shark) describes a September foundering. The independent search landed on a [combined report](https://assets.publishing.service.gov.uk/media/547c6ff240f0b6024400005b/Shark_RoyalistCombinedReport.pdf) covering a January fire. The reference agent reported that fire. The service declined to count the discontinued report. This is an event selection problem. Two different days can both belong in the record.

For each case the [public readings](inquiry-readings.json) include the question ID, public URLs, SHA-256 values for the authority response and rendered page, independently proposed stage labels and days, first posted fields, and the volunteer’s search count. A fingerprint is a way to recognize a document, not a guarantee it will always remain available. No map cells were changed. The report metadata and investigation summaries contain public sector information from the UK Marine Accident Investigation Branch licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

## Checks

Use `node research/campaign/inquiries.mjs --check` against the pinned catalog, then `node research/campaign/inquiry-score.mjs`. The latter scores the fixed outcomes without the full index, third-party content or credentials. The optional private journal argument checks the known assignment, agent receipts, edited URL, fresh Content API bytes, cached bytes, title and summary, printed calendar day, fingerprints and credit against the first run. Verify new code with `--compare` to see changed outcomes as replay. Never re-label a replay as an unseen run.

## Transfer to later cases

I kept the original measurements and changed the stage reader on those earlier reports. The [later subset](inquiries-next.json) has 18 questions, including records with more than one report. The pinned reader requires a calendar in the opening sentence, the same day on the dedicated field and agreement on the type in the title. It can now distinguish a clock from a calendar prefix, handle a printed class or registration after the date and reject additional action in a combined clause. The place reader separately blocks route, rescue and onward travel context.

On replay of the original 59, one previously supported incident day was withheld. The reader dated seven named stages, up from one. Six agreed with the volunteer comparison on both stage and day. One official summary explicitly says the vessel grounded. The other agent returned only a general loss. By the prior scoring rule it fails the comparison. Two capsize cases use the existing worker key `capsizing` and the reference word `capsize`. Neither allows copying that date to the later sinking.

For the new run 18 field researchers and 18 independent reference researchers used 36 Parallel Advanced searches. The field researcher got no report URL, title or day. The seal on the reader preceded filing. The agents submitted 15 report links and three search outcomes. The API counted six occurrence days, kept two links without a counted claim, and declined seven. The uncounted set includes several different layouts or investigation types the reader does not handle. Search outcomes are shared in aggregate and also earn zero. The test adapter initially expected a public citation ID for three search outcomes. I corrected it to test the aggregated route and outcome, then replayed the identical private submissions through assignment, delivery, retry, withdrawal and restoration on a fresh database. These were software replays, with no extra search votes.

All six supported dates match a date in the printed introduction and the first event day given by the other reader. Three of those independent readings have more than one stage. Only **one of 18** got a separate full stage and day. It matched. All six references for the supported records resolve to the same publisher's material. Treat this as a narrow test of text reading. The lower 95% Wilson bound on that six of six agreement is 61%. The one of one stage comparison yields 21%. The total does not establish historical precision. Expanding directly to a new report type without checking the publication format would be premature.

Run `node research/campaign/inquiry-later.mjs --check` with the study index to verify selection and `node research/campaign/inquiry-score.mjs --later` for the [frozen outcomes](inquiry-followup.json). The second works offline. To verify the field journal include the private folder argument. The two trials use separate IDs, content hashes and result files. Search outcomes retain a public question identifier and reference link, with no volunteer excerpt, transcript or contact details.
