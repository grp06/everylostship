# Every Lost Ship reader

Run a read-only maritime atlas on a laptop or a server you control. Node.js 24 is the only runtime. The reader serves HTML, CSS, an illustration and JSON from the same process. It uses no database, packages, browser scripts, remote fonts, accounts or keys.

## Quickstart

From a clean [Every Lost Ship](https://github.com/grp06/everylostship) checkout, run

```sh
node open/reader/start.mjs
```

Open [127.0.0.1:8787](http://127.0.0.1:8787/). Try **Titanic** in **1912**, compare the individual records, then open **Questions** for the Heathfield launch investigation. **Field notes** includes unresolved questions and document locators. Everything in the reader works offline. Following an external citation requires a connection.

The default edition reads the seven compressed collections in `public/data/` and the published notes and discoveries in `worker/discovery/`. It has no contributor claims. Use Ctrl+C to stop. To choose another port, append `--port 9000`. Port 0 asks the operating system for an available port.

## Fork and run independently

1. Fork [the code](https://github.com/grp06/everylostship) and keep its [Apache 2.0 license](../../LICENSE) and [credits](../../CREDITS.md). Keep local changes on your own branch.
2. Obtain a trusted revision of [everylostship-data](https://github.com/grp06/everylostship-data). Record the revision, keep its rights notices and copy the entire `snapshot/` directory intact. You can transfer the files to an offline machine.
3. Copy just `open/reader/` from the code checkout alongside that directory. From their common parent, run

```sh
node reader/start.mjs ./snapshot --port 9000
```

In the original checkout the equivalent command is

```sh
node open/reader/start.mjs ../everylostship-data/snapshot --port 9000
```

Pass the directory containing `manifest.json`. In this mode all research data comes from that directory. The reader never imports the checkout’s editorial modules or falls back to bundled data on failure. It builds an in-memory index at startup. Allow several hundred MB of RAM for the current edition. There are no writes or background updates.

For a persistent installation, run the same command under a service manager as an unprivileged user with read-only access to the code and snapshot. Use absolute paths. Check `/api` for the expected edition and counts. The process binds only to IPv4 loopback. For remote access, use a secure tunnel or put a TLS reverse proxy with access controls and rate limits in front of it at the site root. Limit query logging. Review publication rights before making any copy public. This service has no built-in authentication.

To update, verify the new revision separately, start it on a second port and compare counts, ship pages and source credits. Switch the service to the verified directory and restart. Keep a previous permitted edition for rollback. Respect withdrawals when deciding which editions to retain or republish.

## Local API

Use GET or HEAD. JSON is UTF-8. Unknown records return 404, invalid filters return 400 and unsupported methods return 405. Errors have an `error` string. Open these URLs in a browser or use Node directly.

```sh
node -e "fetch('http://127.0.0.1:8787/api/ships?q=titanic&year=1912').then(r => r.json()).then(console.log)"
```

| Path | Response |
| --- | --- |
| `/api` | Catalog edition, snapshot mode, counts, region names, collection IDs and endpoints |
| `/api/ships` | Paginated entries grouped by slug. Filter with `q`, `year`, `region`, `source` and `page` |
| `/api/ships/rms-titanic-1912` | All source readings with collection metadata, linked evidence and any editorial discovery |
| `/api/evidence` | Paginated cause claims followed by event dates, plus editorial discoveries. Filter by `kind=cause` or `kind=date`, `status` and `page` |
| `/api/evidence/{id}` | The claim and its citations. Date citations contain the exact URL and family. Cause citations also include a key and locator |
| `/api/notes` and `/api/notes/{slug}` | Field notes, searchable with `q`, or one note with its sources and open question |
| `/api/questions` and `/api/questions/{slug}` | Published discoveries, evidence, credits and follow-up questions |
| `/api/sources` | Catalog metadata, collection credits, edition details and the original data guide |

Paginated lists return `filters`, `page`, `pageSize` (20), `total` and `items`. Pages start at 1. A page past the end has no items. Ship searches treat a leading “St” or “St.” as “Saint”. Search terms are case and accent insensitive, up to 100 characters. Ship searches match all terms against a single reading’s name and year. Use a four-digit year, an exact region from `/api` or a collection ID such as `ukho`. A group appears once, with a matching reading and the count of all its records. Groups with more readings come first, then names in normalized order. Dates and years remain source strings. Blank values mean unavailable.

## Evidence, rights and limits

The reader checks schema 1, sorted paths, regular files, byte sizes and SHA-256 against the manifest before serving. It also checks catalog metadata, CSV structure, row counts, editorial shapes and claim-to-source links. The required JSON Lines files are `notes.jsonl`, `discoveries.jsonl`, `claims.jsonl` and `sources.jsonl`. Empty claim and source files are valid. The optional `dates.jsonl` can also be empty. Other listed files are integrity checked and left out of the API. The reader limits input to 128 MiB, 160 MiB expanded per CSV and 500,000 catalog rows.

Open **Evidence** and choose **Event dates** to see complete dates for sinkings, groundings, collisions, fires and abandonments. The `claims` and `dates` counts in `/api` and ship search results are separate. Ship details link both kinds of evidence without changing the catalog readings. A publisher homepage identifies the publisher and may give no way to locate the original passage.

Keep the entire reader directory from the matching release. It checks date IDs, ordering, calendar days and catalog years, and uses its own copy of the approved URL and family registry. Each publisher family counts once per ship and event. Conflicting days must all be marked disputed. These checks cannot verify the text of a cited page or prove that publishers relied on independent accounts.

Hashes detect corruption. A replacement manifest can describe replacement data. Verify the publisher and revision separately. Only the archive publisher can check consent and the authoritative source mapping. The reader displays archived status and never infers new support from the catalog. **Checked** records a source check, **corroborated** reports agreement across source families and **disputed** leaves a conflict unresolved. Look at the cited documents before drawing conclusions.

A row records a source entry. Namesakes, duplicate reports, uncertain positions and groundings that ships survived all occur. A shared slug is a grouping aid. Field notes have their own identifiers. Never use this material for navigation or to locate sensitive sites.

Every Lost Ship selected and normalized the public fields. Preserve edition details, attribution, modification notices and license links from `catalog/README.txt`, `catalog/index.json` and the CSVs. The collections credit Shom and Wikipedia contributors via Tristan Hotham (CC BY-SA 4.0), Ireland’s National Monuments Service, South Australia and the Western Australian Museum (CC BY 4.0), the Maritime Museum of the Atlantic (Nova Scotia Open Government Licence) and UKHO (Open Government Licence v3.0). Share applicable adaptations on compatible terms. No publisher endorsement is implied. The software license grants no additional rights to datasets, editorial prose, claims or linked documents.

## Governance and contribution

Fork maintainers decide which editions to serve, review changes and publish corrections. Document who reviews your fork and where people can request corrections or withdrawal privately. Keep the historical source reading visible alongside a correction and preserve unresolved disagreements. Record a new revision when data changes.

- For a research correction, identify the slug, edition, disputed field, source URL and precise page or section. Explain how the source distinguishes namesakes and whether accounts share an origin. Use the publisher’s review process. This reader has no submission endpoint.
- Only publish claims after explicit contributor opt-in for open redistribution. Compute status from consented readings alone and use only the edition’s fixed source metadata. Exclude account identifiers, private submissions, raw quotes and database exports. Review consent again before releasing a corrected snapshot. A withdrawal cannot recall copies already downloaded.
- For code changes, keep snapshot mode self-contained and add a focused regression test. From the checkout run `node --test tests/open-reader.test.js`. Tests use built-in modules, public files and temporary synthetic fixtures. The CLI smoke test skips when the OS forbids loopback sockets. No network service is needed.
