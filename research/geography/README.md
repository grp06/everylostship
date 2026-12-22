# Geographic evidence audit

Read [Report.md](Report.md) for the findings and [Collections.md](Collections.md) for the additional source review. This is a frozen research experiment on the 14 December catalog at 1dadee3. All scripts use Python 3.11+ standard library. Run from research/geography in this worktree. Use an English date locale. Read only frozen, quiescent SQLite files. No credentials, app runtime or deployment are needed.

## Start with the results

Unzip Geographic-research.zip outside the repository. Review the three CSVs in priority/ first. They contain 877 entries with a geographic clue and an actual PDF page to check. These are a subset of release/, not additional records. The seven release CSVs are UTF-8 gzip files, one per collection, with an empty header-only file for Shom. Keep each under its source terms. See release/sources.json.

- **release/coverage.csv** counts unique slugs for each grouping. Never add groups together. Use release/audit.json for source totals, field-level reasons, controls and the archive inventory. Collective coverage and geography are separate measures. A mixed page has multiple source values.
- **release/validated.json** contains seven broad incident-area readings grouped by collection. Start with result equal to corroborated. **release/review.json** includes the pilot, all later outcomes, negative scan matches and conflicts. Read the verdict before using a citation. The return_page for a wrong ship is a rejected match. The scan versus list comparison is summarized in the note. Article links plus revision give the consulted version at https://en.wikipedia.org/w/index.php?oldid=REVISION.
- **release/*.csv.gz** contains 225,012 research rows for 225,011 pages, after 111 sensitive or unclear pages, seven accepted cases and eleven review holds or voyage-only cases are removed. Dispatch once per slug. Keep other observations as context. A has a scan plus an incident field, event phrase or proposal. B has a scan or strong field or proposal. C includes other text and unsampled dated lists. D is lower yield. Never feed the entire file to paid search.
- **replay/** is a compact local reproduction input. It includes redacted categories, broad hypotheses, archive page links and aggregate diagnostics. Do not publish the working bundle. It contains no original list HTML, scan images, positions, narratives, site identifiers or source databases. The hashes in manifests/replay.json cover the uncompressed contents. No raw input is committed.
- **manifests/** includes the pinned list revisions, audit, redacted reader decisions and the holdout. The reviewed outputs depend on these decisions. Replaying does not silently re-run agents.

## Offline replay

Set BUNDLE to the absolute path of the unzipped folder. The tracked public exports and these compact inputs suffice. Use a fresh scratch directory outside the checkout.

```sh
set -eu
export LC_ALL=C
work=$(mktemp -d)
python3 -B audit.py "$BUNDLE/replay" "$work/release"
GEO_RELEASE="$work/release" python3 -B -m unittest -v
python3 -B package_results.py "$BUNDLE/replay" "$work/release" "$work/package"
```

The release manifest hashes the compressed bytes. Compression libraries can differ by platform. The full tests validate every released record, the audit, grouping totals and input and output digests. Running the tests without GEO_RELEASE skips the two full-file checks.

## Rebuild from original inputs

The original local checkout is MAIN. The read-only inputs are MAIN/Atlas.sqlite, MAIN/World.sqlite, MAIN/edition.sqlite, its sibling catalog-review/ with ie, wiki.gz and mapped.csv, and its sibling extras/ with ns.csv, sa.xml, fr.csv and wa-data.json. Pass the UKHO zip separately. See [catalog editions](../../catalog/README.md), [regional input recipes](../../catalog/EXTRA.md), [World Shipwrecks](https://github.com/Tristan-Hotham/world-shipwrecks) and [archive build](../archive/README.md). ARCHIVE contains library.sqlite and lloyds-index.json.gz. Use the pinned mapped.csv from the source review for the aggregate supplement check. Set CACHE to the private cached list folder. The original run's cache, inputs and replay are outside Git.

```sh
set -eu
export LC_ALL=C
work=$(mktemp -d)
python3 -B fetch.py "$CACHE" --replay manifests/lists.json
python3 -B recover.py "$MAIN" "$UKHO" "$CACHE" "$work/evidence"
python3 -B archives.py "$ARCHIVE/lloyds-index.json.gz" "$MAIN/../catalog-review/mapped.csv" "$work/evidence"
python3 -B checks.py "$MAIN" "$ARCHIVE/library.sqlite" "$RECIFE" "$BOUNDARIES" "$work/evidence"
python3 -B audit.py "$work/evidence" "$work/release"
GEO_RELEASE="$work/release" python3 -B -m unittest -v
```

RECIFE is the [municipal CSV](https://dados.recife.pe.gov.br/dataset/233f4d5b-6405-4776-bdbb-bb5bce671e61/resource/29099095-0beb-4ba5-9235-f83dfd95c990/download/naufragios-do-recife.csv). BOUNDARIES is the [Natural Earth 5.1.2 country GeoJSON](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson). Only aggregate results are retained. See checks.py for the comparison and boundaries.py for the vertex test.

Only fetch.py uses the network. It validates cached HTML or requests missing pinned revisions with curl. Even a fixed revision can render different bytes. The script stops on drift. Use the compact replay for exact reproduction if an edition or rendering is unavailable. For new research, run fetch.py with a fresh folder and no replay switch. It selects up to 72 lists by full-date volume within time bands, requests sequentially with a delay and stops on rate limits. Treat new hashes and any change in the catalog, readers, aliases or holdout as a new study. Review the new data before replacing pins and repeating validation. No application files need changes.

### Evidence model

Use the slug as the page key and retain the source identifier (CSV filename), displayed name and date with original precision. Source regions are preserved in region. A blank area means no proposed incident label. Country is a modern contextual code for reviewed terms or an explicit county reference. It never comes from flag. Evidence_field and clue locate the kind of evidence to inspect, without copying it. A single lookup means exactly one local term hit. Missing and ambiguous lookups do not justify nearest-neighbor inference. Relation is an original preposition or an unlinked phrase marker. No distances are converted to coordinates.

| Uncertainty | Meaning | Publication limit |
|---|---|---|
| documented_cell | Existing source cell | Existing atlas precision only |
| reported_area | Readers agree on a broad event area | Text with provenance and event type, pending editorial review |
| regional_hypothesis | Explicit phrase and allowlisted target | Research only |
| voyage_mention | Voyage wording detected without an accepted area | Inspect the whole incident, no location claim |
| voyage_only | Only route or destination evidence established | Keep distinct from loss |
| unknown | No supported incident geography in this pass | No assignment |
| withheld | Conflicting or restricted | Exclude from active queue |

### Repeating the checks with people or agents

Use the fixed cases in manifests/review.json and the rules in [validation.md](validation.md). Give one reader only the dated source row, another only the name and date for search. Use one Parallel request with the incident date and shipwreck as search terms, plus a spelling variant where useful. Ask each whether the source explicitly locates this event and what the coarsest useful area is. Require an abstention when date, identity or geography cannot be established. For available return pages, render using the verified volume and [page.py](../archive/page.py). Give a separate reader the name, date and scan. Inspect the underlying list references for copied provenance. Resolve disagreements before promotion. Search results change, so the recorded decisions remain the replay inputs. See [control.md](control.md) for the separate reading and geometric checks.

### Rights

Historical research only. Never use for navigation or locating wreck sites. Respect the publisher terms, notices and restrictions carried in each source CSV and release/sources.json. Preserve those credits in derivative extracts. See [public terms](../../public/data/README.txt). Wikipedia article-derived annotations and adaptations of the Wikipedia collection are CC BY-SA 4.0, credited to Wikipedia contributors via Tristan Hotham’s World Shipwrecks extract and linked revisions. Shom adaptations are separately CC BY-SA 4.0. Irish and Australian adaptations retain CC BY 4.0. Nova Scotia and UKHO retain their respective open government licences. No endorsement is implied.

GeoNames cities5000 is CC BY 4.0. Natural Earth marine and country data are public domain. NOAA ENC chart counts are aggregated by Every Lost Ship. See [world credits](../../public/data/world/index.json). Lloyd’s casualty return links point to the original scans at Internet Archive. OCR is a discovery aid. The Brazilian comparison uses only aggregate checks, with no rows redistributed. No source license grants permission to publish sensitive locations.
