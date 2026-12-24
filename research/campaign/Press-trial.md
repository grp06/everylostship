# A page number can help without producing evidence

The lookup test is about reproducibility and the retrieval test is about yield. All 562 priority A dated list records resolved to one name on the right day in their pinned HTML. Restrict pointers to questions with a matching public subject, edition and citation. Omit ten ambiguous records and one where the assignment's reference packet truncated the source. The API and the guided packet have 551 direct lookups with no coordinates or place descriptions. Of those, 391 have a controlled ship noun and a literal opening action, 245 have at least one newspaper reference, 271 also have a scan pointer, and 28 combine a newspaper reference with a different month or day in the return. These are research directions only.

## Newspaper pointers

Select questions by requiring a single matched pinned row, a recognized opening event and a news reference with an issue date and page. Exclude previous web assignments and the fixed and development samples. Sort the remaining 201 keys by the SHA-256 of `issue-handoff/1/` followed by the opportunity ID. Freeze the [first 12 pairs and 40 transfer questions](press.json) before inspecting the pilot results. Give one reader the vessel, year and public research advice. Give another the same task with the regular list and register pointers. Use independent sessions on separate test databases, no shared logs and no answer checking during search. Allow up to three Parallel advanced searches and two extracts each. Score opened external evidence, accepted filings, deduplicated readings and explicit no-findings separately. Report failures, including inability to get the paper. Both groups may find the same material. No footnote, list row, search extract, earlier search or newspaper issue date can establish an incident by itself.

## Results

In each of two groups, twelve readers each took one of the same twelve questions. We used fresh sessions on the real API and isolated databases per client invocation. The agents sent **69 fresh Parallel advanced searches** and 36 extract requests, including 15 duplicate requests answered from the private cache. Each tool call used the same adapter and caps. We kept the original twelve pairs.

| Outcome | Vessel and year | With pointers |
| --- | ---: | ---: |
| Advanced searches | 35 | 34 |
| Extract requests including cache hits | 17 | 19 |
| Explicit no record | 2 | 5 |
| Could not supply a qualifying passage | 10 | 6 |
| OCR problem | 0 | 1 |
| External citation filed, server checked, or awarded | 0 | 0 |
| Completion, duplicate delivery, withdrawal and restore exercises | 12 | 12 |

Eleven of 12 readers in each group got at least one extract back. Across the 35 successful opens, readers found maritime and local history collections, libraries, archive records and scans. Both arms could see the same underlying work through separate searches. The web often lacks readable contemporary shipping reports for these ships. A search result can mix the ship, date, rescue and an unrelated ship. The newspaper pages themselves often require subscriptions. Each run reported a concrete coverage code and received zero points. These codes expire as research leads. They cannot imply that nothing happened. They cannot be used as negative facts, independent accounts or a basis for publishing a location.

Neither group got a qualifying source. This small test gives us no reason to scale web-only discovery on the strength of the pointers. Retain the human lookup utility and try structured records and stage-specific questions. Keep the rest of the selection separate for a future comparison. The pinned pages use [Wikipedia contributor attribution and CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Every lookup links the exact edition, page history and licence. The row digest covers the serialized row in the pinned HTML. Table row counting includes the column-heading row. No news text, vendor URL or table prose is in the export.

Run `python3 -B research/campaign/news.py LIST_CACHE` with the original [pinned list cache](../geography/README.md) and document index. Compare the checked-in [pointers](../../worker/campaign-news.json) and run `node --no-warnings --test tests/campaign-news.test.js` to check every one against its assignment. The issue selector requires agreement between printed and structured metadata on publication date, newspaper and page. The first three cited issues within sixty days of the heading are retained. A newspaper reference can be wrong. Inspect the printed article and its subject before relying on it.
