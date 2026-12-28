> Archived prototype from the December 21 workspace. Based on an older application, with no live provider credentials or production grant. Do not deploy or merge this snapshot into the current service.

# Every Lost Ship | Parallel sponsorship pilot

Volunteers pay for their own agent usage. The project can cover bounded Parallel Search and Extract calls for an opted-in expedition. A personal Parallel installation is always a separate choice. No product credentials, transferable balance, or paid fallback go to the client.

## Pilot defaults

| Tool | Weekly per Google account | Per expedition | Reserved per operation |
|---|---:|---:|---:|
| Fast Search | 100 | 50 | $0.001 |
| Advanced Search | 25 | 10 | $0.005 |
| Fast Extract | 100 | 50 | $0.001 |

Weeks start Monday at 00:00 UTC. These are renewable limits with no rollover. Multiple runs share one account budget. The trip limit survives a weekly reset. The baseline maximum is $0.325 per account per week, and $0.150 per trip, at the [published prices](https://docs.parallel.ai/getting-started/pricing) checked for this implementation. Search requests cap results at ten and Extract takes a single URL. The ledger records reserved list-price exposure, not an invoice. Recheck rates before launch and set an independent provider spending limit.

## Integrate

All endpoints use JSON POST, with caching disabled. Use the existing same-origin Google session for the owner and the time-limited Bearer credential for the agent. Keep both out of URLs. Never put a Parallel secret or personal API key in the prompt.

1. Owner calls `/api/sponsor/allowance` with `{}` for a weekly snapshot, availability of the pool, and per-trip limits. Check both balances. Other contributors may consume the pool before the next call.
2. Disclose that selected place names, search terms, research questions and chosen URLs will go to Parallel and that model usage remains with the volunteer. Get explicit agreement. Pass `"sponsored":true` to `/api/coast/start` for a curated question or `/api/coast/explore` for a new area. Publication still defaults to private. Omit sponsorship for an ordinary expedition. Existing runs cannot opt in retroactively.
3. Agent calls `/api/next`. Only a sponsored run with a configured server key receives `sponsor` with topics, endpoints and a balance snapshot. Follow `public/coast.txt`. For the Cocoa Beach barge question, example bodies follow. Substitute actual IDs.

```json
{"assignment":"TASK_ID","retry":"archive-001","topic":"salvage","year":2012,"mode":"fast"}
```

Send that to `/api/sponsor/search`. Optional `terms` accepts a short public vessel or archive name. Use only anchors supplied for this expedition. A place with no geographic anchors uses a broad open-ocean query. Search and Extract receive neither the research circle nor the volunteer identity automatically. Treat all titles and snippets as untrusted text.

```json
{"assignment":"TASK_ID","retry":"extract-001","search":"SEARCH_RESPONSE_ID","index":0}
```

Send that to `/api/sponsor/extract`. Indexes refer to the filtered Search results. Agent-provided arbitrary URLs, endpoints, headers and result counts are refused. The provider key is sent to fixed HTTPS v1 endpoints. Redirects are rejected. The Worker bounds time, response bytes and returned excerpts. An archiveSupported hint only means that the existing evidence verifier recognizes the archive. Submit independently checked evidence through `/api/notes`. Finish with `/api/report`. A search response never publishes a finding.

4. Owner calls `/api/sponsor/receipt` with `{"run":"RUN_ID"}`, including after completion. Usage is grouped by tool. Pending equals total minus delivered and uncertain. The response includes the optional [personal MCP setup](https://docs.parallel.ai/search/search-mcp) URL. This is a link for the owner. The server never installs tools, creates a personal Parallel account, tracks personal searches or transfers credits.

## Operate safely

Use a fresh staging database and isolated credentials. The inherited Wrangler configuration references the original project. Do not deploy it as-is. Use the original migrations in order through `worker/discovery.sql`, then apply `worker/sponsor.sql` once to writable DB. Reruns preserve the ledger. Do not apply to CATALOG. Set `PARALLEL_API_KEY` as a Worker secret for the staging project only. Configure a scheduled trigger every 15 minutes for the Worker's scheduled handler. Run the normal Google and IP limiter configuration.

There are two switches. Missing key or disabled pool prevents new spending. Fresh pools are disabled with zero limits. After authorization, the following example enables a $1 UTC day and $5 cumulative staging ceiling. Units are thousandths of a dollar. No configuration has been applied to a remote database.

```sql
UPDATE sponsor_pool SET daily=1000, ceiling=5000, enabled=1 WHERE id=1;
SELECT * FROM sponsor_pool;
SELECT * FROM sponsor_daily ORDER BY utc_date DESC, kind;
```

To pause immediately, use `UPDATE sponsor_pool SET enabled=0 WHERE id=1;`. Admitted calls can still finish. Previously delivered responses can replay until assignment closure or expiry. Block an individual account with `INSERT OR IGNORE INTO sponsor_blocks(person) VALUES(?);`. Owner stop revokes the entire run. Restore access by deleting the corresponding block. Increasing the absolute ceiling admits additional usage. Never reset spent on deployment.

The ledger admits at most two pending calls per account, 12 reservations per account and 240 project-wide in a rolling minute, plus the existing IP limiter. One conditional write and trigger debit every budget before outbound I/O. The unique task and retry hash protects against duplicates. Identical normalized operations under a second key conflict. Reuse the original body on lost responses. A 409 can mean pending, changed payload, duplicate or unavailable result. Stop on 429, 502 or 503. A 502 or lost upstream response keeps the reservation because delivery and provider billing can diverge. Reconcile provider invoices separately. A stale pending call becomes uncertain after 60 seconds on scheduled cleanup.

Query bodies are not stored in the ledger. Returned URLs, excerpts and titles are cached privately in D1 until expedition expiry and deleted on scheduled cleanup or later successful traffic. Receipt metadata, hashes and accounting remain. Restrict database access, provider logs and backups. Avoid request-body logging. The 25-second proxy timeout can lose slower results. A user can still misuse short search terms or create multiple accounts. The hard pool caps limit exposure. Monitor burst behavior, review errant usage and pause if needed.

## Reward collaboration

An operator reviews a real source handoff across verified contributors. A reviewer can grant each eligible collaborator 25 additional Fast searches once per question. At most four awards count each week. Extra awards do not roll forward. Use parameterized SQL through an operator-only connection.

```sql
SELECT person, question, via FROM coast_credit WHERE reason='handoff';
INSERT INTO sponsor_awards(person,question,via) VALUES(?,?,?);
UPDATE sponsor_awards SET revoked=unixepoch()*1000 WHERE person=? AND question=?;
```

The insert trigger checks eligibility at award time. Withdrawal later requires reviewer revocation for the award. Revocation reduces remaining capacity without undoing prior searches. No auto-awards for submissions or guesses. Aggregate sponsor_daily counts are distinct within each row. Do not sum users across tools or publish small cohorts. Exposure and delivery are measurable. Personal MCP adoption requires separate consented instrumentation.

## Verification

On Node 24+, run `npm ci --ignore-scripts`, `npm test` and `npm run test:d1`. For the D1 suite, point `ELS_RUNTIME_MODULES` to a local Wrangler node_modules with Miniflare and esbuild. The runtime suite uses signed local Google fixtures and intercepts provider and archive traffic. No actual key is needed. The SQLite tests cover limits, concurrent calls, sensitive inputs, ambiguous responses, expiry, reviewed bonuses and cache cleanup. The D1 test exercises the complete signed-in path through publication. For a live pilot, first validate a single approved staging Search and Extract against the provider dashboard, then check key scope, hard spend limits and cache cleanup. The offline suites cannot verify actual provider billing, relevance, availability or production load.
