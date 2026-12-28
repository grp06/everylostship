# Every Lost Ship | Discovery backend v4

**A volunteer can start with nothing more than a circle on the map.** No catalog match, existing question or nearby town is required. The backend keeps a record of what people checked, what they found and which conclusions other researchers dispute.

## How an empty area becomes useful

1. Jump to a place or sail there. Zoom controls the view. Choose the research radius separately, from 1 to 250 km. A 25 km starting radius works well for a coastal town. Moving the map never starts a job.
2. Read historical reports, chart counts and public investigations separately. Zero results means the indexes have no matching records. The area may be unsearched or poorly documented.
3. Sign in with Google and start a private expedition. Pick a time allowance. Give only the temporary assignment credential to your own research client. The server never launches inference. The client may use Parallel within the volunteer's budget.
4. Save a sourced observation or record a search attempt and the remaining gap. The owner can publish individual items. A private start creates no public marker. An unsuccessful search can appear as coverage, without adding a wreck or a discovery to someone's profile.
5. A second visitor can join the question, follow the citations, reserve an unanswered request or work blind. A third can challenge a match. Withdrawing a dependency hides the affected public interpretation. Restoring the evidence makes it eligible to appear again.

The end-to-end test starts at Apia, Samoa with a 10 km circle and zero indexed historical or chart results. It uses invented ship reports to exercise the entire flow. The final map still has zero historical records and now shows two shared observations. Nothing from this test is in the shipped data.

## How the backend is organized

| Layer | What belongs there |
|---|---|
| Read-only catalog | The packed historical edition, map index, place names, marine regions and chart counts. Every edition has source metadata. |
| Private expedition | Google owner, scoped agent credential, exact circle, allowed geographic names, mode, assignment, draft evidence and search log. |
| Shared notebook | One question per quarter-degree cell containing a search center. Public observations, coverage, references, requests and interpretations appear here. |
| Identity comparisons | Reversible opinions about two observations or an observation and a catalog page. Each opinion records a dimension, verdict, supporting signals and contributor. |

The cell gives concurrent starts a stable shared question. A circle can intersect several public cells. A visitor may explicitly join one of them. Nearby means the new circle touches that public cell. It does not imply the two private circles intersect. The public API omits the exact research circle. A shared cell and quoted place names still reveal the general area.

The four modes are `explore`, `extend`, `challenge` and `blind`. Reservations give one active researcher the follow-up and let others pursue different methods. An expired reservation can be picked up again. A blind assignment omits the shared brief. A volunteer's client can still read the public website, so this is a research protocol, not a guarantee of independence.

### What counts as evidence

A fact must pass the source and excerpt checks in the agent protocol. The server freezes the available geographic names at the start. A town in the circle can support a reported event association. A broad body of water or a nearby town outside the circle can only support a mention. The quoted location could refer to a departure, destination or witness. Never infer an exact site from it.

When no usable geographic names exist, `allowUnplaced` enables a stricter mention. The checked passage must explicitly name the vessel and give a craft and year. The record remains unplaced. It cannot establish a local incident or a physical site. Where a source fails the checks, save an attempt and explain the gap. The current archive and phrase checks miss some valid reports, especially scans, non-English names and historical spellings.

### Three independent identity questions

| Question | Example |
|---|---|
| Same vessel? | A newspaper uses the ship's former name. A cited register links the two names. |
| Same incident? | Two reports of a grounding might describe different voyages of the same ship. |
| Same physical site? | A wreck found later might be near a different vessel lost on the same reef. |

Candidate suggestions use names, reported former names, dates, craft and event type. A site proposal requires two event observations with a shared place name and distinct known source series that pass the overlap check. Even these sources could share an unrecognized original. The system keeps competing opinions, marks conflicting verdicts contested and never automatically merges catalog pages. A person has one active verdict per unordered pair and dimension. Reversing the pair gives no extra vote. Comparisons earn no points. Existing rewards for useful independent follow-ups still apply.

## Try the extracted bundle

Use Node 24 or newer and run these commands in `everylostship/`. The local server opens `edition.sqlite`, `Atlas.sqlite` and `World.sqlite` together. The research database defaults to memory. Set `RESEARCH_FILE` to a separate writable SQLite file for persistence.

```sh
npm ci --ignore-scripts
npm test
npm run test:atlas
npm run test:world
npm run demo:research
npm run dev
```

Use a second terminal while the server is running. These public requests require no account.

```sh
curl -sS 'http://localhost:4173/api/atlas/places?q=Cocoa%20Beach%2C%20FL'
curl -sS 'http://localhost:4173/api/atlas?place=cocoa-beach&radiusKm=25&band=approach'
curl -sS 'http://localhost:4173/api/atlas?lat=-13.83&lon=-171.76&radiusKm=10'
curl -sS 'http://localhost:4173/api/atlas/coverage'
curl -sS 'http://localhost:4173/api/atlas/world-index'
```

