# Checking an edition

## Pre-release exercise

The pilot used live web research against public documents. The filing, owner, withdrawal and export steps ran on disposable ledgers. Synthetic accounts and pilot findings were excluded from the public release.

| Exercise | Result | Interpretation |
| --- | --- | --- |
| Eight wartime ships with a second source already selected | 16 independent reading assignments, eight pairs agreed | Good for testing the complete pipeline. These are curated cases with known answers. |
| Nine broader guest searches across four ships | Five leads, four unresolved, one successful automatic date after improvements | Most leads lacked an accessible, unambiguous, canonical passage. The system kept them private. |
| Isolated reader with the eight paired claims | Eight claims, 16 citations across 11 distinct URLs | A separate reader could search Saint Mirren and reach both document references. Following the originals needs internet access. |
| Initial public release | 268,198 rows, 268,139 unique slugs, 41 notes, two discoveries and zero contributed claims | Release is opt-in. No simulated contributions went into Git. |

In the wartime exercise the first release produced a single checked claim for each ship. A second release made it corroborated. Revoking one reading removed its citation and left the other active. One Saint Mirren locator required a page and spelled-out month in place of a numeric diary date and times. Agent guidance now recommends this format.

The broader test used Monitor, Bismarck, Arizona and Indianapolis. A dated historical-present account of Monitor worked after handling dotted ship prefixes and intransitive “sinks in”. A separate source without a canonical address was rejected. The checker still refuses to infer the casualty from a sentence where a ship sinks another vessel, or from a noun alone. Read the [publication rules](../worker/donate/PUBLISH.md).

These tests measure routing and source matching. They cannot establish an error rate for new claims, source independence in general or how many prospective contributions will qualify. Before adding a publisher, check blind positives and hard negatives including survivors, namesakes, reprints, negations, publication dates and multiple incidents. Inspect disputed cases and sample apparent agreements. Keep any uncertain extraction private.

## Repeatable checks

Use Node 24 from the project root with the application dependencies installed. Browser suites use Chrome and Playwright Core. The local D1 suite uses Wrangler’s runtime modules. Do not point test accounts or fixtures at production.

```sh
npm test
npm run test:d1
node tests/donate-d1.mjs
node tests/donate-ui.cjs
VERIFICATION_UI=1 node --test tests/verification.test.js
node --test tests/open*.test.js tests/donate-publish.test.js
```

The browser exercise signs in locally, claims a reading, checks the unticked consent box, reloads the receipt and stops future exports. D1 exercises concurrent opt-in, moderation, publication and withdrawal. Publisher responses in automated tests are deterministic fixtures. To repeat a live reading, use two independent researchers with no shared answer. Assign the list first, then the newly available second source. Read the documents, record failures and avoid sharing receipt codes. Use a fresh local database for every pilot. Repeat with an intentionally inconsistent date and verify that the mismatch never reaches the mirror.

[Build and compare snapshots](archive/README.md) with no feed, one consented source, both and after withdrawal. Check hashes and counts, then copy just the reader and a verified snapshot to an isolated directory. Query the ship, evidence ID and each source locator. Reject any output containing private reports, raw quotes from submissions, receipt or account identifiers.
