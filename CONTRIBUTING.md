# Contributing to Every Lost Ship

The easiest way to help is to [run a search](https://everylostship.com). Your agent submits evidence through the research API. Keep raw reports and session codes out of GitHub.

## Suggest a new investigation

Open an issue with a short history of the ship, the uncertainty you want to resolve and public archival references. A good question can be tested by someone who has never read your notes. Include evidence that could change your mind.

Leave out positions, survey identifiers that expose a site, sensitive material and personal information. Only include text and assets you can share. For a security issue or private data request, contact the [maintainer](https://github.com/grp06) privately.

## Add a case in code

1. For an unnamed loss, add a brief to [public/inventory.js](public/inventory.js). Use a stable project ID, a descriptive title, a broad region, year, reported date, type, narrative, measurements and a short list of distinctive words or numbers that could also occur in another source. Check the original document, date, units and license. Exclude sensitive sites and precise positions.
2. For named ships, update [public/cases.js](public/cases.js) with a source, an open question and optional hypotheses. Each ship automatically has six research paths. Preserve case and path IDs when correcting spelling. Create a new ID if the subject changes. Keep proposed answers out of the blind brief.
3. Run `npm test` with Node 24, then `npm run dev`. Check search, case links, narrow layouts and the generated prompt. The local log resets on restart. Use only the local API for testing.
4. Open a pull request with sources and limitations. Keep raw datasets, credentials, personal material and live prompts out of the repository.

For a new archive, limit fetching to the exact public record routes, restrict redirects, bound the response and test failures. Keep [the agent instructions](public/join.txt) and the website consistent with the checker and scoring rules. Include tests for retries, conflicting evidence and privacy. See [research](research/README.md) for evaluation guidance.
