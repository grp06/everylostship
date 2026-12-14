# Rebuild the ship catalog

For a search or a historical comparison, use the [public API and CSV downloads](https://everylostship.com/sources). To change the import, rebuild from the publisher files below. Everything here runs separately from the database of contributors and their private research.

## What a row means

This edition screened 341,260 source rows across seven collections. It retained 268,198 observations on 268,139 catalog pages. Another 36 former URLs redirect to the page for the same incident. These numbers include incidents such as groundings and damage. Several pages can concern the same loss. The catalog cannot establish how many distinct ships were lost or how many have been physically found.

- [manifest.json](manifest.json) gives the input editions, checksums, terms, attribution and accepted counts. [counts.json](counts.json) groups the results. An empty region means we don't have a broad regional assignment. A flag does not tell us where a vessel sank.
- [build.py](build.py) processes Irish, UK and Wikipedia records. [extra.py](extra.py) adds Nova Scotia, French waters and two Australian states. Raw totals are defined per adapter. For example, UKHO's full file includes obstructions. Only its 69,426 rows with a wreck category enter the total.
- A search key removes accents, punctuation and common vessel prefixes. Featured pages in [features.json](features.json) explicitly list the source readings they combine. The two parts of *Curacoa* share one loss. The *Laurentic* losses have separate pages.
- If a normalized name and complete date occur exactly once in each of two or more participating collections, the importer can suggest related pages. It excludes uncertain names. The source rows stay separate even when they share a page. A shared date can refer to the first attack, sinking or reporting date. Several collections can draw on the same source. These are research leads.
- [geography.py](geography.py) assigns broad browsing areas from UKHO and list positions offline. The labels include nearby waters and can be rough near boundaries. The Nova Scotia adapter looks for recognized place names in the incident field and leaves vague accounts unassigned. The Irish, French and Australian registers use their regional coverage. An empty result within a region can still have a match in the full catalog.
- The importer also groups two records on a shared page when the complete date and normalized name match uniquely, the source positions agree closely in private, and other evidence agrees. A typed UKHO record with no status warning must match either the flag in the list or an explicit UKHO citation in the Irish inventory. It skips repeated or coarse position pairs. This groups reports of an incident. It cannot establish a new discovery or prove that the reports are independent.
- [redirects.json](redirects.json) maps earlier page names to the combined page. The source rows remain separately credited in each download. Rebuild from the original files to undo a grouping and compare the redirect map before release.
- The importer excludes generic, unnamed, sensitive and malformed labels. Some real names and partial dates will be missed. The public view omits source identifiers, survey notes, coordinates and directions. Do not use this material for navigation or locating sites.

## Run the tests or start locally

Use Python 3.10+ with SQLite JSON support, Node.js 24+ and Bash. Run commands from the repository root. No publisher files are required for these tests.

```bash
npm ci --ignore-scripts
python3 -B -m unittest discover -s catalog -p 'test_*.py'
python3 -B -m unittest discover -s tests -p 'test_extra.py'
npm test
npm run dev
```

The compact [fixture.sql](fixture.sql) has the featured source readings and a pair of possible matches. Its data retain the terms in [manifest.json](manifest.json). Full search and pagination need the packed edition below.

## Get the source files

Keep raw inputs, scratch databases, SQL imports, diff reports and previous editions in a private folder outside the checkout. The download links change over time. The checksums pin the specific editions used here. You can reuse matching local copies when a provider replaces a file.

```bash
set -eu
umask 077
root=$(mktemp -d)
out="$root/edition"
echo "Private rebuild folder $root"
download() {
  curl --fail --silent --show-error --location --proto '=https' --max-time 300 \
    --output "$root/$1" "$2"
}
download ie.csv 'https://www.arcgis.com/sharing/rest/content/items/d4b084c880b546fabe38345461b563d2/data'
download ukho.zip 'https://datahub.admiralty.co.uk/portal/sharing/rest/content/items/60c0908526b844a68494c038a457e1a7/data'
download wiki.gz 'https://raw.githubusercontent.com/Tristan-Hotham/world-shipwrecks/HEAD/data/wiki_list_wrecks.csv.gz'
```

Run the four-source recipe in [EXTRA.md](EXTRA.md) in the same shell. It sets `extras` to another private directory. For a three-source experiment, omit the `--extras` argument. Keep the full seven collections for a release of the current catalog.

The Irish National Monuments Service supplies [CC BY 4.0 data](https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland). UKHO supplies the [wrecks and obstructions text file](https://datahub.admiralty.co.uk/portal/home/item.html?id=60c0908526b844a68494c038a457e1a7) under the Open Government Licence v3.0. The [Tristan Hotham extract](https://github.com/Tristan-Hotham/world-shipwrecks) of Wikipedia contributors' lists uses CC BY-SA 4.0. See [EXTRA.md](EXTRA.md) for the other four licenses. Retain the attributions, indicate modifications and honor share-alike terms when redistributing adaptations. The project's Apache license covers software only.

## Build and compare

```bash
python3 -B catalog/build.py \
  --ie "$root/ie.csv" --ukho "$root/ukho.zip" --wiki "$root/wiki.gz" \
  --extras "$extras" --out "$out"
python3 -B catalog/pack.py "$out"
python3 -B catalog/export.py "$out/catalog.sqlite" --edition 2026-12-14 --out "$root/downloads"
python3 -B catalog/anomalies.py "$out/catalog.sqlite" --check
cmp "$out/fixture.sql" catalog/fixture.sql
cmp "$out/manifest.json" catalog/manifest.json
cmp "$out/counts.json" catalog/counts.json
cmp "$out/redirects.json" catalog/redirects.json
CATALOG_FILE="$out/edition.sqlite" npm run dev
```

Verify `/wrecks/ss-justicia-1918`, `/api/wrecks?q=Statendam`, pagination and the regional directories. The two July dates on *Justicia* should have distinct source labels. Test a search for *Laurentic* and inspect both years. The local contribution database resets on restart.

| File | Use |
| --- | --- |
| `catalog.sqlite` | Readable SQLite snapshot, one row per current or former URL. Use `json_type(detail,'$.redirect') IS NULL` for active entries. Use it for exports, diffs and offline analysis. |
| `catalog.sql` | Portable restoration of the readable snapshot into an empty SQLite database. |
| `edition.sqlite` | Packed search, page and sitemap blocks for local testing. |
| `files.txt` | Ordered list of `edition-*.sql` imports for a fresh production catalog database. |
| `manifest.json`, `counts.json` | Generated public summaries to compare with those in the checkout. |

For a refresh, set `previous` to the archived `catalog.sqlite` file from the last release and use a fresh output directory. The same-edition diff should have three empty lists.

```bash
python3 -B catalog/build.py \
  --ie "$root/ie.csv" --ukho "$root/ukho.zip" --wiki "$root/wiki.gz" \
  --extras "$extras" --out "$root/review" --previous "$previous"
cat "$root/review/diff.json"
```

A changed download fails before publication. Review the publisher's terms, edition date, columns, record counts and sensitive fields before revising the corresponding metadata in `build.py` or `extra.py`. Review the result of `diff -u catalog/manifest.json "$root/review/manifest.json"` and the per-source exclusions. Check for abrupt drops and implausible increases. Rebuild in a new directory and preserve the last good release.

`--previous` records added, changed and removed slugs in `diff.json`. A missing slug stops the build after writing the diff. Compare those records offline. Reordering repeated identical labels can change which observation carries a suffix. For a verified correction, map the **newly generated public slug to the old public slug** in `KEEP_SLUG` in `build.py`. Re-run with `--previous`. The corrected row should now appear as changed. A stale exception or a duplicate primary key fails. Preserve the original slug for an edited feature, add former names to its aliases and keep source matches exact. Never reuse a retired slug for a different incident. When creating a feature from existing pages, add the old slugs to its `redirects` array. Check all changed destinations and contributor history before release.

When adding a collection, add the pinned input and parser, a reviewed broad region, reuse terms, attribution, source-specific tests and a new export entry. Ensure the catalog and download allowlists agree. Verify one example through search and export before processing the complete file. Check the public projection offline for identifiers or locations embedded in labels, even when the field looks safe. Keep private material out of tests.

## Find research questions

[anomalies.py](anomalies.py) compares the public UK Hydrographic Office and Wikipedia list records for 1891 through 2000, the years covered by our Lloyd’s casualty return searches. It takes a name and year only when each collection has a single eligible entry. It skips featured ships, the project’s archive study, redirected or grouped entries, unclear names, incomplete dates and unrecognized flags.

- A date question needs matching flags and dates one to seven days apart. A difference can mean the first report and the final loss describe different events.
- A flag question needs matching dates and two different national flag labels after harmonizing common spellings. A registry, an owner and a wartime operator can come from three different countries.
- A possible namesake needs different flags, dates at least 30 days apart and different broad regions. The records remain separate in every case.

[anomalies.json](anomalies.json) lists pairs in descending priority. The score rewards agreement on the region, distinctive names, a specific vessel type, a narrow date gap or a specific event to look up. It only sets the order of work. The two public slugs identify the pages to compare. Each slug occurs once across the entire queue. For the first edition the script found 336 date questions, 42 flag differences and four potential namesakes.

[HMS Falmouth](https://everylostship.com/wrecks/falmouth-1916-62f182a5f09c) shows how a lead can change. [Newbolt’s naval history](https://www.naval-history.net/WW1Book-RN4a.htm) describes the cruiser still moving overnight. [The U-boat attack table](https://uboat.net/wwi/ships_hit/2116.html) dates the damage to 19 August 1916 and the sinking to 20 August. That chronology fits both dates. We still don’t know why each cataloger chose one. The project reading keeps the original comparison, cites both sources and asks for the time of the first tow. Recheck it if either record changes.

Run `python3 -B catalog/anomalies.py "$out/catalog.sqlite"` to update the queue after a catalog or study change. Review the diff and run `python3 -B -m unittest catalog.test_anomalies`. This checks every published question against both public downloads. It cannot settle which source is right. Look for independent records before drawing conclusions.

## Verify and release a new edition

After reviewing the diffs, use the approved output folder as `out`. Pack it again. Stage the generated source summaries and `redirects.json` in `catalog/` and the separate CSV archives, README and index in `public/data/`. For a new publication, set the actual release date with `--edition`. Copy the generated `$out/fixture.sql` to `catalog/fixture.sql` when featured readings or aliases change. Run the tests again and inspect the resulting Git diff. Only public, reviewed data belong in the repository.

The following local check replays all packed imports and compares each block byte for byte. It needs a few hundred MB of memory.

```bash
python3 - "$out" <<'PY'
import json, sqlite3, sys
from pathlib import Path
folder = Path(sys.argv[1])
db = sqlite3.connect(':memory:')
for name in (folder/'files.txt').read_text().splitlines():
    db.executescript((folder/name).read_text(encoding='utf-8'))
db.execute('ATTACH DATABASE ? AS expected', (str(folder/'edition.sqlite'),))
actual = db.execute('SELECT count(*) FROM main.blocks').fetchone()[0]
assert actual == db.execute('SELECT count(*) FROM expected.blocks').fetchone()[0]
assert not db.execute('SELECT * FROM main.blocks EXCEPT SELECT * FROM expected.blocks LIMIT 1').fetchone()
stats = json.loads(db.execute("SELECT payload FROM main.blocks WHERE hi='stats'").fetchone()[0])
assert actual == stats['blocks']
assert stats['total'] == json.loads((folder/'counts.json').read_text())['total']
print(actual, 'blocks verified')
db.close()
PY
```

For an authorized production release, check the Cloudflare account and provision a **fresh** D1 catalog database. Keep the current database and the separate writable `DB` binding intact. The first packed file creates the schema. Never import `catalog.sql` or an edition into the contributor database.

```bash
wrangler whoami
wrangler d1 list
# Set next to a new, unused database name for this release.
wrangler d1 create "$next"
while IFS= read -r file; do
  wrangler d1 execute "$next" --remote --file "$out/$file" --yes
done < "$out/files.txt"
wrangler d1 execute "$next" --remote --command "SELECT count(*) FROM blocks"
wrangler d1 execute "$next" --remote --command "SELECT payload FROM blocks WHERE hi='stats'"
```

Check remote counts against the local verification. If an import is interrupted, check the database first. A committed batch cannot simply be appended again. The previous edition stays available while the new database is checked. Update only the `CATALOG` name and ID in the Worker configuration and retain packed mode. Deploy the matching static files and Worker as described in the top-level README. Verify the live catalog API, a featured page, an ordinary entry, regional search, one download checksum, sitemap links, and the pre-existing research pages.

For rollback, restore the previous Worker version and its catalog binding together with the corresponding static deployment. Check the same URLs again. Keep the new edition available for diagnosis. Catalog rollback never requires restoring, replacing or deleting contributor records.
