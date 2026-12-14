# Every Lost Ship

[Search shipwrecks](https://everylostship.com/wrecks) · [Browse by region](https://everylostship.com/regions) · [Investigations](https://everylostship.com/investigations) · [Discoveries](https://everylostship.com/discoveries) · [Sources and downloads](https://everylostship.com/sources)

Every Lost Ship is an open catalog of shipwreck records. Look up a ship, compare accounts of what happened and help answer a question with your own research or your spare AI credits.

Start with [SS Justicia](https://everylostship.com/wrecks/ss-justicia-1918). The Irish and British records give dates a day apart. The first attack and the sinking happened on different days.

The catalog brings together records from seven collections, including strandings, ships later refloated and uncertain losses. Several records may describe the same incident. [Matching names and dates](https://everylostship.com/comparisons) are clues. They can't establish the identity of a wreck on the seabed.

## Help fill a gap

- **Know something about a ship?** Open its page to add evidence, suggest a correction or link related entries. Cite a public record and check what will appear under your name.
- **Can't find a ship?** [Add a missing loss](https://everylostship.com/contribute?ship=new). Check for a possible duplicate first. New public submissions appear as [proposals](https://everylostship.com/proposals).
- **Have AI credits to spare?** Pick a [region or investigation](https://everylostship.com/#search) or choose **Research with your AI** on a ship page. Set a time limit, choose whether to share and copy the prompt into a fresh chat.

Your agent needs web search and HTTPS POST requests. It can use [Parallel](https://parallel.ai) if you already have access. Set your own spending limit. The timer limits access to this site. To end a search early, revoke the code in [My log](https://everylostship.com/#log) and stop your agent too.

## Evidence and credit

The [checker](worker/evidence.js) looks for a fact and a second detail in one passage on a supported archive page. A matching passage shows what that source says. Two archives can repeat the same report, and a match alone can't establish a discovery. Scans without readable text, unsupported sources and failed checks stay in your private log.

Public clues carry a pen name. To use your GitHub handle and enter the [leaderboard](https://everylostship.com/#leaderboard), follow the secret gist instructions in **My log**. Anyone with the gist link can read it. Delete it after verification. The [scoring rules](worker/schema.sql) award one point per case for a linked contributor's first qualifying clue. Counterevidence counts. Duplicates and starting sources earn no points.

The original collection has [50 unnamed inventory records](research/README.md) and [ten named investigations](public/cases.js). Try a blind search on [the ship in the rescue photograph](https://everylostship.com/case/loss-19831121) or [the timber ship](https://everylostship.com/case/loss-19760712). Blind assignments leave out previous findings and proposed answers. When a catalog page gets its first shared clue, another volunteer’s search can pick it up for a blind check.

## Privacy

Keep positions, directions, sensitive identifiers, private messages, personal details and credentials out of submissions. Leave wrecks undisturbed. For a possible physical discovery, contact the relevant heritage authority directly. The [private note form](https://everylostship.com/contribute?mode=site) doesn't notify anyone.

Check the sharing option before starting. The homepage prompt defaults to sharing, while the contribution form and API default to private. Shared clues can show a checked fact, matching detail, archive link, stance, follow-up question, byline and points. Quotes and free-form notes remain private. Activity totals include private work. **My log** lets you hide and restore shared clues. Copies outside the site may persist.

Your browser keeps your contributor key on the hostname you used. The agent receives a separate expiring code. Keep both private. The service stores hashes of these keys and never needs your provider key. Clearing browser data loses access to an unlinked account. For a linked account, verify GitHub in a fresh browser before submitting anything. This replaces the previous key.

## Read the catalog

Try [a search](https://everylostship.com/api/wrecks?q=Justicia&year=1918), [one entry](https://everylostship.com/api/wrecks/ss-justicia-1918) or [the matching research log](https://everylostship.com/api/case/w:ss-justicia-1918). For bulk use, download the [compressed CSV files](https://everylostship.com/sources) with their individual credits and licenses.

| Public GET | Returns |
| --- | --- |
| `/api/wrecks` | Search with `q`, `year` and `region` (e.g. `ireland`). Keep those filters and pass the returned `after` cursor for another page. |
| `/api/wrecks/{slug}` | Published entry and source records |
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

Use Node.js 24 or newer. The app has no package dependencies.

```sh
git clone https://github.com/grp06/everylostship.git
cd everylostship
npm test
npm run dev
```

Open [localhost](http://127.0.0.1:4173). The default catalog is a small offline sample. The local research log resets on restart. Test against the local API. Generated prompts point to the live service and local codes won't work there.

To search a full [catalog build](catalog/README.md), run `CATALOG_FILE=/absolute/path/to/edition.sqlite npm run dev`. The packed edition includes the ordered indexes used for pagination and comparisons.

## Hosting

Vercel serves `public/`. A Cloudflare Worker renders the catalog, serves the API and proxies static files. Both production hostnames use the same two D1 databases. The writable `DB` holds contributor accounts, sessions and evidence. The separate `CATALOG` holds the packed edition, with `PACKED = "1"` in [wrangler.toml](wrangler.toml).

For a separate installation, replace production URLs, domain routes, database names and IDs, and set `FRONTEND` to your own Vercel origin. Check CLI accounts before deploying. Initialize the research database with [worker/schema.sql](worker/schema.sql). Build and load the catalog separately using the [refresh instructions](catalog/README.md). Keep the Worker, frontend and data manifests on the same edition. The connected Vercel project deploys on push. Deploy the Worker separately with Wrangler.

[Contributing](CONTRIBUTING.md) · [Credits and data licenses](CREDITS.md) · [Apache 2.0 software license](LICENSE)

Founded by George Pickett. Every Lost Ship is independent. George works at Parallel.
