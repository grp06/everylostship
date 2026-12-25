# Every Lost Ship staging

[Private site](https://everylostship-staging.gpickett00.workers.dev/) · [Harbor watch](https://everylostship-staging.gpickett00.workers.dev/ops)

Use the invited Google account. The operator has access to Harbor watch. Reader accounts can use the map, their own research, sharing and agent handoff. To invite a reader, include their verified Google email in the comma-separated `ACCESS_EMAILS` secret and ensure that the separate testing client permits the user. Changing the list invalidates existing browser roles. Users must sign in again. Revoke active grants separately.

## Isolation

The Worker serves the project with a separate entry point, staged assets, a dedicated sign-in client, and separate catalog and research D1 databases. Staging has no live domain, Vercel binding, production research, or paid Parallel key. The catalog is a snapshot. Subsequent changes by other worktrees are independent.

Only the sign-in shell, the sign-in flow and the generic agent instructions at `/coast.txt` are intentionally readable without an invitation. The site rewrites application links to the staging origin. Research agents can only send temporary tokens to same-origin task POSTs. Static assets and read APIs pass through the access check. Smoke tests use two random secrets. A reader key alone cannot operate the dashboard or act as a signed-in researcher.

The existing public configuration in `wrangler.toml` belongs to the live site. **Do not run bare Wrangler deploy commands.** The release commands here generate a separate config under `.staging/`. They compare the account subdomain, Worker, known deployment and database names and IDs before deploying. The staging entry point rejects a different origin or Google client. Secrets, checkpoints, exported data and test identities are excluded from source bundles. Keep the original private `.staging/` directory with this worktree and protect its backups. Do not distribute that directory.

## Operator controls

1. Use the filter to find an account, grant or published record by alias or ID. Published records can also be searched by source. Only the first 100 matches per list are shown.
2. **Withdraw** hides a contribution through the existing publication mechanisms. Dependencies cease to appear when their source disappears. The original private entry stays in the owner’s notebook. A hold blocks the same record from being shared again. Lifting a hold permits a new sharing decision by the owner. Review distinct duplicates separately.
3. **Revoke** permanently stops an individual grant. **Suspend** ends browser sessions, stops grants and prevents sign-in for that account. Restoration permits a new login. It does not resume stopped grants or remove public contributions.
4. **Pause research** blocks new research writes and agent requests while keeping operator access, reading, stopping grants and sign-out available. In-flight requests may finish. Review the reason and target in the audit log after each action.
5. Paid checks are disabled. The effective provider cap is the lower of the deployment ceiling and the dashboard setting. Both are zero here. The reservation path also enforces the existing six-check daily limit per person and explicit consent. Limits only govern requests made by the service. A volunteer’s external tools have their own billing.

## What the numbers mean

- Visit and return events follow the existing opt-out, GPC and DNT settings. They are counts of homepage loads and later-day browser returns. They cannot identify unique people or measure individual conversion. The private preview uses same-origin credentials for the gate. The event table retains just UTC date, event and count.
- The dashboard displays seven UTC calendar days. A finished run means a run with at least one finished assignment in the period. Researcher counts use distinct accounts starting runs. Shared investigations and questions with multiple public authors are current all-time counts. Withdrawals affect public totals. Browser and release tests contribute to staging traffic. The review panel does not expose private drafts, sign-in emails, agent tokens or source excerpts.
- The last 24 hourly buckets report response status, estimated p95 time to headers, application cache hits and D1 row metadata. Requests are grouped by a fixed route family. The scheduled job prunes metrics older than 30 days. Aggregates are best effort. Provider billing and access logs are separate. Dashboard costs use illustrative rates for measured requests and D1 row activity, excluding CPU, background writes, assets, subscriptions, external searches and allowances. The sequential probe adds one estimated metrics write per request. Neither figure is an invoice.
- The isolate cache contains four unfiltered public catalog projections and the read-only list of priority question keys and categories, keyed by release. Filtered results, investigation data and authorization are never reused. The world summary table is derived from the same atlas edition.

## Research library in the private preview

Use one immutable database per library edition. The library contains the public [historical records](../research/documents/README.md). Its binding is separate from both researcher notebooks and atlas data. The release checks the manifest, all 13 counts, indexes, the priority list and an official citation before touching the writable schema.

On a fresh preview, or when adding this edition to the older two-database preview, use the following commands after staging authentication is set up. Keep the original protected target and version history. The first command only adds the missing edition on an established preview after it confirms ownership of the active release and both previous database IDs. It will not adopt a same-name database. The second imports only an empty unbound database from the pinned edition. It fails closed on an unexpected export hash. A repeated install verifies the already populated copy. Choose a new binding name and digest for a future edition.

```sh
node ops/cloud.mjs create
DOCUMENT_INDEX_FILE=index.sqlite node ops/library.mjs install
node ops/library.mjs check
```

After deployment the sign-in gate is checked on the question queue, the record page, its brief and the linked opportunity. An authorized read must agree on the vessel, year and first-party report through the opportunity, question key and ship slug. The provider allowance on this site remains zero. This test creates no search grant and performs no delegated query. `node ops/release.mjs verify` and the automatic rollback routine use the binding inventory of the release being checked. `node ops/smoke.mjs smoke` requires the current edition.

## Release commands

Run from the project root with Node 24, Python 3, sqlite3 with FTS5, and an authenticated Wrangler 4 installation. The rehearsal used Wrangler 4.173.1. Set `WRANGLER` to its JS entry point if not on PATH. Browser tests use `playwright-core` and `TEST_BROWSER` pointing to a Chrome executable. The workerd suite uses `ELS_RUNTIME_MODULES` pointing to the directory containing Miniflare and esbuild. The catalog tests need the public SQLite files and the two compressed imports.

```sh
npm ci --ignore-scripts
npm test
node ops/load.mjs 300
node ops/release.mjs dry
FULL_CHECKS=1 node ops/release.mjs deploy
node ops/release.mjs verify
node ops/signin.mjs
node ops/browser.mjs
node ops/library-browser.mjs
node tests/staging-probe.mjs
```

The local load comparison runs two identical warm bursts on SQLite. It checks response equivalence and grant counts. It models no network or provider latency. The remote probe makes 20 sequential requests. The browser check creates a temporary test identity, signs in using a ten-minute test session, exercises real grants, removes the test identity and grants, and leaves aggregate events, audit entries and any new empty geographic cells. The library check links the queue to an indexed report and retries an unfiled private assignment on mobile. It removes its test reader without creating a historical report. The separate sign-in check renders Google without submitting a personal credential. The automated credential callback uses a locally signed fixture.

Provisioning was completed once. For a new, empty staging account matching the pinned configuration, run `node ops/cloud.mjs create` with `ADMIN_EMAIL` set, `python3 -B ops/catalog.py`, then `node ops/target.mjs catalog`. Existing resources cannot be adopted by a fresh checkout. Recover the private target manifest, version history and secrets from the existing worktree instead. The catalog import refuses unexpected tables, checks the fixed edition counts and skips an existing catalog. For a new edition, build and validate a separate database before changing the pinned binding.

Deploy runs the backend, atlas and world suites and a dry build. `FULL_CHECKS=1` also runs local D1 and browser suites, including a complete snapshot import into an isolated local Worker. It checks the research log UI and the offline mixed-client exercise. It checkpoints both D1 databases, verifies a local restore of the research export on subsequent releases, validates migration history, applies pending SQL, and checks foreign keys. Append migrations to the ordered list in `ops/migrate.mjs`. Editing historical migrations fails closed. Use backward-compatible additive changes so the previous Worker can run against the upgraded schema. Smoke tests run after deployment. A failed smoke test triggers a switch back when a previously verified version is available.

## Check a restored campaign

Backups with the `campaign-roots` migration automatically run the independent campaign check. To check one trusted local copy again, use `node --no-warnings ops/campaign-audit.mjs /path/to/restored.sqlite` with Node 24. Use a consistent backup under the same access restrictions as the database. The command opens it read-only, runs in one transaction and prints counts only. Exit 0 means the history and the current projections agree, 1 means a difference, 2 means an incomplete check. Preserve the original backup on failure. Compare against a second restore and investigate before releasing. Never repair by editing past receipts.

The replay follows assignments through completed reports and URL and passage hashes. It reconstructs public copies, publisher holds, distinct readers and publications, incident dates paired with areas, disagreements, contributor credit and net ledger balances. It uses the saved readings. A clean result cannot certify that a document was true, is still online or was interpreted correctly. It also cannot detect a coordinated rewrite of the original history and every derived record. Keep release backups separately.

## Recovery

- To switch the staging Worker, run `node ops/release.mjs rollback`. It selects a different previously verified version and repeats smoke checks. Inspect `.staging/versions.json` before acting. Cloudflare restores versioned secrets and assets with the code. Check access policy and credential rotation before switching. The command leaves D1 untouched.
- If propagation is uncertain, first run `node ops/release.mjs verify`. Never redeploy simply because a shell stopped after a successful upload.
- To rehearse a database restore, run `node ops/recovery.mjs`. It creates an unbound random database, checks a Time Travel restore and removes only that database.
- A real D1 rewind discards newer changes. Pause writes, inspect the correct database ID, capture a fresh backup and reconcile later work before authorizing a rewind. Recovery bookmarks are in `.staging/recovery-*.json` and expire with the Cloudflare plan. The mode-0600 `snapshot-*.sqlite` files are verified local copies intended for offline recovery, not direct D1 SQL imports. Keep copies securely off-device before any public rollout. Rebuild the public catalog from its pinned public inputs if needed.
- Production promotion is deliberately separate. A public release needs a reviewed public entry point, a private operator gate, its own bindings, fresh backups, and the latest changes from the other worktrees. No command in this workflow promotes to production.
