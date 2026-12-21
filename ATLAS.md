# Every Lost Ship | Map and accounts preview

> Historical v3 snapshot. See [DISCOVERY.md](DISCOVERY.md) for current coverage, research in empty areas and migration steps.

This local backend release includes the public catalog, a coarse map index and the research database schema. It has no live user data. Production has not been migrated. The existing website and command-line onboarding still use the earlier owner-key flow. They will need the new sign-in flow before release.

## How it should feel

Sailing gives people a reason to explore places they might never search for. Someone in Europe can also search Cocoa Beach, jump there immediately and see a short optional arrival animation. Changing zoom changes how much coastline they can see. It doesn't change their assignment. The boat is a way to browse. Running an agent takes a separate decision.

Start with a 25 km circle. Let someone move it offshore or adjust the radius. Show catalog leads, local questions and available investigations together. Explain the limits with a sentence like “Five reports mention areas overlapping this circle. Their locations are approximate.” An empty result means we lack coverage. Offer the broader catalog as another way to search. A future seabed layer needs a bathymetry source with its own date, resolution and attribution. It would show depth and terrain. It cannot verify a wreck.

A visitor can read everything shared without an account. They can open a contribution, follow its citations and see what another person challenged. To contribute, sign in, select a particular record or local question, choose a time allowance and decide whether to publish. Default to a private draft. Start returns a temporary credential for that one expedition. A person chooses whether to give this to their own research client. Browsing never invokes an agent or bills a search. Parallel is an optional tool of the volunteer's client. No inference service runs here.

Imagine one contributor finds a grounding report. A second finds a salvage record. A third notices the dates differ. Their notes reference the original sources and the specific earlier observations. A shared request can ask someone to look for the ship's name in a different archive. Contributors can challenge a proposed identity, withdraw evidence and share credit. A refloating can rule out a suspected loss. That is a valuable result.

## What the December 14 edition contains

| Collection | Accepted reports | Reports in map index |
|---|---:|---:|
| Wikipedia shipwreck lists | 221,523 | 12,488 |
| UK Hydrographic Office | 26,253 | 26,252 |
| Ireland | 12,623 | 1,583 |
| Nova Scotia | 4,906 | Unindexed |
| French waters | 2,066 | Unindexed |
| South Australia | 685 | Unindexed |
| Western Australia | 142 | Unindexed |
| **Total** | **268,198** | **40,323** |

The seven feeds cover only part of maritime history. The 268,139 catalog pages include possible duplicates, incidents involving survivors and uncertain accounts. Only 56,160 pages have a broad region. The map covers 40,274 pages in 15,371 occupied cells. The other 227,865 pages remain searchable. The database contains no measure of the proportion of the world's wrecks represented. The three indexed feeds have compatible position fields in the pinned editions. Unindexed feeds may still contain useful location information.

| Search radius around Cocoa Beach | Reports in intersecting cells | Local questions |
|---:|---:|---:|
| 10 km | 1 | 5 |
| 25 km | 5 | 7 |
| 50 km | 8 | 7 |
| 100 km | 16 | 7 |

At 25 km the reports name Elvira Gaspar, Korsholm, Laertes, Ocean Venus and Leslie. The count is by source row. The 7 questions include neighboring towns. Cocoa Beach itself has 4. The pilot recognizes 4 town centers plus Florida and Brevard County as grouping places. Only this pilot has a curated local question queue. Worldwide, visitors can choose a mapped catalog record for a ship-specific investigation. A blank patch of ocean has no automatic assignment.

Map cells are fixed at one quarter of a degree. At Cocoa Beach that is roughly 28 km by 24 km. A circle includes a cell when any part of the cell intersects it. For a small radius a report can lie well outside the circle. Production queries never depend on exact source points, even across repeated requests. Use shaded cells and avoid pinpoint markers. The search center supplied by the user remains out of the public notebook.

## Run this copy

With Node 24 or later, extract the ZIP and run the following in the everylostship directory. The included `edition.sqlite` and `Atlas.sqlite` are the public lookup and spatial data. `Atlas.sql.gz` is the corresponding spatial import. The app starts with a separate empty research database. Set `RESEARCH_FILE` to a new local SQLite path for persistent test work.

```sh
npm ci --ignore-scripts
npm test
npm run test:atlas
npm run dev
```