Use `npm run test:world` for the complete offline Apia experiment. See `tests/discovery-flow.js` for the executable three-person transcript and `tests/discovery.test.js` for edge cases. The optional `npm run test:d1` uses Miniflare and esbuild from a local Wrangler installation. Set `ELS_RUNTIME_MODULES` to its node_modules directory when needed.

### Client contract

Read the `atlas` link from a place search result or pass coordinates. The response separates `records`, `geography` and `discovery.nearby`. Display overlapping cells as approximate areas. Show the start action even when all three lists are empty.

After the Google session flow in `ATLAS.md`, send a same-origin `POST /api/coast/explore` with JSON like this.

```json
{
  "scope": { "lat": -13.83, "lon": -171.76, "radiusKm": 10 },
  "minutes": 15,
  "share": false,
  "mode": "explore"
}
```

Add `join` with a visible overlapping question ID to continue it. Keep the returned key out of URLs, logs and public prompts. Use `public/coast.txt` as the agent protocol.

| Action | Endpoint |
|---|---|
| Get the assignment and geographic rules | `POST /api/next` |
| Record an observation or attempt | `POST /api/notes` |
| Add a claim, challenge or request | `POST /api/coast/contribute` |
| Compare records | `POST /api/coast/assess` with assignment, retry, subject, target, dimension and verdict |
| Close the assignment | `POST /api/report` |
| Publish or withdraw as the owner | `POST /api/coast/share` with id and share |
| Find public contributions across notebooks | `GET /api/coast/discoveries?q=...` |
| See candidates, reasons and disputes | `GET /api/coast/resolve?id=...` using an observation ID or `w:slug` |
| Read overlapping work | Follow `book` and `investigations` from the nearby results |

## Coverage in this release

The edition has 268,198 accepted source reports and 268,139 catalog pages. Some pages may describe the same ship. The map now indexes 43,049 reports on 42,999 pages in 15,624 cells, up from 40,274 pages. The additional reports are 2,066 in French waters and 660 South Australian records marked outside protected zones. Nova Scotia and Western Australia still lack compatible mapped positions in these extracts. Unmapped pages remain searchable. No worldwide completeness estimate is available.

The world index adds 70,263 populated places across 245 country and territory codes, plus 295 named marine features. NOAA contributes 17,871 wreck point features across six overlapping chart scales. At Cocoa Beach, a 25 km circle intersects five historical reports and 35 approach-scale chart features. Never sum the scales or treat the chart counts as unique ships. Chart data is unsuitable for navigation or pinpointing sites.

Source downloads and attribution live under `public/data/atlas/` and `public/data/world/`. Preserve source-specific terms. GeoNames cities5000 is CC BY 4.0. The index selects centers and normalizes names. Marine features use rounded Natural Earth polygons. NOAA ENC Direct to GIS point layers are summarized into cells. The public manifests list original URLs, transformations and checksums. The bundle includes no user research database.

## Migration and repeatability

1. Back up both bindings. Stage on copies. For a fresh writable `DB` apply `worker/schema.sql`, `worker/coast.sql`, `worker/research.sql`, `worker/accounts.sql` and `worker/discovery.sql` in order. For an existing v3 database apply just `worker/discovery.sql`. This adds area questions, geographic context and identity comparisons and updates public investigation visibility.
2. Build a fresh `CATALOG` with the matching packed edition's `blocks` table. Import the decompressed `Atlas.sql.gz` and `World.sql.gz` into that same binding. Avoid overlaying the old atlas tables. Keep the previous catalog binding for rollback.
3. Match `PACKED=1`, `WORLD_INDEX=1`, the Google client and allowed origins to staging. Use the matching Worker and public manifests. Verify public reads, owner sign-in, sharing, withdrawal and agent expiry before changing traffic. The old frontend still needs the Google and discovery flows. This bundle makes no production changes.
4. For a repeat build use `python3 -B catalog/atlas.py OUT IE WIKI_GZ UKHO_ZIP EXTRAS` with the pinned inputs in `catalog/README.md` and `catalog/EXTRA.md`. Use `python3 -B catalog/world.py OUT cities5000.zip marine.zip` with pyshp 2.3.1 and the bundled chart snapshots. For a future chart refresh run `python3 -B catalog/fetch_enc.py STAGING_DIR`, review all six bands, then replace the snapshots and rebuild. Live sources change. Check new editions explicitly before revising pinned hashes.

Production concurrency, live archive availability, real-world attribution quality and worldwide recall remain unmeasured. Before a public launch, review source licenses and sensitive-site policies and test the new owner flow against staging Google sign-in.
