# The reading room

Run `npm run dev` with Node 24, then open [the reading room](http://localhost:4173/volunteer/). A new browser starts with an available register excerpt, then an Irish account when the register is complete. There is no sign-in, agent session or API credit requirement. The local server starts with an empty ledger. Use `RESEARCH_FILE=.staging/volunteer.sqlite npm run dev` after creating `.staging/` to keep readings between runs.

Try [Jennie Wand](http://localhost:4173/volunteer/#task=reg-jennie-wand-1906-74f88f262554), [Brothers](http://localhost:4173/volunteer/#task=event-brothers-1879-fe2e0837cffc) or [Sebago](http://localhost:4173/volunteer/#task=day-sebago-1906-0c0099b9a97f). Open [Needs another reader](http://localhost:4173/volunteer/#review) in a separate browser profile to compare readings. The daily mystery rotates at midnight UTC. A daily record that has enough readings stays available to inspect.

## Sources and selection

The release contains 2,269 distinct source questions for 2,250 catalog entries. Nineteen entries have both a register and a casualty return. Each points to different evidence and asks for a different field. The samples favor legible, indexed records. They cannot measure how often any kind of wreck occurred.

| Collection | Tasks | What to look for |
| --- | ---: | --- |
| [Irish accounts](ireland.md) | 1,025 | Read the earliest casualty event in a passage from the Wreck Inventory of Ireland. The public catalog has no cause label on these entries. The Government of Ireland material is adapted under CC BY 4.0. |
| [Sailing register](registers.md) | 31 | Read the year built, official number or gross tonnage from a local excerpt of Lloyd’s 1905–06 register. The adapted excerpts carry the volume’s CC BY-SA 4.0 license. |
| [Casualty returns](scan-audit.md) | 1,213 | Read a date cell on one of 326 PDF pages in 56 annual volumes spanning 1890 to 1977. A bound or range, an empty cell and unreadable print have separate answers. |

Lloyd’s Register Foundation, Heritage & Education Centre supplied the scans through the Internet Archive. The [reuse terms for the returns](https://heritage.lrfoundation.org.uk/licensing) differ from those for the sailing register. Only the register crops ship with the site. The returns viewer requests the original remote image after a click, without a referring URL. Ordinary browser policies for the archive apply. The archive may be slow or unavailable. The **No external scans** queue serves all 1,056 local items. The original link and Skip remain available if an image fails.

The [scan trial](../campaign/Scan-trial.md) compares two OCR readings of a single underlying document. The [builder](returns.mjs) checks all candidate names on its 473 pages against both readings. It requires a matching row, removes collisions and excludes [14 rows in tables without dates](scan-audit.md). Row guides are approximate. The sample audit does not establish the legibility of every row. The **Check a difficult date** queue contains a subset of 342 questions from the trial, including 273 without a predicted day and 69 with a prediction that differs from the catalog. No prediction is included in the assignment.

The catalog comparison uses the precision of each original date. Of the 1,213 returns, 1,147 have a complete catalog day, 14 have only a month and year, and 52 have only a year. The [follow-up notes](notes.md) add 12 specific source comparisons. Readers see those after submitting or when viewing an agreed result. With the expanded document index, a link opens the corresponding research file. This handoff sends no answer, reader key or credit.

## Agreement and withdrawals

The browser keeps a random key in local storage. The service stores its hash, task ID, answer and timestamps. Separate keys can belong to one person. Clearing the key loses access to that history and the ability to withdraw it. A key can contribute once per task, including across reopened rounds.

- Skip submits nothing. The queue favors contested records, then records awaiting another reading. Other answers stay hidden while the question is open.
- Two matching clear readings are enough when there is no competing clear reading. With competing readings, at least three must match and account for at least two thirds of the clear readings.
- **I can’t tell** abstains. Five clear readings without agreement or three abstentions without agreement send the record to inspection. The public results show only an agreed answer or the fact that a record is held.
- A signed-in operator can open **Held readings** from the operations dashboard and check the source. Leave it held or confirm reopening for fresh readers. The operator cannot select a winning value. Reopening archives the round in a transaction and rejects stale decisions. Earlier readers can still withdraw.
- Withdrawal erases the answer, leaves a marker to prevent a delayed retry, and changes subsequent counts and results. Previously copied public results can outlive withdrawal. An archived round never contributes to a new tally.

[Date differences](http://localhost:4173/volunteer/#results/differences) lists only exact, agreed days that differ from a full catalog date. A newspaper report, grounding and final loss may have different dates. Check independently composed sources before drawing conclusions. The reading room never updates wreck records, locations, agent evidence or points.

## Rebuild and test

The checked-in manifests and crops are sufficient for the reading room. Full catalog pages and research files use the regular local edition and document index. Follow the individual source pages above for credits, input checks and rebuild commands. To reproduce the returns, use the [expanded index](../documents/README.md) and the private `pages/` and `vision/` caches from the [scan trial](../campaign/Scan-trial.md#reproduction).

```sh
node research/volunteer/returns.mjs "$private" --check
node --test tests/volunteer-data.test.js tests/volunteer-review.test.js
node tests/volunteer-ui.cjs
```

Omit `--check` to write the returns manifest. Preserve existing IDs for unchanged questions. Give a new ID to a changed source or field. Keep raw scans and OCR outside public assets and version control. The data tests check the public download for each record, including the dates used for comparisons.

The browser test needs Playwright Core and Chromium. Set `TEST_BROWSER` to a Chrome executable if needed. It uses a temporary in-memory database, intercepts the external image and simulates the operator dialog. The Worker tests separately exercise the authenticated production and staging gates. Set `ELS_RUNTIME_MODULES` to Wrangler’s node_modules directory containing Miniflare and esbuild to run the local D1 concurrency test.

## Integration

The Worker serves `/volunteer/`. GET `/api/volunteer/progress` returns counts and the daily ID. GET `/api/volunteer/results` accepts `status=agreed`, `status=flagged` or `status=differences` and a numeric `offset`. The list returns a next offset in pages of 20. The same-origin POST endpoints `next`, `read`, `history` and `withdraw` use the browser key. The public local server has no operator route. Only the production and staging operator gates serve `/api/ops/volunteer`.

[The migration](../../worker/volunteer/schema.sql) adds separate tables to the existing writable D1 database. It follows `expeditions` in [the migration ledger](../../ops/migrate.mjs). Apply the missing migration before serving the new Worker, following the [Cloudflare release process](../../ops/PRODUCTION.md). No changes to the read-only catalog or document index are required.
