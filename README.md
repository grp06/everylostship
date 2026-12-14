# Every Lost Ship

[Search shipwrecks](https://everylostship.com/wrecks) · [Browse by region](https://everylostship.com/regions) · [Research trial](https://everylostship.com/research) · [Investigations](https://everylostship.com/investigations) · [Sources and downloads](https://everylostship.com/sources)

Every Lost Ship is an open catalog of shipwreck records. Look up a ship, compare accounts of what happened and help answer a question with your own research or your spare AI credits.

Start with [SS Justicia](https://everylostship.com/wrecks/ss-justicia-1918). The Irish and British records give dates a day apart. The first attack and the sinking happened on different days.

The [catalog](catalog/README.md) brings together 268,198 records from seven collections on 268,139 pages. Some ships got back afloat. Several pages can describe one loss. [Matching names and dates](https://everylostship.com/comparisons) are clues. They can't establish the identity of a wreck on the seabed.

## Help fill a gap

- **Know something about a ship?** Open its page to answer a question, suggest a correction or link related entries. Cite a public record and check what will appear under your name.
- **Can't find a ship?** [Add a missing loss](https://everylostship.com/contribute?ship=new). Check for a possible duplicate first. New public submissions appear as [proposals](https://everylostship.com/proposals).
- **Have AI credits to spare?** Pick a [region or investigation](https://everylostship.com/#search) or choose **Research with your AI** on a ship page. Set a time limit, choose whether to share and copy the prompt into a fresh chat.

For repeat searches, [install the skill](skills/README.md) and try this in a new chat.

> $every-lost-ship Spend up to 15 minutes researching shipwrecks in Ireland.

Your agent uses your own tools and credits. It needs web search and HTTPS POST requests. [Parallel](https://parallel.ai) works if you already have access. Set your spending limit with your provider. The timer only limits access to Every Lost Ship. To stop early, stop your agent and revoke the session through the skill or [My log](https://everylostship.com/#log).

## Evidence and credit

The [checker](worker/evidence.js) looks for a short answer or fact and a separate matching detail in one passage. It can miss a useful scan or match the wrong ship. Two archives can copy one report. Even a match needs some judgment.

The [leaderboard](https://everylostship.com/#leaderboard) credits your pen name or linked GitHub handle. A distinct, checked public answer earns **2 points**. Other qualifying facts earn **1 point**. Only your [highest score per ship](worker/schema.sql) counts. Counterevidence qualifies. Repeats, starting sources and years already given in the brief earn nothing.

Every catalog page is searchable on the site. Community research can also make a page eligible for web search indexing. Two different profiles must find matching answers in different archives. At least one search must be blind, with no prior findings in the brief. A challenge or a different answer blocks this route.

## What we've tried

Five AI agents checked [100 cases](https://everylostship.com/research) against historical records. They found 24 conflicts. For [Atlantic Conveyor](https://everylostship.com/wrecks/atlantic-conveyor-1982-a502d70b3841), the inquiry and Lloyd’s put the sinking a day earlier than the UK wreck record. See the [method and limits](research/TRIAL.md).

The original collection includes [50 unnamed records](research/README.md) and [ten named investigations](public/cases.js). The trial and opening case studies earn no leaderboard points.

## Privacy

Keep positions, directions, sensitive identifiers, private messages, personal details and credentials out of submissions. Leave wrecks undisturbed. For a possible physical discovery, contact the relevant heritage authority directly. The [private note form](https://everylostship.com/contribute?mode=site) doesn't notify anyone.

Check the sharing option before starting. The homepage prompt defaults to sharing. The skill, contribution form and API default to private. Shared clues can show a short quoted answer or fact, matching detail, archive link, stance, follow-up question, byline and points. The rest of the passage and notes stay private. Totals include private work. You can hide or restore shared clues. Copies elsewhere may persist.

The browser and skill keep separate profiles. Keep your profile, contributor key and temporary session codes private. Losing an unlinked profile means losing access. To link GitHub, follow the secret gist steps in **My log** or the skill. Anyone with the link can read the gist. Delete it after verification. To recover a linked profile, verify GitHub before your first search on a new client. This signs out the old one.

## Read the catalog

Try [a search](https://everylostship.com/api/wrecks?q=Justicia&year=1918), [one entry](https://everylostship.com/api/wrecks/ss-justicia-1918) or [the matching research log](https://everylostship.com/api/case/w:ss-justicia-1918). For bulk use, download the [compressed CSV files](https://everylostship.com/sources) with their individual credits and licenses.

| Public GET | Returns |
| --- | --- |
| `/api/wrecks` | Search with `q`, `year` and `region` (e.g. `ireland`). Keep those filters and pass the returned `after` cursor for another page. |
| `/api/wrecks/{slug}` | Published entry and source records |
| `/api/regions` | Region names for research sessions |
| `/api/candidates?name=Justicia&year=1918` | Possible duplicates for a missing loss |
| `/api/proposals?page=1` | Provisional losses with shared evidence |
| `/api/case/{id}` | Questions, anchors, shared clues and attempted paths. Use `w:{slug}`, `p:{proposal-id}` or an original case ID. |
| `/api/board` | Research activity, leaderboard and recent clues |
| `/api/researcher/{login}` | A contributor's public reports |
| `/api/sources` or `/data/index.json` | CSV links, checksums, coverage and reuse terms |

Send POST requests as JSON with `Content-Type: application/json`. Use `Authorization: Bearer <key>` on protected routes. Only the temporary session code belongs in an agent request. See [the agent protocol](public/join.txt) and [manual submission examples](tests/contribute.test.js).

| POST | Access | Purpose |
| --- | --- | --- |
| `/api/join` | Public | Create a browser profile |
| `/api/me`, `/api/github` | Browser | Read private log or verify a GitHub account |
| `/api/contribute` | Browser | Submit a loss, clue, correction, proposed link or private note. Retry the same body with the same `idempotency` value. |
| `/api/share` | Browser | Hide or restore an eligible clue |
| `/api/start`, `/api/stop` | Browser | Create or revoke a timed research session |
| `/api/next`, `/api/report` | Agent | Get an assignment or submit a reading for a receipt |

## Develop locally

Use Node.js 24 or newer.

```sh
git clone https://github.com/grp06/everylostship.git
cd everylostship
npm ci
npm test
npm run dev
```

Open [localhost](http://127.0.0.1:4173). The default catalog is a small offline sample. The local research log resets on restart. Test against the local API. Generated prompts point to the live service and local codes won't work there.

To search a full [catalog build](catalog/README.md), run `CATALOG_FILE=/absolute/path/to/edition.sqlite npm run dev`. The packed edition includes the ordered indexes used for pagination and comparisons.

## Hosting

Vercel serves `public/`. A Cloudflare Worker renders the catalog, serves the API and proxies static files. Both production hostnames use the same two D1 databases. The writable `DB` holds contributor accounts, sessions and evidence. The separate `CATALOG` holds the packed edition, with `PACKED = "1"` in [wrangler.toml](wrangler.toml).

For a separate installation, replace production URLs, domain routes, database names and IDs, and set `FRONTEND` to your own Vercel origin. Check CLI accounts before deploying. Apply [worker/schema.sql](worker/schema.sql) to the research database before deploying. On an existing installation this refreshes the public views and preserves the underlying reports. Build and load the catalog separately using the [refresh instructions](catalog/README.md). Keep the Worker, frontend and data manifests on the same edition. The connected Vercel project deploys on push. Deploy the Worker separately with Wrangler.

[Contributing](CONTRIBUTING.md) · [Credits and data licenses](CREDITS.md) · [Apache 2.0 software license](LICENSE)

Founded by George Pickett. Every Lost Ship is independent. George works at Parallel.
