# All the submitted links opened. No reading followed.

In the [frozen comparison](Pacific-protocol.md), **zero of 36** North Pacific cases yielded a public citation, event day, region or independent vote. Same-day, same-stage support in two accounts was 0/36. With zero automatic answers there is no estimate of their precision. Even the opportunity to test a second publisher after a successful first reading was absent. Keep these cases in the denominator.

## What the volunteers found

The test included 36 separate reference sessions and 108 live volunteer assignments. They ran in separate, tool-limited sessions with two searches and two page opens at most per session. Each application received an actual Worker assignment, used Parallel Advanced and filed to the Worker in a local database. Nobody saw other people's private submissions. Parallel handled 279 Advanced searches and 39 new article opens for the agents. Another 74 page requests reused exact private request matches. The application workers checked their filings separately. Verification on the server made 13 separate provider reads and two direct reads. There was no production traffic or recognition.

| Out of 36 | First blind reader | Fresh blind reader | Informed retry |
| --- | ---: | ---: | ---: |
| Search requests | 70 | 70 | 68 |
| Filed a URL to be checked | 4 | 3 | 6 |
| Server reopened and found a general text match | 1 | 0 | 5 |
| Published citations | 0 | 0 | 0 |
| Counted readings | 0 | 0 | 0 |

All 13 links were proposed as references. They covered eight different questions and eight distinct pages. The checks made 15 successful HTTP requests. Seven submissions did not pass even the ordinary article check. Six met a general text condition on five questions. All six came from the regional annual, where only the dated editorial opening may qualify. None passed that more specific check. A general text match can be a discussion, a similar name or the rest of the story. Reopening a URL proves very little by itself.

The six entries included one with more than one occurrence of the candidate’s name and two with more than one emphasized subject. Other entries mentioned somebody else before the vessel. Other ships may be nearby in a narrative. The special reader does not treat these as checked leads. The generic replay is diagnostic only. It does not override the stored outcome.

Ninety-five sessions shared bounded search outcomes, including 71 reports of no record, 20 attempts where a usable quotation could not be filed and four unclear outcomes. Eleven unsuccessful filing attempts were corrected during the session. Each session filed one final outcome, repeated the same filing and exercised the withdrawal path. Public outcomes changed the public revision, disappeared on withdrawal and returned on restoration. Hidden submissions never entered the public source list. No credit, reading, disputed field, stage or joint support survived the checks. The no-credit result does **not** test retries on a valuable claim.

## What changed for the next person

The first outcome was replayed in the informed person's separate database from the same receipt. That person saw progress on all 36 questions. They received a different lane on 32. Twelve got a pinned inventory page pointer and one of those twelve submitted a source. There was no published citation to pass on. No exclusions or source handoffs were triggered.

On three of the 36 questions the two blind volunteers filed the same document. The opening reader and informed retry shared one document. They opened documents from different publisher families on one pair. Independent support was zero. The suggestion of a different archive, progress and assigned lane travel together here. This trial cannot identify which change led to a new page.

I found a delivery problem in this trial client. It sent the volunteer the method, filing options, progress, next action, publisher exclusions and current inventory pointer where available. It did not forward the whole instruction list containing a regional annual suggestion, the catalog, all other optional links or all alternatives. The live assignment offered a year and name of a publication as prose only. This is a test of that actual client, **not a test of opening a supplied annual**. A year heading in any such list is not incident evidence.

## Can we check the answers against a different reader?

The separate research arm began with no publisher or printed day. Three of 36 filed an opened account. They offered five event labels including three complete dates. All three dates matched the catalog day, but none of the proposed event passages reproduced the same name, day and supporting words together under the strict contiguous test. Only one excerpt was found contiguously in the retrieved text. Only one had its proposed complete day independently parseable in the supplied words. These two tests passed on different statements. These are failures of reproducibility and sometimes unavailable text, not proof of error or an estimate of historical accuracy. Never use the catalog to fill missing material.

## How to check

The app remained frozen at `929c723` for all filings. Use the [assignment draw](pacific.json) and [protocol](Pacific-protocol.md). With the documented local index run `node --no-warnings research/campaign/pacific.mjs --check`. Run `node --no-warnings research/campaign/pacific-score.mjs` to check all 36 assignments and recompute counts from the [redacted records](pacific-results.json). A custodian with the private archive can add `--replay /absolute/private/path` to bind the request journal, reader outcomes, documents, service logs, assessments, timing, revision changes and reposts back to the public file. The replay makes no network calls. Keep all private logs and prose outside the repository.

The main test was the search and filing process. Changes after opening these results, including an explicit source link, expanded retrieval or a revised template, would be development on these 36. Test those methods separately before attributing any improvement to them.