Try [Cocoa Beach](http://localhost:4173/api/atlas?place=cocoa-beach&radiusKm=25), [world cells](http://localhost:4173/api/atlas/world), [coverage](http://localhost:4173/api/atlas/coverage) and [public investigations](http://localhost:4173/api/investigations) once the server starts. The final endpoint starts empty. The existing site is unchanged. No sign-in page ships with this preview. The live identity check was run with a temporary local callback harness and an in-memory database.

```sh
python3 -B -m unittest discover -s catalog
python3 -B -m unittest discover -s tests
python3 -B -m unittest discover -s research/prospective
npm run demo:research
```

For an offline Worker runtime check, set `ELS_RUNTIME_MODULES` to the node_modules directory of a Wrangler installation containing Miniflare and esbuild, then run `npm run test:d1`. The D1 test signs local fixture credentials and intercepts all external requests. The demo runs separately from the local HTTP service. Its synthetic sources should never enter a live database.

## Public data and API

| Read endpoint | Result |
|---|---|
| `/api/atlas/world` | Counts by five-degree cell. Empty cells are omitted. |
| `/api/atlas?place=cocoa-beach&radiusKm=25` | Nearby records, cells, links to cases, local questions and their shared notebooks. |
| `/api/atlas?lat=28.32&lon=-80.609&radiusKm=25&from=1939&to=1945&source=wiki` | Arbitrary center, whole kilometers from 1 to 250, inclusive source years, optional source and exact type. Year filters exclude unknown years. Filters apply to catalog rows. Questions use town centers. |
| `/api/atlas/coverage` | Source editions, coverage, attribution, licenses, download paths and map checksums. |
| `/api/wrecks?q=Justicia` | Catalog-wide search including records without positions. Follow the record's detail and case links for historical sources and public research. |
| `/api/coast/places?q=Cocoa` | Town search and centers for the pilot. |
| `/api/investigations?question=cb-barge` | Public coastal expeditions, optionally filtered by place or question. |
| `/api/investigations/{id}` | One expedition's visible contributions, linked observations, a graph and a link to the shared question. |
| `/api/coast/book?place=cocoa-beach&question=cb-barge` | Cross-contributor evidence, differences, work queue and progress. |

Local catalog results and investigation lists/details return at most 50 items. Send `after` equal to the returned `next` using the same filters until it is null. A withdrawal changes future reads. A previously downloaded copy cannot be recalled. Reuse of community contributions needs clear contributor terms before a bulk release. The historical catalog is already split into separately licensed files.

`public/data/index.json` covers all seven historical CSV files. `public/data/atlas/index.json` covers the three new map CSV files. Each download retains its source terms. Retain attribution and mark modifications. Honor CC BY-SA for Wikipedia-derived and French adaptations. Follow CC BY and the applicable Open Government Licence for the remaining sources. The license for project code does not relicense the data. Store links and short permitted metadata for external publications. Exclude credentials, user email, private drafts, raw excerpts and exact site coordinates from exports. Coarsening alone cannot protect every sensitive site. Review withdrawals, legal restrictions and high-risk areas before publishing a new edition.

## Google authentication

The dedicated Google Cloud project is `every-lost-ship`. The client is in external testing mode. Its authorized web origins are `https://everylostship.com`, `https://www.everylostship.com` and `http://localhost:4173`. Prefer one canonical site origin because the secure cookies are host-only. The public Google client ID lives in `wrangler.toml`. No OAuth client secret or refresh token is needed. A narrow Google Identity Services content policy applies only at the future `/signin` route.

1. POST `{}` as JSON to `/api/auth/challenge` from the same origin. Pass the returned client ID and five-minute nonce to Google Identity Services in popup mode. The browser retains an HttpOnly challenge cookie.
2. POST the returned `credential` field to `/api/auth/google`, also as same-origin JSON. The Worker checks Google's published signing keys, signature, issuer, audience, authorized party when present, issue time, expiry and nonce. A challenge can succeed once. The app links a digest of the Google subject to a generated alias. It stores neither profile details nor Google tokens.
3. POST `{}` to `/api/me` with the session cookie. A seven-day session can be revoked with POST `{}` to `/api/auth/logout`. The owner sees their recent scopes and coastal investigation links. A public link becomes readable only when an eligible contribution is shared.
4. POST to `/api/coast/start` with a chosen place, question and area, or to `/api/start` with a selected `ship` from the map, `minutes` and `scope`. The server checks that the town center or record cell overlaps the selected circle. A local question still requires place-specific source evidence. An agent receives the saved circle on `/api/next`. The server can constrain what it accepts. It cannot control searches an external client performs.

```json
{
  "place": "cocoa-beach",
  "question": "cb-barge",
  "minutes": 15,
  "mode": "extend",
  "share": false,
  "scope": {"lat": 28.32, "lon": -80.609, "radiusKm": 25}
}
```

Only the temporary run key belongs in the agent's Authorization header. Keep the Google credential and session cookie in the browser. The user can stop a run with POST `/api/stop` and its `id`. Logout revokes the current browser session. Existing expedition keys expire independently. See COAST.md for the contribution and credit rules.

## Release sequence and remaining work

1. Back up the writable database. For a new DB apply `worker/schema.sql`, `worker/coast.sql`, `worker/research.sql` and `worker/accounts.sql` in order. For version 2 apply only `worker/accounts.sql`. Keep the D1 binding `DB` separate from `CATALOG`. Verify a staging copy and foreign keys.
2. Build a fresh packed catalog using the catalog guide. Import the decompressed `Atlas.sql.gz` once into a staging copy of the matching CATALOG edition. This creates the atlas tables and indexes. To reproduce it run `python3 -B catalog/atlas.py OUT IE_FILE WIKI_GZ UKHO_ZIP` from the repo using the exact files in the manifest. It rejects changed inputs. Keep raw files outside the checkout. Publish matching attributed downloads with the catalog edition.
3. Replace the old owner flow in the site and volunteer tools. Production mode disables anonymous enrollment, legacy owner tokens, GitHub account merging and legacy agents. Preserve past contributions. Offer a separate migration with proof of control of both accounts before switching existing users. Avoid automatic linking based on an email or display name. Verify support details, branding, privacy disclosures and Google audience requirements before a public launch.
4. Add a global place index and expand question coverage by region. Prioritize an authoritative US coastal inventory for Florida. Separate a vessel, a historical event, a reported site and a physical identification. Maintain source versions, reversible matches, negative evidence and disputed identities. Record geographic confidence explicitly. Use the fraction of reports with usable place evidence as a coverage metric.
5. Before public deployment, benchmark world aggregations, high-density queries and publication views under load. Cache edition-specific aggregates. Add operational reporting, contributor deletion/export, moderation and abuse review. Google authentication establishes account continuity. It cannot guarantee one account per human or an independent source.

