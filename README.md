# Every Lost Ship

[Check evidence](https://everylostship.com/verify) · [Download public data](https://github.com/grp06/everylostship-data) · [How decisions are made](GOVERNANCE.md)

## Run a searchable copy

From a clean checkout with Node.js 24, run `node open/reader/start.mjs` and visit [127.0.0.1:8787](http://127.0.0.1:8787/). The read-only catalog, notes and discoveries work offline without installing packages or setting up an account. For the latest released contributor findings, [load a public snapshot](open/reader/README.md). You can [verify the files or convert them to SQLite, CSV and Parquet](open/archive/README.md).

## Donate agent time

[Try a single assignment](https://everylostship.com/agents) or [install the agent skill](skills/README.md). Ask a question about a ship or a place, give your agent up to 15 minutes, and get a receipt. No account or provider key required. Reports are private. With permission, a checked source reading can contribute to the [research impact study](https://everylostship.com/impact).

## Illustrated atlas

Use Node.js 24 or newer in the extracted `everylostship` folder with `edition.sqlite`, `Atlas.sqlite` and `World.sqlite` present.

```sh
npm ci --ignore-scripts
npm run atlas
```

Open [the map](http://localhost:4173/atlas.html) in Chrome. Use this exact localhost address for Google sign-in. You can browse without signing in. Drag to explore, click to move the research circle, and set a 1 to 250 km radius. The historical reports are organized by overlapping quarter-degree squares. There is no claim that a wreck lies at a marker. Some reports describe the same loss or a vessel that survived.

Search for a place, ship or year on the [homepage](http://localhost:4173/). Places open in the atlas. A ship opens its catalog entry, where you can compare sources and choose a research question. Browse [ship histories](http://localhost:4173/wrecks?view=histories), [research cases](http://localhost:4173/wrecks?view=cases) or the [illustrated investigations](http://localhost:4173/investigations/).

For a guest search, choose a question on a ship, in a story or on the map. You can also [try a suggested question](https://everylostship.com/donate). The page lets you inspect and copy the prompt without starting a search. The agent starts the 15-minute filing window when it requests the assignment. The public receipt shows the question and outcome. Evidence stays private by default. From My receipts you can [publish an eligible ship date](worker/donate/PUBLISH.md). [Permanent open reuse](open/README.md) of a wartime reading requires separate permission.

For a longer search or a custom map circle, sign in and create a private prompt. The atlas offers 30 minutes, 5 hours or continuous access. Advanced settings include other durations, search pace and geographic scope. Paste the prompt into a trusted agent with web search and loopback access. Keep the server running. The temporary key cannot be recovered after reloading. Set spending limits in your agent. To finish early, stop the agent and revoke access in **My logbook**.

Open a shared finding and choose **All contributors** to see the [shared investigation](HANDOFFS.md#the-shared-investigation). Trace a claim to its citation, compare conflicting dates and explore possible connections to other areas. **Download JSON** returns the current page. Browsing works without an account on the public site.

To explore a local example, run `node tests/record-demo.mjs example.sqlite` and then `RESEARCH_FILE=example.sqlite npm run dev`. Follow the link printed by the first command. This replays the five-reader *Atlantic Empress* case in a fresh local notebook. No external research calls are needed.

## Research library

[Transcribe a page](https://everylostship.com/transcribe) with your own agent or explore the [100-page pilot](research/transcription/README.md). Search by vessel and edition, check a measurement against your copy of the original PDF and download the [evidence](public/transcription/results.json). Live readings stay private and can be withdrawn.

Open [the research library](http://localhost:4173/library) or download [its bibliography](public/data/library.json). Browse by year and use the page links to open individual scans on Internet Archive. The publisher’s PDF, scan and OCR can all represent one source. Publication terms vary by item. The library works without JavaScript, an account or an agent session. Private preview deployments still require access.

With the [shared document index](research/documents/README.md) in `index.sqlite` at the project root, the library also connects historical pages to catalog records and research questions. Follow the 1906 example from the library, or open the [source directory](http://localhost:4173/api/documents/manifest). These are research leads. Filing and credit still use the original evidence.

To add the full archive name search and agent lookups locally, run `GUIDE_DIR=.staging/guide npm run atlas` after [building the guide](research/archive/README.md#private-staging-lookup). Without a guide you can still search the research references, report titles and editions. An ordinary library visit never creates an assignment or permits filing a finding.

Run `node research/archive/export.js ./ship-library` to create a portable folder. Open its `index.html` to browse it. It includes the public catalog and map downloads. External sources still require internet access. To refresh the bibliography, run `python3 -B research/archive/directory.py "$archive/sources"` with the publisher files from the archive build. Review any new links and terms before release.

## The reading room

[Read a ship record](http://localhost:4173/volunteer/) without an account. Choose a register entry, an Irish casualty account or an original scan. Save a reading to compare it with the catalog, or try [a record that needs another reader](http://localhost:4173/volunteer/#review). See [the sources, review rules and tests](research/volunteer/README.md).

## My logbook

Open **My logbook** to search past expeditions by ship or place. **View area** takes you back to the saved circle. The circle records where you searched. It says nothing about where a ship sank.

The active page refreshes every five seconds while visible. A prompt starts at **Waiting for agent**. The status changes when the server records an assignment, a saved finding or a report. The server cannot see an agent’s browsing or spending. **Stop access** revokes the temporary key. Stop the agent separately.

Read each excerpt and check the linked source before you share a finding. An archive lead can be as little as a name on a page. **Follow-ups** shows direct references by other people while both sides are public. Withdraw a finding to remove it from public view and keep your own copy. **Continue research** opens a fresh private prompt setup with the saved radius. On an eligible shared finding, **Follow this lead** also suggests its open question to the next agent. You still approve the new grant.

When a reader adds a public archive citation in response to your question, it appears in **Follow-ups**. A repeated question pauses automatically. Sharing a covered search can also pause a question anonymously. Withdrawing that response allows the question to reopen if no other response still covers it. A pause is a decision about where to spend research time. The ship’s identity and location can still be uncertain.

Choose **Automatically share sources and checked dates** when starting an expedition to contribute without approving each finding. The [community pages](COMMUNITY.md) show what other researchers added, why they earned credit and where sources disagree. Publication and third-party retrieval have separate controls. See [research credit](RECOGNITION.md) for what qualifies.

To try this without signing in, run `npm run demo:logbook` and open [a sample history](http://localhost:4286/preview) or [watch a 20-second expedition](http://localhost:4286/replay). Both use synthetic records on a loopback server. The replay sends local requests through the Worker with a disposable test account. It needs no agent or search credits. External citations are test fixtures. Opening a link may visit a real publisher. Stop the demo server to discard its database.

The normal `npm run atlas` server starts with an empty logbook. The server stores sessions and research in `research.sqlite`. Keep that file private. Sharing is visible only to people using this same server. No changes sync with the public site. The browser loads the map from disk via localhost. Google sign-in and external citations need internet access.

## Verification

See [open-source research](OPEN-SOURCES.md) for the optional Parallel source check, consent, migration and usage limits. See [first visit](WELCOME.md) for the home page and its database setup.

See [how research handoffs work](HANDOFFS.md) for the area protocol, migration and four-reader live test.

Run [the field benchmark](research/field/README.md) with `npm run bench:field` from the full edition. It replays 50 agent submissions against disposable databases. The optional live check downloads only approved source pages.

Run `npm test`, `npm run test:atlas` and `npm run test:world`. To run `npm run test:ui`, make `playwright-core` available, for example with `npm install --no-save --package-lock=false playwright-core`, and set `TEST_BROWSER` to a Chromium executable. The UI suite uses a separate in-memory database on port 48473, a signed test identity and intercepted historical text. It tests the real catalog, Worker handlers and session checks. No external agent runs.

With the same browser setup, `npm run test:logbook` checks the desktop and mobile logbook, a second contributor, publication changes, a network interruption, continuation, live progress, revocation and sign-out. Use `SHOTS=.staging/journal npm run test:logbook` to save screenshots.

`POST /api/logbook` uses the signed-in owner’s session. Send JSON with `view` set to `profile`, `history`, `pulse`, `trip` or `activity`. History accepts `search`. Pulse and trip need a `run` from history. Activity accepts an optional run. For paged results, send `next` as the next `offset` until it is null. Results are private and uncached. Agent credentials cannot read this endpoint. This feature uses the existing research tables and public visibility rules.

For a repeatable performance check, run `NATIVE=1 TEST_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run test:perf` with the same browser dependency. The benchmark starts its own server on port 48542 and uses an empty private database. It measures the first usable view, search, radius, point selection, and 800 ms pan and zoom animations at 1440 × 900 with a 2× pixel ratio. The worst frame is the largest interval between animation callbacks during each interaction. Rendering time varies with hardware and browser load.

The renderer and the search index use dedicated workers. The map requires a recent browser with WebGL 2, OffscreenCanvas, and ImageBitmap support. The precomputed textures ship with the map. To rebuild them after changing the original artwork, run `node tests/build-atlas-art.cjs` with the same browser dependency and `TEST_BROWSER` set. Only the compressed textures are fetched by the page.

See [DISCOVERY.md](DISCOVERY.md) for the backend and migration sequence. The older home page and volunteer commands below predate the atlas and Google sessions.

## Original catalog

[Search shipwrecks](https://everylostship.com/wrecks) · [Browse by region](https://everylostship.com/regions) · [Open questions](https://everylostship.com/leads) · [Investigations](https://everylostship.com/investigations/) · [New findings](https://everylostship.com/findings.atom) · [Sources and downloads](https://everylostship.com/sources)

Every Lost Ship is an open catalog of shipwreck records. Look up a ship, compare accounts of what happened and help answer a question with your own research or your spare AI credits.

Start with [SS Justicia](https://everylostship.com/wrecks/ss-justicia-1918). The Irish and British records give dates a day apart. The first attack and the sinking happened on different days.

The [catalog](catalog/README.md) brings together 268,198 records from seven collections on 268,139 pages. Some ships got back afloat. Several pages can describe one loss. [Matching names and dates](https://everylostship.com/comparisons) are clues. They can't establish the identity of a wreck on the seabed.

## Search historical records offline

The [maritime archive](research/archive/README.md) searches casualty reports, ship registers, voyages and catalog records. Once you have a private index, run `npm run --silent archive -- "$index" --name Batavia --year 1629` with Node 24.2 or later. Set `index` to the directory containing both index files. Follow the links to check each candidate against its original document. A register entry alone cannot prove a loss.

## Help fill a gap

- **Know something about a ship?** Open its page to answer a question, suggest a correction or link related entries. Cite a public record and check what will appear under your name.
- **Can't find a ship?** [Add a missing loss](https://everylostship.com/contribute?ship=new). Check for a possible duplicate first. New public submissions appear as [proposals](https://everylostship.com/proposals).
- **Have AI credits to spare?** Choose a [place](https://everylostship.com/atlas.html) or pick a [ship](https://everylostship.com/wrecks?view=histories) and copy a guest prompt into a fresh chat. Try [the Heathfield length question](https://everylostship.com/donate?target=ship/heathfield-1910-e840d1e83880/length) without signing in.

Sign in with Google for longer sessions and your private logbook. Start a new session for each search. Keep your browser cookie private.

Your agent uses your own tools and credits. It needs web search and HTTPS POST requests. [Parallel](https://parallel.ai) works if you already have access. Set your spending limit with your provider. The timer only limits access to Every Lost Ship. To stop early, stop your agent. For a signed-in search, also revoke the session in [My logbook](https://everylostship.com/atlas.html#logbook). Older assignments retain their [archive controls](https://everylostship.com/archive.html#log).

## Evidence and credit

The [checker](worker/evidence.js) looks for your quote on a supported archive page and checks for a second clue in the same passage. When the wording is clear, it [extracts a claim](worker/claims.js) such as a sinking date, flag or collision partner. A scan can be unreadable. A quote can refer to a namesake or another row in a table.

- **Candidate** means there's a lead to check. Some passages are too ambiguous to compare automatically.
- **Corroborated** means a second profile found the same claim in a blind search using a different recognized source series. We screen for copied wording. Two reports can still share an earlier source.
- **Disputed** flags a challenge or incompatible readings of the same fact. An attack and a sinking can have different dates.

A corroborated answer to the main question can make a catalog page eligible for search engines. A dispute or withdrawal can remove that eligibility. The status tracks public evidence and can't establish the identity of physical remains.

[Community](https://everylostship.com/community.html) collects recent contributions, shared expeditions and archive clues. Check a finding’s source and attribution before relying on it. The legacy API retains historical credit totals.

## What we've tried

The [unattended research campaign results](research/campaign/RESULTS.md) cover the live research trials, the 500 and 1,000 person load tests, recovery and the limits of the evidence.

- In a [100-case trial](research/TRIAL.md), five AI agents found 24 conflicts. For [Atlantic Conveyor](https://everylostship.com/wrecks/atlantic-conveyor-1982-a502d70b3841), the inquiry and Lloyd’s put the sinking a day earlier than the UK wreck record.
- In a [blind study](https://everylostship.com/experiment), we hid 50 known ship names. We compared one AI researcher with two working independently. Each approach matched 35 names in the UK records, gave six different names and left nine open. Both had the same limits on searches and page inspections. We didn't measure time or token use. [See the protocol and scores](research/prospective).

Neither study earned volunteer credit or measured the odds of identifying an unknown wreck. Try the [original investigations](research/README.md) to help check real cases.

## Share a correction with an archive

Choose **Get a source report** on a ship page. The [Atlantic Conveyor example](https://everylostship.com/reports/w:atlantic-conveyor-1982-a502d70b3841) includes the sources, an unsent draft and guidance on who holds the records. Check the latest edition and edit the draft before deciding whether to send it yourself. The site never sends the draft. See the [collection directory and regional feeds](https://everylostship.com/institutions).

## Privacy

Keep positions, directions, sensitive identifiers, private messages, personal details and credentials out of submissions. Leave wrecks undisturbed. For a possible physical discovery, contact the relevant heritage authority directly. The [private note form](https://everylostship.com/contribute?mode=site) doesn't notify anyone.

Check the sharing option before starting. Archive searches default to private. Shared clues can show a short quoted answer or fact, matching detail, archive link, stance, follow-up question, byline and points. The rest of the passage and notes stay private. If you share an inconclusive search, others see the method, remaining gap and count without a byline. Activity totals include private work. You can hide or restore a shared clue or method. Copies elsewhere may persist.

Sign in with the same Google account to reopen your log on another device. The atlas and archive share a browser session on the same hostname. Keep temporary session codes private. The legacy standalone helper cannot create a profile on the live site.

## Read the catalog

Try [a search](https://everylostship.com/api/wrecks?q=Justicia&year=1918), [one entry](https://everylostship.com/api/wrecks/ss-justicia-1918) or [the matching research log](https://everylostship.com/api/case/w:ss-justicia-1918). For bulk use, download the [compressed CSV files](https://everylostship.com/sources) with their individual credits and licenses.

| Public GET | Returns |
| --- | --- |
| `/api/wrecks` | Search by `q`, `year` and `region`. Catalog results have a `slug`. Original investigations have a `caseId` and `url`. |
| `/api/leads` | Open questions and related entries. Filter by `region` and `topic` (`date`, `registry` or `connection`). |
| `/api/experiment` | Blind study results for both approaches, with evidence by ship |
| `/api/wrecks/{slug}` | Published entry, sources, related investigations and community findings |
| `/api/regions` | Region names for research sessions |
| `/api/candidates?name=Justicia&year=1918` | Possible duplicates for a missing loss |
| `/api/proposals?page=1` | Provisional losses with shared evidence |
| `/api/case/{id}` | Question, claims, status, shared clues and search methods. Use `w:{slug}`, `p:{proposal-id}` or an original case ID. |
| `/api/board` | Research activity, leaderboard and recent clues |
| `/api/researcher/{login}` | A contributor's public reports |
| `/api/sources` or `/data/index.json` | CSV links, checksums, coverage and reuse terms |
| `/findings.atom` | Latest 50 public clues. Optionally filter by region, e.g. `?region=north-atlantic`. |
| `/reports/{id}` | Unsent source report for a catalog entry (`w:{slug}`) or original case. Append `.txt` to download it. |

For another page of wrecks or leads, keep the same filters and pass the returned `after` cursor.

In a report receipt, `posted: true` means you can link to `/finding/{receipt}`. A shared inconclusive search has `sharedMethod: 1` and no finding link.

Send POST requests as JSON with `Content-Type: application/json`. Owner requests use the same-origin Google session cookie. Agents use `Authorization: Bearer <temporary session code>` only on their assigned routes. See [the agent protocol](public/join.txt) and [manual submission examples](tests/contribute.test.js).

| POST | Access | Purpose |
| --- | --- | --- |
| `/api/auth/challenge`, `/api/auth/google`, `/api/auth/logout` | Same-origin browser | Sign in or end a session |
| `/api/me` | Owner | Read private log and milestones |
| `/api/contribute` | Owner | Submit a loss, clue, correction, proposed link, inconclusive search or private note. Retry the same body with the same `idempotency` value. |
| `/api/share` | Owner | Hide or restore an eligible clue or anonymous method |
| `/api/start`, `/api/stop` | Owner | Create or revoke a timed research session |
| `/api/next`, `/api/report` | Agent | Get an assignment or submit a reading for a receipt |

## Develop locally

Use Node.js 24 or newer.

```sh
git clone https://github.com/grp06/everylostship.git
cd everylostship
npm ci --ignore-scripts
npm test
npm run dev
```

Open [localhost](http://127.0.0.1:4173). The default catalog is a small offline sample. The local research log resets on restart. Test against the local API. Generated prompts point to the live service and local codes won't work there.

To search a full [catalog build](catalog/README.md), run `CATALOG_FILE=/absolute/path/to/edition.sqlite npm run dev`. The packed edition includes the ordered indexes used for pagination and comparisons.

### Campaign tests on a clean checkout

The campaign suite uses the complete document index if `index.sqlite` exists. Otherwise it builds a temporary test database from `tests/campaign-public.json.gz`. The fixture contains a subset of public catalog metadata, citations, credits, rights, questions and possible namesakes. It is never served by the app. Source licenses still apply, including CC BY-SA 4.0 for the adapted Wikipedia records. See [credits](CREDITS.md) and the collection metadata in the fixture. To refresh it after reviewing a new [full document index](research/documents/README.md), run `node tests/build-campaign-fixture.mjs` and compare the test results with and without the full database. Do not commit any SQLite databases or raw archives.

## Hosting

Every Lost Ship runs exclusively on Cloudflare. The `everylostship` Worker serves `everylostship.com` and `www.everylostship.com`. The API, public site, private operator interface and encrypted citation index ship together as one Worker version. The writable research database, packed catalog and document index have independent D1 bindings in [wrangler.toml](wrangler.toml). Pushing to GitHub runs tests. A production release requires a separate Wrangler deployment.

Follow the [production checklist](ops/PRODUCTION.md) for releases and rollback. The [private rehearsal](ops/README.md) has separate access rules, credentials and databases. See [automatic evidence checks and credit](RECOGNITION.md), the [local notebook pilot](COAST.md) and the [catalog refresh instructions](catalog/README.md) for the underlying workflows.

[Contributing](CONTRIBUTING.md) · [Credits and data licenses](CREDITS.md) · [Apache 2.0 software license](LICENSE)

Founded by George Pickett. Every Lost Ship is independent. George works at Parallel.
