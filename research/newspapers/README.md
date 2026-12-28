# Recovered newspaper research

This is the offline checkpoint of a research run interrupted during work on the 1864 Calcutta cyclone. It contains the completed bibliography and the 1890 storm study. The later cyclone notes lack a complete reviewed dataset. Do not treat them as findings. Nothing here changes the catalog, map, public APIs or scoring.

## Repeat the local build

Use Python 3.12 with lxml and SQLite JSON support. From the repository root run the following commands with a fresh output path.

```sh
python3 -B -m unittest discover -s research/newspapers
python3 -B research/newspapers/replay.py index.sqlite .staging/replay-inputs .staging/check.sqlite
```

Use the complete [document index](../documents/README.md) pinned by hash in replay.json. The recovery worktree also has a private copy of the required inputs. The cache argument can point to the original newspaper worktree's .staging directory. It must contain parsed/ for all 1,289 lists and archives/ with loc/, hathi/, scan-hints.json.gz, lwmdb_issues.zip and lwmdb_titles.csv. Protect these locally. They and the databases are excluded from Git. A checkout alone cannot reproduce this snapshot. Fetching current editions would be a separate study.

The replay opens the document index read-only, checks the input and editorial hashes, loads the evidence tables and tests counts and relational integrity before linking the output. It refuses to replace existing files. Use replay.py for the complete study. The earlier snapshot.py command alone omits the editorial layer. No network or agent credentials are required for replay.

## What survived

| Measure | Count |
| --- | ---: |
| Catalog records linked to any source | 201,698 |
| Ship and source pairs | 270,857 |
| Pairs flagged for review | 8,414 |
| Records with a press reference | 168,001 |
| Priority questions with a list citation | 556 of 877 |
| Priority questions with an approximate vertical scan hint | 720 of 877 |
| Ships in the storm study | 14 |
| Observations, including disagreements | 51 |

These sets overlap. A bibliographic link may point to a reprint, an ambiguous issue or a paper that is unavailable. An observation records a reading. Neither is an independent vote. The replay checks consistency and provenance, not the historical truth of each statement.

For example, compare the printed stranding date with the catalog date for Flora Ross. Keep both the event and its source locator.

```sql
SELECT s.slug, s.incident, f.meaning, f.observed, f.relation, f.place_on_page, p.url
FROM ship s JOIN finding f ON f.ship=s.id JOIN pointer p ON p.key=f.pointer
WHERE s.slug='flora-ross-1890-af74da533bea' AND f.field='date';
```

Before integration, match public slugs and opportunity keys against the current library, deduplicate against existing pages, and route flagged pairs for inspection. Keep links as research leads. Review the original page before proposing a correction. See the release table for source credits and the archive_work table for individual terms. Wikipedia contributors' list data is under CC BY-SA 4.0. The [LwMDB simplified exports](https://doi.org/10.5281/zenodo.15102269) are under CC BY 4.0. Individual archives and publishers retain separate terms. Never publish the cache or private research artifacts.
