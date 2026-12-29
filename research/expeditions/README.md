# Long-running area research

Choose a circle in the [atlas](https://everylostship.com/atlas.html), start a research expedition and sign in. The default is one hour in the selected area at Standard pace. Leave automatic sharing off for private research. A checked sharing option allows eligible observations to become public under your alias. Review evidence, stop access and withdraw work from My logbook.

Choose **5 hours** or **Until I stop it** if you want to run longer. Standard asks for one search at a time, Intensive up to three and Maximum up to five, subject to agent support. This controls the request to the agent. Your provider controls actual usage. Choose one of these ways to work with a grant.

* Copy the prompt into your own agent. It must have web and HTTP access. A chat client can decide to end a turn early.
* For repeated rounds, keep a terminal open with Node 24+ and a signed-in Codex CLI that supports ephemeral exec and live web search. From the root of a trusted checkout choose **Run from a terminal** on the prompt screen. For example, with Maximum pace and five hours selected, run

```sh
node research/expeditions/run.mjs --agents 2 --minutes 300
```

Use **Copy temporary key** and paste into the hidden prompt. Use `--www` if the atlas was opened on www.everylostship.com. Never put a key in a command, URL, file or screenshot. Do not run two hosts against the same grant. The host sends the grant only to the selected project origin and refuses redirects. Each CLI child receives instructions, search context and research history without the key or raw search circle. The model provider processes this material, and web queries may include public names, places and dates. Only work with material you can share for that purpose.

## Limits and recovery

- The runner defaults to one worker. `--agents 2` or `--agents 3` requires Maximum. Each worker gets a distinct source track. Set `--model NAME` to choose an available model. Reasoning is medium. The CLI runs in an ephemeral read-only workspace with live web search. It does not require a Parallel key.
- `--turns N` limits completed assignments and `--minutes N` limits local work. `--tokens N` stops between assignments using reported input (including cached) and output tokens. Concurrent calls can overshoot, failed calls can lack usage, and tool charges are separate. Set a provider spending cap first. Never treat these flags as a billing guarantee.
- Ctrl+C stops the local runner. **Stop access** in My logbook revokes the entire expedition. While searching, the host polls for revocation every 30 seconds. The server checks access on writes. The browser may close. The computer and CLI must stay running. There is no hosted background job.
- Continuous access starts with one hour. Requests for the next assignment with less than 30 minutes left extend access to one hour from that request. Polling status alone does not renew. A stopped or expired grant cannot renew. To resume after a crash, stop the previous process and repeat the command with the same key. If the key is lost, open the latest active round in **My logbook** and choose **Reconnect runner**. Copy the replacement into the hidden prompt. This immediately invalidates the previous key and preserves the original scope, consent and deadline. If you lose the response, check the logbook before replacing it again.
- The CLI keeps an atomic mode-0600 checkpoint under `~/.everylostship/` for each expedition. It contains limits, usage, counts, an opaque pending assignment and hashed duplicate markers. It contains no keys, passages, URLs or CLI transcripts. On the same account and machine a restart can tighten the original local caps. Time away counts. The server reconciles closed assignments across rounds and can finish an interrupted assignment from its strongest saved receipt. This may leave unfinished sibling searches behind. Local budgets and deduplication cannot travel to another machine or survive removal of the checkpoint. Remove completed checkpoints when they are no longer needed.
- The runner retries transient errors on status, assignment, note and report requests once, respecting Retry-After and waiting at least a minute on rate limits. Two failures end the current reader loop. With time remaining the CLI can pause for 1, 2, 4 and 8 minutes across up to four restarts, longer when the server requests a delay of up to 15 minutes. It checks authorization and reconciles earlier receipts before resuming any research. Longer outages need a manual restart. Authorization denials and redirects stop it immediately. No local work can renew a stopped grant.
- Each CLI pass gets up to three minutes, reserving time to file. The runner estimates remaining time before another assignment. Authorization errors, missing usable responses after one bounded retry or eight consecutive local assignments without a finding or private lead can end a run early.

## How it works

The project's [area protocol](../../public/coast.txt) and [API notes](../../COAST.md) cover the full interactive workflow. Requests with a pace get another round every eight completed methods. Existing grants without a pace retain their original limits. A round transfers the grant atomically and preserves earlier receipts. Local work stays in the original circle. Expand nearby doubles its radius each round up to 250 km. Worldwide visits 25 km circles around a rotating sample of 20 ports, prioritizing fewer previous visits and less published evidence. Both options require explicit consent on free exploration.

Each assignment can include prior checks, an assigned question, nearby catalog candidates and links to documents. The candidate set is a bounded sample of coarse map cells. Treat names, suggested eras and archive hits as search leads only. Blind assignments skip prior research and catalog hints. The runner checks available archive references for up to two candidates and collects facts and search attempts. The interactive protocol also supports event comparisons and other specialized filings that this runner cannot make.

Each reader's notes go through the normal evidence checks as soon as they arrive. A rejected fact with a citation, locator and excerpt can be retried as a private lead. A private lead earns no automatic public credit. The host keeps the last 24 checks in memory and up to 500 hashed source and passage markers across restarts, then closes the assignment once with its strongest receipt. The logbook distinguishes source matches from unverified leads and blocked checks. Rates cover elapsed time from the first round to the last report, including pauses.

## Review private evidence

In [My logbook](https://everylostship.com/atlas.html#logbook), choose **Review evidence**. Search across area expeditions by ship, place, passage or source. Eligible private records appear first, followed by leads and unread sources. Saved and set-aside decisions are reversible. A decision has no effect on evidence status, points or publication. The same URL may refer to different passages. A second website may repeat the original story.

**Ask an agent to check** prepares a private expedition. Confirm the scope and time, create the prompt and give it to an agent. Only the chosen citation URL and a standard open question are handed off from the lead, on the first assignment. The agent can still see the normal brief and already public evidence. Compare returned passages in the queue and open the recheck to review all its entries. Older records without a saved circle require manual source review. To publish, preview an eligible finding and confirm sharing. Withdraw from the original expedition. A private lead cannot be promoted by marking it saved or by getting another agent to repeat it.

## Reproduce a small pilot

Run `node --test tests/expedition-runner.test.js tests/discovery.test.js` and `npm run test:d1` for offline behavior. For a real trial, provide local edition.sqlite, Atlas.sqlite, World.sqlite and index.sqlite in the repository root. Set `GUIDE_DIR` to the unpacked guide directory with compressed shards to enable archive lookup. The trial uses read-only catalog inputs, an isolated in-memory Worker and a synthetic owner. No project submissions leave the machine. Live web research uses your signed-in CLI allowance.

```sh
node research/expeditions/trial.mjs --site apia
node research/expeditions/trial.mjs --site apia --pace maximum --agents 2 --turns 2 --seconds 240 --live
```

Without `--live` this checks the first assignment without starting the CLI. Sites are `harbor`, `apia` and `whitby`. The trial grants 15 minutes and defaults to a five-minute observation window and at most three assignments. Optional `--output /private/path/new.jsonl` creates a new owner-only file of private notes for citation checks. Use a directory outside the checkout. See [pilot results](PILOT.md) for the comparison and its limits.

Add `--interrupt` to a live trial to simulate losing the first note receipt, rotate the key, check the old key is denied and resume from the saved note. The trial compares the queue count with sourced receipts and verifies zero publication. Use `node tests/evidence-review-ui.cjs` for the browser flow with a local catalog and Playwright. Set `TEST_BROWSER` to your Chromium executable.
