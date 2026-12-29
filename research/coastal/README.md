# Coastal discovery

The atlas can answer two different questions. Which public chart squares overlap this search? What could I read or investigate about this place? Only the first answer controls the reports, map, filters and totals.

## Measuring the change

The unit is one unfiltered first page in a fresh local notebook, with the pinned public editions. Counts are circles out of 100. A study or town question may overlap a circle with reports. In all three samples those existing leads were confined to circles that already had reports.

| Sample | Mapped before and after | Prior study or town question | Question in a report before | Report question on overview now | Report or local account | Report or any linked reading | Empty circles with a verified wider search |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 86 | 7 | 86 | 86 | 100 | 100 | 12 of 14 |
| Additional development | 75 | 3 | 75 | 75 | 86 | 100 | 21 of 25 |
| Fresh validation | 80 | 3 | 80 | 80 | 80 | 82 | 18 of 20 |

A mapped question usually brings an existing report question to the first screen. A few have an additional comparison with a cited source. This measures visibility and availability, not how often people read, contribute or finish the research. The wider search is a new circle. Its count is checked by running that separate query. An archive search, a different town and a wider circle never count as a linked reading.

- `locations.json` freezes 100 hand-selected centers across ten regions, including three featured atlas examples. Tampa Bay uses 40 km. The other 99 use 25 km. This sample informed the editorial work.
- `holdout.json` was drawn geographically. We then researched the 22 gaps in the first pass. It became a second development sample. Its 25 empty circles now include 11 local accounts, 12 wider accounts, one incident mention and one voyage reference.
- `validation.json` was drawn separately to measure generalization, with no location-specific editorial pass. Of 20 empty circles, one got a regional lead and another a departure reference. The other 18 offer manual archive searches. Seventeen of these 18 also have a verified wider search. Buenaventura, Colombia, has only an archive search. Expanding history coverage outside popular ports remains the main gap.

The two extra draws use the atlas gazetteer and shorelines, a population floor of 20,000, a 5 km coastal vertex test, regional quotas, at most three centers per country code, stable hash order and at least 75 km separation from earlier samples and within each draw. They can include estuaries and city districts. They underrepresent small settlements and do not estimate worldwide coverage or user demand.

## Boundaries and evidence

The first unfiltered page of a circle has an optional `discovery.coastal` payload. It travels in the existing atlas response. No browser or Worker request to an external research service runs on a location change. The shared area page uses the same material. Filtered searches, chart cells and subsequent pages keep their existing scope.

- A mapped question must resolve to a first-page report in this circle. Local history is attached by exact gazetteer identity. An account may describe a rescue, arrival or other local event with no established wreck position. Wider accounts carry their own scope.
- Editorial notes and publisher links live in `sources/` and `report-sources.json`. Only checked catalog pairings in `matches.json` can supply a direct catalog link for a reading. A town does not acquire a marker through a reading. A port of departure or intended destination is explicitly labeled. A possible match in a scanned return still needs review.
- The atlas keeps the normal public-square overlap rules, even at the date line. Wider counts are bounded at 250 km. A different town is a separate search outside the selected radius, within 150 km and in the same country as the first town. Manual archive queries open only when selected. Some publishers limit automated access, require verification or change their URLs. A search template carries no guarantee of a match.
- Each editorial reading includes a question, short summary, dated context, publisher and evidence note. Keep the note with the research copy. The Worker ships the attribution and link without the private review notes. Regional records and town references are adapted from Wikipedia contributors via Tristan Hotham’s World Shipwrecks under CC BY-SA 4.0. See the pinned revision links, `public/data/README.txt` and `public/data/world/index.json` for credits including GeoNames and the cartographic data.

## Reproduce

Run from the repository root with Node 24+, the atlas assets and the matching read-only `Atlas.sqlite`, `World.sqlite`, `edition.sqlite` and `index.sqlite`. Replay the original baseline without databases by omitting `--verify`. Verification uses a fresh local research database and needs no account or network.

```sh
node research/coastal/baseline.mjs --verify
node research/coastal/holdout.mjs | diff -u research/coastal/holdout.json -
node research/coastal/holdout.mjs --validation | diff -u research/coastal/validation.json -
node research/coastal/matches.mjs
node research/coastal/build.mjs
node research/coastal/neighbors.mjs
node research/coastal/compare.mjs
node --test tests/coastal*.test.js
node tests/coastal-ui.cjs
```

The browser test uses the same Playwright and Chromium setup as `tests/atlas-ui.cjs`. The comparison checks the pinned counts, questions and detail links, source metadata, outside-town destinations and exact wider totals. It does not check whether a remote publisher is currently online. Review changes to the per-location results before updating `comparison.json` with `compare.mjs --write`. Keep the original baseline fixed for the same edition.

For a refreshed edition, review the evidence before regenerating. The regional index uses `node research/coastal/regions.mjs`. The reviewed port references use `node research/coastal/mentions.mjs /path/to/pinned/list/cache` with Python 3 and the cache described in `research/geography/README.md`. Use `--write` on the mentions, build and neighbors scripts to update their outputs in that order. Review any source, date, town, role or catalog mismatch before using the new indexes.

## Check navigation overhead

To compare against a clean copy of the chart branch, extract the base outside the source tree. From the root after committing this change, run the following with the same public databases and atlas assets in the current directory.

```sh
before=$(mktemp -d)
git archive HEAD^ -- worker public tests research ops catalog package.json | tar -xf - -C "$before"
mkdir -p "$before/research/coastal"
cp research/coastal/local.mjs "$before/research/coastal/"
node research/coastal/timing.mjs "$before"
```

Use the commit immediately preceding discovery if the branch has moved. The timing script compares the same GET requests with SQLite, warms each side once, alternates order and reports 1,200 paired measurements. It checks report counts in both implementations. Payload differences are JSON bytes before compression. This local measurement excludes networks, production database latency, chart assets and rendering. Empty searches issue one additional bounded public-square aggregation. Populated searches can read the featured record and possible catalog matches. Keep running the UI and performance scripts on a real browser as well.
