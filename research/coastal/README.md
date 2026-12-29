# Coastal discovery

The atlas can answer two different questions. Which public chart squares overlap this search? What could I read or investigate about this place? Only the first answer controls the reports, map, filters and totals.

## Newspaper and archive pass

This pass deliberately researched the places in `empty.json`. Across its
100 fixed circles of 25 km, the previous release had **six list mentions**
of an incident at a town in scope. The new release has **86 local sources**
with a title, publisher, original link and a locator such as a page, heading
or paragraph. Eighty of 94 searches with no incident mention gained an
account. Each of the original six gained one too. Only three appear to cover
the same vessel as the earlier mention. The other three involve different
events. One crosswalk was wrong. The Tarrafal on Santiago in the draw had
inherited a [namesake on Santo Antão](https://www.scubago.com/en/explore/divesite/ss-marcar-122229).
The old link is gone. The comparison keeps all six prior mentions.

| Evidence returned in the original 100 | Places |
| --- | ---: |
| Incident involving one vessel | 68 |
| Group of vessels in one event | 5 |
| Rescues, breakdowns, distress or disappearance | 8 |
| Archaeology, possible wreck or unknown loss date | 5 |
| No account passing review | 14 |

Thirty accounts describe events before 1950, including approximate dates and
archaeological evidence. Sources include the digitized press in Trove, the
Library of Congress, Korean and Florida newspaper archives, ten Lloyd’s
casualty returns, inquiries, maritime museums, regional histories and recent
local news. Access to a page can depend on the archive, browser or library.
The previous release had a substantive citation in 92 circles. All 100
now have one. For the 14 still without an account, the atlas links to
background material. For Qandala the [Somali Studies
archive](https://arcadia.sba.uniroma3.it/handle/2307/5443) supplies an 1880
view of Qandala from the water. Amadou Saine’s [2016 Gambian fisheries
survey](https://www.mofwr.gm/download-file/8dc063ee-c38e-11e9-b2ca-02e599c15748#page=20)
documents the landing at Kerewan Bridge, printed pages 15–16. Both require
the gazetteer identifier, name and country for a named town in the circle.
Both appear as maritime history. The report grid and all mapped totals stayed fixed.

Of the 73 vessel incidents, 25 predate 1950. The ten original Lloyd’s
readings and the 18 citations added to list entries overlap. A source may
describe a different vessel at the same port. A second citation alone
does not establish a second casualty.

### Rules for a local account

* `worker/coastal-accounts.json` is an editorial index, sorted by latitude.
  Review the source for the event, a place and a usable reference. Check
  spelling variants, historical names and multiple places with the same name.
  Keep conflicting dates and uncertainty in the text. A salvage or rescue can
  supply its own locality. Never infer a sinking from distress or disappearance.
  Exclude an investigation office, a voyage endpoint alone, a broad gulf
  or a search route. The report of a boat near Arop was too close to the
  boundary to resolve from the map. A geographic conflict also ruled out a
  candidate off Vohémar.
* The first two numbers are coarse search anchors for the **named locality**.
  They are editorial approximations. The nearest eligible source inside
  the actual radius can appear in another search. The rule uses no benchmark
  identifiers. The place may be a wharf, village or harbor. Neither the grid
  nor the API exposes a casualty position for an account. An approach offshore
  may extend beyond the circle. The Worker adds an account only to the
  first unfiltered page of a circle without a mapped report or a curated
  reading.
* Editors selected the 86 readings with this draw in view. Their availability
  measures editorial coverage of these gaps. It cannot estimate coverage at a
  new center. The other five cohorts have zero new accounts. This pass supersedes
  the original long-tail table below for `empty` only.

### Follow citations for the other ports

`shipping-notices.py` uses the existing source SHA-256 receipts, dated row,
unique vessel and date, and the superscripts in that vessel’s description.
It only accepts a printed issue within 366 days after the list date, inclusive
of the list date. It prioritizes a HathiTrust scan sequence or a Gale article
identifier over an unlinked newspaper heading. An issue reference attached to
a ship does not independently confirm the town, central claim or location.
A port can be a departure, an intended destination or a mention in an account.
Some articles require library access. The user can always inspect the pinned
list. The atlas never fetches a paper when someone pans the chart.

Of 1,556 distinct catalog leads, 1,150 have dated newspaper locators
(975 before 1900). There are 178 HathiTrust scan locators, 153 Gale IDs
and 819 print references. Another 18 link to reviewed images of Lloyd’s
[casualty returns](https://archive.org/details/HECCR1890). Each lead counts
once. An issue can serve multiple vessels. In all, 569 incident references
and 599 route references gain a citation across 108 country and territory
codes. This counts entries across the existing port index, never confirmed
incident sites. Article locators follow the shipwreck lists. Most original
issues still need to be checked against the vessel and voyage.

`worker/coastal-returns.json` records the publication year, printed page,
PDF leaf, date at the available precision and a short reading. Check the
vessel, locality, date and casualty against the scan before adding a row.
Use PDF page numbers in deep links. The atlas retains the dated list and
return independently. Three day-level dates differ and one return gives
only the month. At Maragogi the sources disagree by one day. Where several
newspaper citations are available the builder retains one. A reviewed return
takes priority. A later return can describe an earlier event.

Attribution for `worker/coastal-notices.json` and the town and date links
comes from Wikipedia contributors via the World Shipwrecks catalog, CC BY-SA
4.0. See the pinned list revision on each entry and the credits in
`public/data/README.txt`. The original publications retain their own terms.
Source articles, local caches and OCR are excluded from the distribution.

### Replay this pass

Use the test setup below with the same editions. Run from this checkout.
The baseline is the immediately preceding coastal release. The replay checks
all atlas response fields outside coastal discovery in six distinct sets of
100, including the mapped and unfiltered totals.

```sh
export COASTAL_BASE="$(mktemp -d)"
git archive 5d2a330 -- worker public tests research ops catalog package.json | tar -xf - -C "$COASTAL_BASE"
node research/coastal/press.mjs "$COASTAL_BASE/replay.json"
node --test tests/coastal-press.test.js
node tests/coastal-ui.cjs
# Optional, using the two existing pinned caches and an English locale
python3 -B research/coastal/shipping-notices.py "$GEO_LISTS" .staging/town-links-cache
```

| Searches | Local account | New issue or return | With archive link | With no mapped reports and a new issue or return |
| --- | ---: | ---: | ---: | ---: |
| Targeted 100 | 86 | 7 | 2 | 7 |
| Other 500 | 0 | 172 | 47 | 15 |

The last three columns overlap. A search counts only once in each. The 47
include 40 newspaper links plus 7 register citations. A search can have
multiple references. All 600 retained identical atlas results outside
coastal discovery. The linked reference layer travels in the existing response
on both the interactive and shared area pages.

## Long-tail coverage before the archive pass

A location with no editorial entry can still have linked evidence. A 25 km search
can return a cited account, a port mentioned in a voyage, a regional reading,
or a maritime source with an explicit limit and a research question. None of
these can add an incident to the chart. Indexes ship with the Worker. A place
change makes no third-party requests and needs no credentials. No per-location
web search, automatic geocoding of wrecks or live synthesis runs during a visit.

| 100 searches per sample | Mapped both times | Report or source before | After | After excluding port-index-only results | Named report only in a wider search |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fresh coastal towns | 79 | 81 | 100 | 100 | 0 |
| Previously blank searches | 0 | 0 | 92 | 88 | 7 |
| Smaller towns, independent | 74 | 77 | 98 | 98 | 1 |

The baseline is the previous discovery commit `53dba75`. The first two sets
informed the original choice of collections. The smaller towns were drawn after the final data
selection. That release used no town-specific answers. The score requires an
existing mapped report or a specific citation. It excludes generic archive
queries, other towns and all wider searches. It counts broad context. It does
not measure local losses, reader satisfaction or historical accuracy.

* `fresh.json` follows the previous validation draw with a new hash seed.
  Of 21 circles with no reports, 2 now have incident mentions, 1 a route
  reference, 11 wider water or region references and 7 only other maritime
  material. None acquired a new shipwreck marker.
* `empty.json` deliberately samples 100 previous gaps, including towns with
  only a suggested archive query or a search at a larger radius. Among these,
  6 have an incident mention at a town in scope, 4 a departure mention, 42
  a reference to wider waters or the region, and 40 only other maritime
  context (including 4 with just a port index entry). A total of 80 have
  maritime material, overlapping the ship references in 40 cases. Seven more
  have a vessel example exclusively outside the circle. Hongwŏn has a search
  and a count at 200 km, with no linked evidence or named example.
* `small.json` is limited to 5,000–19,999 residents. Of 26 unmapped circles,
  3 already had a lead and 24 now have one. Brejo Grande offers a named
  sample at 100 km. Ban Hat Lek offers a 50 km search and an archive query.
* Draws use public GeoNames centers and a shoreline vertex within 5 km.
  `fresh` retains the 20,000 population floor, regional quotas and 75 km
  separation. `empty` and `small` use a 50 km buffer and a 5,000 floor.
  Each excludes every earlier draw. A country code contributes at most three
  towns per draw. Smaller settlements, islands with no indexed town, and
  open sea remain underrepresented. Never pool the conditional draw into a
  global estimate.

The offline replay compares all six cohorts, 600 centers. It requires exact
equality of the response outside the coastal panel, including chart squares,
first-page reports, filters, totals, geography, studies and questions. It
also keeps the same selected report, earlier readings and wider counts. Each
additional wider example must have one public square, verified to overlap the
new search and miss the first one. `compare.mjs` retains its earlier, narrower
ship-reading metric. The table below describes the original discovery release.

## First discovery release

The unit is one unfiltered first page in a fresh local notebook, with the pinned public editions. Counts are circles out of 100. A study or town question may overlap a circle with reports. In all three samples those existing leads were confined to circles that already had reports.

| Sample | Mapped before and after | Prior study or town question | Question in a report before | Report question on overview now | Report or local account | Report or any linked reading | Empty circles with a verified wider search |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 86 | 7 | 86 | 86 | 100 | 100 | 12 of 14 |
| Additional development | 75 | 3 | 75 | 75 | 86 | 100 | 21 of 25 |
| Fresh validation | 80 | 3 | 80 | 80 | 80 | 82 | 18 of 20 |

A mapped question usually brings an existing report question to the first screen. A few have an additional comparison with a cited source. This measures visibility and availability, not how often people read, contribute or finish the research. The wider search is a new circle. Its count is checked by running that separate query. An archive search, a different town and a wider circle never count as a linked reading.

- `locations.json` freezes 100 hand-selected centers across ten regions, including three featured atlas examples. Tampa Bay uses 40 km. The other 99 use 25 km. This sample informed the editorial work.
- `holdout.json` was drawn geographically. We then researched the 22 gaps in the first pass. It became a second development sample. Its 25 empty circles now include 11 local accounts, 12 wider accounts, one incident mention and one voyage reference.
- `validation.json` was drawn separately to measure generalization, with no location-specific editorial pass. In the first release, of 20 empty circles, one got a regional lead and another a departure reference. The other 18 offer manual archive searches. Seventeen of these 18 also have a verified wider search. Buenaventura, Colombia, has only an archive search. Run the long-tail replay above for the current coverage.

The first two extra draws use the atlas gazetteer and shorelines, a population floor of 20,000, a 5 km coastal vertex test, regional quotas, at most three centers per country code, stable hash order and at least 75 km separation from earlier samples and within each draw. They can include estuaries and city districts. They underrepresent small settlements and do not estimate worldwide coverage or user demand.

## Boundaries and evidence

The first unfiltered page of a circle has an optional `discovery.coastal` payload. It travels in the existing atlas response. No browser or Worker request to an external research service runs on a location change. The shared area page uses the same material. Filtered searches, chart cells and subsequent pages keep their existing scope.

- A mapped question must resolve to a first-page report in this circle. Local history is attached by exact gazetteer identity. An account may describe a rescue, arrival or other local event with no established wreck position. Wider accounts carry their own scope.
- Editorial notes and publisher links live in `sources/` and `report-sources.json`. Only checked catalog pairings in `matches.json` can supply a direct catalog link for a reading. A town does not acquire a marker through a reading. A port of departure or intended destination is explicitly labeled. A possible match in a scanned return still needs review.
- The atlas keeps the normal public-square overlap rules, even at the date line. Wider counts are bounded at 250 km. A different town is a separate search outside the selected radius, within 150 km and in the same country as the first town. Manual archive queries open only when selected. Some publishers limit automated access, require verification or change their URLs. A search template carries no guarantee of a match.
- Each editorial reading includes a question, short summary, dated context, publisher and evidence note. Keep the note with the research copy. The Worker ships the attribution and link without the private review notes. Regional records and town references are adapted from Wikipedia contributors via Tristan Hotham’s World Shipwrecks under CC BY-SA 4.0. See the pinned revision links, `public/data/README.txt` and `public/data/world/index.json` for credits including GeoNames and the cartographic data.

## How the fallback works

* `town-links.py` accepts a reviewed town identity, dated voyage or incident
  clause and pinned revision. Only exact in-circle gazetteer matches qualify.
  A destination is an intention. A departure can be far from the incident.
  An incident mention does not verify a wreck at the town.
* `water-links.mjs` builds a dated reference index for named waters. The
  fallback for a land center requires an atlas boundary vertex in the circle
  (`shores.mjs`) and a town in scope. The ship could be anywhere in the
  named water. Never infer a wreck cell from that relationship.
* For an empty page with no editorial reading, the Worker can also show
  [voyages and coastal records](navigation.md), [ship logbooks](logbooks.md),
  [lights](lights.md) and [charts](charts.md). The chart must contain the
  center in its catalog bounds. Observations and stations use great-circle
  distance to actual indexed points. Logbook entries retain uncertainty.
  Source selection is limited to one per kind. The public data credits come
  from `catalog/export.py` and ship in `public/data/README.txt`.
* `wider.mjs` samples named entries from the existing public grid by half-degree
  tile. The Worker can use one only from a square actually returned by the
  larger search, with matching atlas edition. The response includes the name,
  year when known and page URL. It never includes a new marker, a private
  position or a claim of proximity. The example may be missing even when a
  larger search contains reports. Only the already offered radius changes.

These sources are for research only. Never use the atlas for navigation. In a run with the three new draws, all 354 distinct
URLs among voyage, ship references and maritime entries returned an expected
service or identifier after retries. Checks included list anchors, port
labels and storm identifiers. For a dynamic viewer this can mean only the
application shell loaded. It does not certify the contents of a scan or that
a spelling matches the historical place. Archive search links are excluded.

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
node research/coastal/shores.mjs
node research/coastal/wider.mjs
node research/coastal/holdout.mjs --fresh | diff -u research/coastal/fresh.json -
node research/coastal/holdout.mjs --small | diff -u research/coastal/small.json -
node --test tests/coastal*.test.js tests/tail*.test.js
node tests/coastal-ui.cjs
```

The browser test uses the same Playwright and Chromium setup as `tests/atlas-ui.cjs`. The comparison checks the pinned counts, questions and detail links, source metadata, outside-town destinations and exact wider totals. It does not check whether a remote publisher is currently online. Review changes to the per-location results before updating `comparison.json` with `compare.mjs --write`. Keep the original baseline fixed for the same edition.

For a refreshed edition, review the evidence before regenerating. The regional index uses `node research/coastal/regions.mjs`. The reviewed port references use `node research/coastal/mentions.mjs /path/to/pinned/list/cache` with Python 3 and the cache described in `research/geography/README.md`. Use `--write` on the mentions, build and neighbors scripts to update their outputs in that order. Review any source, date, town, role or catalog mismatch before using the new indexes.

The first five cohorts and the smaller-town draw come from the checked-in
files. Rebuild the source indexes before measuring a new edition. Link checks
and timing apply only to the editions and samples tested.

For the long-tail replay, extract the prior discovery build to a private
scratch directory. Run from the new repository root using the same SQLite
editions. The optional JSON output has one entry per location with linked
evidence and the prior regional roles. No production data or user sessions
are needed.

```sh
export COASTAL_BASE="$(mktemp -d)"
git archive 18fbdf2 -- worker public tests research ops catalog package.json | tar -xf - -C "$COASTAL_BASE"
git archive 53dba75 -- research/coastal/ 'worker/coastal*' worker/atlas.js 'tests/coastal*' | tar -xf - -C "$COASTAL_BASE"
node research/coastal/holdout.mjs --empty | diff -u research/coastal/empty.json -
node research/coastal/long-tail.mjs "$COASTAL_BASE/results.json"
node research/coastal/timing.mjs "$COASTAL_BASE" --tail
```

The gap draw uses only the baseline responses. The replay verifies all 600
areas. The two archives above keep the API from the prior discovery release
on the same base as the integrated build. This avoids unrelated differences,
including a new water identifier on the target branch. The original
pre-integration pair and this replay produced identical coastal benchmark
rows. The old branch is not needed if the commits are available locally.

Timing with `--tail` alternates the earlier and current versions on
the three new draws, after warm-up. These measurements include local SQL
and Worker logic. They exclude chart rendering, remote database time and
network transfers. The enriched search does not add a database round trip
to the previous discovery build. In a local run the median paired change
was +0.04 ms (p95 +0.17 ms). In a second replay on the integrated build,
the median was +0.04 ms (p95 +0.14 ms), including +0.07 ms (p95 +0.16 ms)
for 588 calls without reports. The median response grew by 509 bytes.
Timing varies by host.

To rebuild the dated town and water references, use the original geography
cache described in `research/geography/README.md`. The town supplement also
needs the exact revision receipts in `town-links-revisions.json`. Keep fetched
pages and partial extractions out of git. See the builder headers for the
source order and the separate editorial review step. With those caches in
place, verify the offline rebuilds as follows.

```sh
python3 -B research/coastal/town-links.py "$GEO_LISTS" .staging/town-links-cache
node research/coastal/water-links.mjs "$GEO_LISTS"
node research/coastal/neighbors.mjs
```

## Check navigation overhead

To compare against a clean copy of the chart branch, extract the base outside the source tree. From the root after committing this change, run the following with the same public databases and atlas assets in the current directory.

```sh
before=$(mktemp -d)
git archive ac2b85c -- worker public tests research ops catalog package.json | tar -xf - -C "$before"
mkdir -p "$before/research/coastal"
cp research/coastal/local.mjs "$before/research/coastal/"
node research/coastal/timing.mjs "$before"
```

The original comparison uses the chart code before the first discovery release. The timing script compares the same GET requests with SQLite, warms each side once, alternates order and reports 1,200 paired measurements. It checks report counts in both implementations. Payload differences are JSON bytes before compression. This local measurement excludes networks, production database latency, chart assets and rendering. Empty searches issue one additional bounded public-square aggregation. Populated searches can read the featured record and possible catalog matches. Keep running the UI and performance scripts on a real browser as well.
