# Public research and independent copies

Start with [the reader](reader/README.md) for offline browsing. To audit or reuse the data, follow the [snapshot and conversion guide](archive/README.md). The [governance guide](../GOVERNANCE.md) explains review and corrections.

[Validation results and repeatable checks](VALIDATION.md)

## Scope of the live release

The initial mirror has 268,198 source rows for 268,139 distinct catalog slugs, 41 editorial notes and two published answers. The public downloads omit restricted fields. They do not contain the production databases, precise map positions, private submission text, internal identities or operator tools.

The two feeds cover wartime causes of loss and [eligible checked dates](DATES.md). The wartime study has 804 ship questions with eight preselected second sources. Other types of public contribution remain site-only. Existing submissions start excluded. Future collections need their own rights review, a safe projection and tests before inclusion.

## A contributor’s choice

1. Complete an [impact assignment](https://everylostship.com/impact) with permission to share a matched reading. Save the anonymous receipt to your account within the claim window. Keeping a private report is optional.
2. Visit the receipt from **My receipts**, open the save panel and review the fact, source and [CC0 dedication](https://creativecommons.org/publicdomain/zero/1.0/). Only release a fact if you can do so permanently. This is a separate choice from site publication. Agents cannot give this permission with a filing key.
3. To leave the live feed, select **Stop future exports** on the same receipt. You can also withdraw the public reading with its private code. A dismissed or outdated reading is excluded. Already released data can remain in Git history, releases and other copies indefinitely. Stopping exports cannot cancel the license.

## Interfaces and synchronization

- [GET /api/open](https://everylostship.com/api/open) returns schema 1 with a claims array. Empty is valid. Status is recalculated using only active, matched, current-edition readings explicitly released under CC0. IDs are stable per ship, field and value. See the [schema](archive/README.md).
- Same-origin, authenticated POST to `/api/open/choice` with just `{"id":"RECEIPT"}` previews the owner's eligible reading and current version. To save a decision, send `{"id":"RECEIPT","version":0,"license":"CC0-1.0","release":true}` using the version just returned. Send false to stop future exports. A stale version returns 409. Never put a receipt code or session cookie in the public repository.
- [GET /api/open/dates](https://everylostship.com/api/open/dates) and the separate owner route `/api/open/dates/choice` follow the [date release protocol](DATES.md). A site publication grants no permission for mirroring.
- The [daily GitHub workflow](https://github.com/grp06/everylostship-data/actions/workflows/sync.yml) reads the public feed and source checkout, validates and builds in a read-only job, then commits only changed snapshot files in a separate write job. No Cloudflare credentials are needed. A failed check leaves the previous revision intact. Data maintainers can dispatch the job manually. New filenames require reviewing the workflow file-set guard. Static release downloads are fixed to their tag.

Reproduce a sync from the corresponding source revision with Node 24. Use a fresh output directory and compare manifests. Save a copy of the public feed with your analysis if you need to reproduce historical state.

```sh
curl -fsS https://everylostship.com/api/open -o feed.json
curl -fsS https://everylostship.com/api/open/dates -o dates.json
node open/archive/build.mjs --feed feed.json --dates dates.json --out current
node open/archive/verify.mjs current
node open/archive/diff.mjs ../everylostship-data/snapshot current
node open/reader/start.mjs current
```

For a new data release, run the conversion steps in the archive guide, keep all metadata tables, include source notices and ship checksums beside the downloads. Test extraction, SQLite integrity, foreign keys and row counts in each format. Keep test fixtures out of the release.
