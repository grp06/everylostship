# UKHO history candidates

Use the [catalog download instructions](../../catalog/README.md) for the pinned [UK Hydrographic Office wrecks and obstructions ZIP](https://datahub.admiralty.co.uk/portal/home/item.html?id=60c0908526b844a68494c038a457e1a7). Keep the archive outside public assets. The adapter runs offline with Python 3.10 or later.

`ukho.rows(path)` yields **private working records**. Never serialize them. In particular, `note` (circumstances of loss) and `origin` (original source) can contain sensitive text. Pass them only to local extractors. Publish individual reviewed fields, keeping survey text and precise locations private.

The adapter checks the archive and both public exports against their SHA-256 manifests. It replays the catalog importer in source order, applies redirects, and checks the mapped identities against the atlas. No name search is used to attach new fields. Tonnage needs a positive integer and a recognized measurement type. Cargo needs a complete match to the reviewed list of categories.

The selection excludes ambiguous public identities, repeated slugs, doubtful existence, uncertain names and apparent hull fragments. Among remaining records sharing a normalized name and date, it selects the single row with the most populated fields, breaking ties by typed tonnage, cargo and note length. This can omit distinct vessels, especially when dates are missing. It never combines evidence across rows.

The pinned inputs yield 21,996 candidates, including 16,044 with a date. Of these 21,996, 12,744 have typed tonnage and 6,056 have cargo. Their union covers 13,353 records. These are source reports before downstream quality checks. They can include transcription errors.

Run this check from the repository root, with `UKHO_ZIP` set to the local archive.

```sh
python3 -B - "$UKHO_ZIP" <<'PY'
import sys
from research.histories.ukho import CARGO, UNITS, rows
batch = list(rows(sys.argv[1]))
assert len(batch) == len({r['slug'] for r in batch}) == 21996
assert all((r['tons'] is None and not r['unit']) or
           (r['tons'] > 0 and r['unit'] in UNITS) for r in batch)
assert all(not r['cargo'] or set(r['cargo'].split(', ')) <= CARGO for r in batch)
assert sum(bool(r['tons'] or r['cargo']) for r in batch) == 13353
PY
```

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). UKHO does not endorse this project. Never use for navigation.
