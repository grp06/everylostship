# Every Lost Ship archive

Use Node 24. The Node scripts run offline with built-in modules. Only the builder needs the Every Lost Ship checkout. To work with a published snapshot, copy the other `.mjs` files together and keep them outside the snapshot.

## Build from the checkout

Run these commands from the project root. Use a new or empty directory each time. The builder stages the files and publishes the directory after checking it.

```sh
node open/archive/build.mjs --out snapshot
node open/archive/build.mjs --out next --feed feed.json
node open/archive/build.mjs --out combined --feed feed.json --dates dates.json
node open/archive/verify.mjs next
node open/archive/diff.mjs snapshot next
node --test tests/open-archive.test.js
```

Omit `--feed` for zero claims. An explicit path must point to a readable local JSON file. A missing or invalid file stops the build. The exact envelope is `{"schema":1,"claims":[]}`. Only supply the public feed filtered to active, matched readings with **explicit contributor opt-in for open reuse**. Consent, withdrawal and source version filtering must happen upstream. The exported fields cannot prove consent or identify a contributor.

Each claim has exactly six fields.

| Field | Required value |
| --- | --- |
| `slug` | Catalog slug in the active impact edition |
| `field` | `cause` |
| `value` | `torpedo`, `gunfire`, `mine`, `bomb` or `scuttled` |
| `id` | Lowercase SHA-256 hex of UTF-8 `JSON.stringify([slug, "cause", value])` |
| `sources` | `["check"]`, `["list"]` or `["check","list"]` |
| `status` | `checked` for one source family, `corroborated` for agreement across families, `disputed` for conflicting methods or a UKHO date or cause conflict |

The builder checks the supplied method against the fixed account or list fingerprint. It checks possible dates in the ship's year when the list differs from the profile. Only sources in the feed count toward support. UKHO provides a comparison. Each source can support one claim per ship. The builder derives citations from the pinned ship records and accepts no submitted URLs, quotes, account fields or other extras.

## Include released event dates

Pass a local copy of the public `GET /api/open/dates` response with `--dates PATH`. It works with or without `--feed`. Omitting it keeps the original 13 files. Supplying `{"schema":1,"dates":[]}` produces an empty `dates.jsonl`. Both layouts use manifest schema 1. A missing or invalid input stops publication.

Each date has exactly `id`, `slug`, `field`, `value`, `status` and `sources`. The ID is lowercase SHA-256 hex of UTF-8 `JSON.stringify([slug, field, value])`. Sort dates by ID and citations by URL in ascending string order.

- Use `sinking.date`, `grounding.date`, `collision.date`, `fire.date` or `abandonment.date`. The value must be a real calendar day in `YYYY-MM-DD` from 1500 through 2099. At least one catalog row for the slug must match the year. A blank year falls back to the row’s date.
- Each source contains only `url` and `family`. The local registry must match the exact HTTPS article or approved publisher homepage and its publisher family. A homepage identifies the publisher only.
- Count each released family once per ship and event across all values. One family gives `checked`, two or more give `corroborated`. Different days for the same ship and event make every competing date `disputed`. Repeated families are rejected.

Verification checks these relationships offline. It cannot establish what a page said, whether publishers used independent original accounts or who opted in. Keep the self-contained `date-source.mjs` registry and `dates.mjs` validator identical in both portable directories. After updating either in the archive, run `cp open/archive/{date-source,dates}.mjs open/reader/` from the checkout in Bash or Zsh. Use the matching code revision to verify a historical release.

## Verify and compare snapshots

The [data repository](https://github.com/grp06/everylostship-data) uses `snapshot/` as the archive root. Its `manifest.json` records schema 1, the catalog edition and all other files sorted by relative path, with byte counts, SHA-256 hashes and row counts for CSV and JSONL. Hashes cover the original compressed catalog files. CSV counts exclude the header. The snapshot has no generation timestamp.

`catalog/` keeps the original index, rights notice and seven compressed downloads. `notes.jsonl` and `discoveries.jsonl` preserve the published editorial objects in publication order. `claims.jsonl` is ordered by ID and `sources.jsonl` by slug and key. The two files are empty when there are no claims.

The standalone verifier checks the complete file list, hashes, counts, catalog credits, record shapes, claim IDs, catalog membership and source links. It rejects symlinks and unexpected files. Use a trusted release or independently trusted manifest to establish provenance. The standalone files cannot authenticate a rewritten manifest or repeat the builder's edition checks.

The diff command verifies both inputs and prints sorted JSON lists of additions, changes and removals. Look at `claims.removed` for lost claims and `sources.removed` for lost citations, including a withdrawal that leaves another source active. A removal alone cannot distinguish a withdrawal from an editorial correction or edition change. The catalog edition can stay the same across claim updates.

When either snapshot includes dates, `dates.added`, `dates.changed` and `dates.removed` compare date IDs. A change in status or citations keeps the ID. A corrected day gets a new ID.

## Make local derivatives

Choose a new or empty output directory outside the snapshot. Allow about 300 MB for the current edition. Conversion verifies the snapshot and writes `everylostship.sqlite`, a UTF-8 CSV per table and a copy of the catalog rights notice.

```sh
node open/archive/verify.mjs snapshot
node open/archive/convert.mjs snapshot derived
```

- `catalog` keeps all 15 public fields, the collection ID and a one-based source row. Multiple rows can share a slug. Dates and blank cells retain their original text.
- `collections` keeps each source edition, credit, license, links and download metadata. `metadata` includes the full catalog notice.
- `claims`, `claim_sources` and `sources` connect each current claim to its citations.
- When `dates.jsonl` is present, `dates` preserves its six fields with sources as JSON. Join `date_sources` on `id` for individual URLs and families. CSV, SQLite and Parquet retain both tables even when empty.
- `notes` and `discoveries` keep nested arrays as JSON. `links` lists their evidence and follow-up links individually. Field notes have their own slugs.
- CSV cells that could trigger spreadsheet formulas get a leading apostrophe. SQLite retains the source values.

The catalog has indexes on slug and on name with SQLite's ASCII `NOCASE` collation. Try these queries in a SQLite reader.

```sql
SELECT slug, name, date, source_url, license
FROM catalog WHERE name = 'Saint Mirren' COLLATE NOCASE;

SELECT c.slug, c.value, c.status, s.url, s.locator
FROM claims c JOIN claim_sources a USING (id, slug)
JOIN sources s USING (slug, key)
WHERE c.slug = 'saint-mirren-1917-c21655170585';
```

For optional Parquet files, use Python 3.8+ with PyArrow already installed. This reads the derived SQLite file in batches and writes one file per table under `derived/parquet/`, including typed empty tables.

```sh
python3 -B open/archive/parquet.py derived
```

Apache 2.0 covers the code. The catalog datasets and editorial prose retain their own rights. Keep the source credits, links and reuse terms with derivatives, including share-alike obligations. Historical research only. Never use this data for navigation.
