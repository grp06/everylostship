# What longer expeditions changed

We tested three 10 km circles using real CLI readers with live web search and medium reasoning. The project ran in memory against the local catalog. Sharing was off. Nothing in the trial entered the public record.

## Matched five-minute windows

The legacy grant allowed one assignment in 15 minutes. The three initial runs ended after 97, 103 and 96 seconds. One finished normally. Two hit validation errors that stopped the original harness. It saved only three entries. To avoid crediting the new queue for a better filing routine, we replayed the exact same outputs through the corrected routine for the baseline below. No additional web search was allowed on replay.

Each cell gives **entries saved / source-linked entries / passages located independently**.

| Search circle | Legacy replay | Intensive |
|---|---:|---:|
| Safety Harbor, Florida | 2 / 2 / 2 | 5 / 4 / 2 |
| Apia, Samoa | 3 / 3 / 2 | 8 / 8 / 3 |
| Whitby, England | 2 / 2 / 0 | 5 / 5 / 4 |
| Total | 7 / 7 / 4 | 18 / 17 / 9 |

Three assignments closed on replay and six under Intensive. In all three Intensive windows a third search started too late to return before the cutoff. This informed the new time reserve. Across 15 available minutes per arm, located passages rose from 0.27 to 0.60 per minute. Across actual active time, they fell from about 0.81 to 0.61. Multiple quotes can point to the same URL. The strongest result is that the queue uses more of the available time. This small sequential pilot cannot establish higher productivity per active minute or per token. The prompt, context and queue changed together.

## Quality check

We separately fetched reviewed public HTTPS citations, without following redirects or working around access blocks. We extracted HTML text excluding scripts and styles, or PDF text where available. We compared lowercased, Unicode-decomposed sequences of ASCII letters and digits, collapsing punctuation and whitespace, and required the whole normalized passage to occur. An inaccessible URL, missing text or failed comparison earned no match. Some newspaper pages did not yield the quoted string. That can reflect OCR, access restrictions or a bad quote. We cannot tell which for every miss.

A passage match shows that the words were present. It does not validate vessel identity, the location of a loss or the reliability of the history. For example, a Dunedin account near Safety Harbor needs its own locality check. No trial entry was promoted as a verified discovery.

## Two independent readers

We next split work between ship registers and local reporting. A two-reader round in Safety Harbor took 49 seconds and saved four private entries. Two Whitby rounds took 113 seconds and saved eleven. Across these runs 13 entries linked a source and four passages matched. Usage was about 1.84 million reported input and output tokens including cached input. Shared URLs and redirected copies still require review. These were development runs with different time limits, additional archive access and a different prompt. They are not a controlled speed comparison.

A further two-reader Apia test closed two assignments in 166 seconds and saved ten linked entries, using roughly 1.50 million reported tokens including cached input. Zero passed our independent text check. Six were on unavailable hosts, two newspaper passages did not match the retrieved text, one URL redirected and one was outside the fetch rules. This is a reason to prioritize accessible originals and independent corroboration before scaling.

One reader could finish well before the other. We changed the runner to save each reader's results on arrival, cap each CLI pass, preserve time for filing and close only after the readers finish or time out. A fresh Safety Harbor run saved its first entry at 49 seconds, then finished at 50 seconds with three linked entries and one located passage. The terminal reported approximately 552,000 tokens including cached input. That passage also appeared in earlier Safety Harbor tests. It is not another discovery.

For the next comparison, hold the assignment, archive access, source checks and token budget fixed. Count unique vessels with independently supported local events, distinct original publications and rejected claims after review. Track those counts per active minute and per billed unit. Keep automatic sharing off in experimental runs.
