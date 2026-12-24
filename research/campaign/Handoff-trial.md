# Can another reader use a checked link?

**Two readers found one dated account, and both used the same article.** On this small, selected set, passing the article to a new researcher did not increase the number of supported answers. It still makes an otherwise unquotable document available to other people.

## Filing a reference

A volunteer researching a single catalog record can supply the required assignment and stamp plus a public URL and `section: "reference"`. This consumes the assignment just like the other options. Prefer an unbroken quotation if one exists. A separate occurrence reader remains available for eligible inquiries. UI readers can choose **A document to check**.

The server opens the page through the normal publisher checks or a consented Parallel retrieval and runs [a separate test](../../worker/campaign-prose.js) on paragraphs. It must find a name, the catalog year and a casualty term in one bounded block. No client interpretation, title, document body, claim, proposed year, area, contributor points or publisher reservation. The fingerprint identifies the normalized block at retrieval time. It cannot establish identity, qualify as a second citation family or reproduce an unavailable page. This does not attempt to certify arbitrary websites. Treat all external links and their contents as untrusted.

- On failure, only the private notebook records an unmatched result. Private work, excluded entries, duplicates and explicit blind retrievals do not expose the referral.
- For a verified public contributor, the next available researcher can receive `job = follow`, `progress.followUp.url` and a revision. Each question shows the latest open lead. A later shared outcome retires this prompt. Private searches do not affect it. If a public quotation for the document appears, the specific referral ends. A checked reading sends the assignment to an independent reader.
- The receipt for a reference has no event or claims. A quotation has its own document-level duplicate check, so an early lead cannot block a reader from checking the same document. Two such contributions still count as one document on the page. Publishing or withdrawing either affects the public brief, referral, credit and activity together. A local copy already read cannot be recalled.

These transitions, plus duplicate delivery, changing visibility, third-party content, private failures and eligibility changes, run in [HTTP integration tests](../../tests/campaign-references.test.js).

## Real reader pilot

We reopened the volunteered URLs from the [informed water group](Waters-trial.md). First we replayed retrieved paragraphs on the 33 submitted URLs. Seven survived the pilot lookup reader. Those seven links were submitted as references to an actual Worker handler with live server retrieval, then checked for a receipt, handoff and zero awards. Each question used its own local database and test users. This selection was deliberately based on mentioning the subject, so the pilot cannot estimate precision on raw searches.

For each link, two fresh agent sessions researched the vessel with Parallel Advanced. One could open the exact URL as a search lead. The other received an independent assignment without the URL or catalog hints. The informed reader went first, with no contents shared through the blind assignment. Parallel results and local extracts could repeat. Both sessions could use two searches and two extracts. The app fetched filed documents separately and checked playback of each submission. Agent tools could only search, open a public result or the handoff, and file into the temporary test service. No account or authorization fields reached the readers.

| Final filing | Informed | Independent |
| --- | ---: | ---: |
| Cannot quote | 4 | 5 |
| Could not reproduce requested text | 1 | 0 |
| Words found, no typed reading | 1 | 1 |
| Dated reading, no vote | 1 | 1 |
| Reading counted | 0 | 0 |

All seven URLs reopened as reference links with no vote. The 14 new sessions ran 19 fresh Advanced searches. There were 24 extract actions, including 16 local responses, and 12 server-side retrievals for seven links and five quoted submissions. Both arms located the same two quotable documents on the same cases. The only dated reading came from [the Welsh collection](https://www.peoplescollection.wales/items/7825). Both readers found that exhibit. Repeating it does not increase support. Neither arm produced points. Precision of promoted claims is undefined.

We tightened the paragraph filter during this development pilot, rejecting some port and route contexts. **Six** of these seven links survive the current reader in a local replay. The Solano link from the case that yielded two passages no longer passes. We retain the original seven in the [results](relay-pilot.json). Do not use the replay as a new holdout. The links and paragraph test are both plausible sources of noise. The next test needs to start from an unselected set of assignments.

## Recheck

Run `node --test tests/campaign-references.test.js` and `node research/campaign/relay-score.mjs`. The small receipts use the original water-row index and SHA-256 of the exact URL. The columns `open` and `blind` identify each reading condition. `retrieved` means the reader opened its own submitted URL. `frozen` denotes current replay eligibility. These records exclude snippets, page bodies, personal identities, dates of birth, provider IDs, private notebooks and sensitive locations. The live articles and search rankings may change.

