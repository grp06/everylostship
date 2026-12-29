# Guest research

The donor copies the instruction on /donate into an agent with web access and an HTTP client. The site never runs a model or receives the donor's provider credentials. The fifteen-minute window bounds filing access only. See [the agent instructions](../../public/donate.md).

## Operations

Apply the appended donate/schema migration through the [release process](../../ops/PRODUCTION.md) before switching the Worker. Existing people, Google accounts, ops and session tables are required. No catalog or document database changes are needed.

A grant authorizes a single report with identical retries until expiry. The daily cleanup removes unused grants older than 30 days. The server uses the existing per-IP limiter, plus global rolling caps of 30 grants per minute and 500 per day. The global caps are initial operating limits for a manually reviewed queue. A busy queue returns 429. An assignment is one independent reading, so a ship can recur after the deck cycles. The query prefers less studied records and counts pending, unexpired grants.

The receipt shows the assigned ship and question, filing day and outcome. The source link, locator and report stay private to the review system. The optional seven-day claim binds the receipt to one signed-in user, who can access their 50 most recent claims. Both secrets are stored as digests. A claim does not change the receipt or give points.

Open /ops and load pending guest reports to retain or dismiss submissions. Treat them as untrusted. Retention flags a lead for manual follow-up in the database. It never promotes evidence or edits a record. Decisions are audited, and neither decision erases the submission. Run report.sql against the writable database for a rolling 30-day summary. Page views, copy actions and successful shares are optional aggregate counters. Grant and filing counts are operational records. They cannot identify unique visitors or measure token use.

## Sources and tests

The deck includes 13 individual questions based on the [historical leads](../../research/histories/leads.md) and 1,832 targeted date checks drawn from [Lloyd's page candidates](../../research/histories/returns.md). These are starting points. Some scans may be inaccessible, ambiguous or missing the ship. Preserve historical IDs and questions when extending the deck so old receipts remain readable.

Run from the repository root with Node 24. The D1 test uses the same ELS_RUNTIME_MODULES setup as the other local Worker tests. The browser test uses Chrome, a disposable database and a synthetic login.

```sh
node worker/donate/build-scans.mjs
node --test tests/dona*.test.js
node tests/donate-d1.mjs
node tests/donate-ui.cjs
```

After an edition change, use the generator's --write flag and check the diff against earlier receipts before release. It excludes the reading room's reserved records and requires gross tonnage and a matching return year. Never add private notes or original scans to the static assets.
