# Guest research

Choose an open question from a ship, story or place, or visit [/donate](https://everylostship.com/donate) for a suggested task. Copy the instructions into an agent with web access and an HTTP client. Opening, copying or sharing the instructions never starts a task. The site never runs a model or receives the donor's provider credentials. The fifteen-minute window bounds filing access only. See [the agent instructions](../../public/donate.md).

## Guest progress

A copied prompt links to a UTF-8 brief such as [/research/one](https://everylostship.com/research/one). The brief provides one exact JSON request. Reading it never issues an assignment. Preserve the start and failure markers in the base instructions when editing the Markdown.

With browser storage available, the tab creates a random secret and sends only its derived ticket in the brief URL. Agents pass the ticket at start. Each ticket maps to one receipt ID, enforced by the existing primary key. A repeated start fails without revealing the key. The original tab checks progress while visible and receives only the state, deadline or public receipt and outcome. A ticket cannot save a receipt or read the report.

Opening the completed receipt from that tab allows an explicit save after sign-in. The tab secret stays out of prompts, URLs and shared receipts. Other browsers can use the private code from the agent within seven days. If storage is blocked, the prompt still works without progress or tab-based saving. Share the public question link rather than the single-use prompt.

When a filing arrives, the original tab opens the receipt and displays the private report once. If a dialog is open, the receipt link waits for the donor. Reloading the receipt requires a click to show the report again. The separate report endpoint requires the tab secret, an unclaimed filing and an unexpired claim window. Donors can copy or download the private report without an account. The page removes the text on sharing or leaving. Saving the receipt ends access through the tab secret.

At claim time a donor can opt in to continued private access by checking the report box (`keepReport: true`). Only the signed-in owner can open that report from My receipts (`POST /api/donate/saved`). Removing access (`POST /api/donate/forget`) leaves the receipt and original submission for review intact. The receipt list never includes report text. Donors can follow manual review on the private report or in My receipts after saving. Public receipts show a reviewed answer when published for that question, without exposing private decisions or implying that any particular filing proved it. The agent chat remains the fallback.

A lead can use four optional labels within the single-line, 20 to 700 character `summary` field. Use `Finding:` for the short answer, `Evidence:` for what the source establishes, `Uncertainty:` for any gaps and `Next question:` for a specific follow-up suggested by the evidence. Ordinary prose still works. Reviewers see the suggestion in the private report. Check the source and write any follow-up independently before adding it to the reviewed records.

## Questions and discoveries

The homepage rotates among the public questions in [the queue](../discovery/state.js). An unresolved search leaves a question open. A lead moves the question to Evidence found. Retaining a lead in the review queue puts it Under review. Dismissing the only lead reopens the question. Ship pages favor questions without leads. A receipt links back with a skip hint so even an inconclusive search leads to a different question where possible. An explicit choice can still request an independent check. No decision in the private queue can publish a submission or resolve a question.

To resolve a question, check the underlying documents, verify the vessel and record any disagreements. Add an independently written entry to [the reviewed records](../discovery/records.js) with the same ship and mission, a concise answer, source links, page locators and remaining questions with distinct IDs. Keep report text, donor details and receipt identifiers private. The last record is the latest homepage finding. The next deployment updates the ship page and closes that target to new assignments. Old receipts retain their original question. Check the homepage and the question queue whenever a featured question closes.

## Operations

Apply the appended `donate/schema`, `impact/schema` and `donate/retention` migrations in that order through the [release process](../../ops/PRODUCTION.md) before switching the Worker. Existing people, Google accounts, ops and session tables are required. No catalog or document database changes are needed.

A grant authorizes a single report with identical retries until expiry. The daily cleanup removes unused grants older than 30 days. The server uses the existing per-IP limiter, plus global rolling caps of 30 grants per minute and 500 per day. All guest paths share those limits. A busy queue returns 429. An assignment is one independent reading, so a ship can recur after the deck cycles. The query prefers less studied records and counts pending, unexpired grants.

A targeted search uses a public question selected on the site. Store the assigned public task in the existing task column so the receipt can show the original question after editorial changes. Untargeted searches still use the deck and store its stable IDs. The [agent impact study](../../research/impact/README.md) uses a separate opt-in prompt. Its readings and the private loss-list tasks skip manual triage.

Use `GET /api/donate/preview?target=story/gale/0` to inspect a public question without creating a grant. A story link uses the zero-based position of a ship in the published list. Keep this order stable and append new ships at the end. An invalid target never falls back to the general deck.

The anonymous receipt shows the subject, question, filing day and outcome. The submitted URL, locator and report stay private by default. Owners of eligible retained leads can [publish a checked date and public citation](PUBLISH.md) separately. A [permanent release](../../open/README.md) of a matched wartime fact requires an additional decision. A matched public reading can link to a citation from the study edition and show the current evidence status. The optional seven-day claim binds the receipt to one signed-in user, who can access their 50 most recent claims. Both secrets are stored as digests. A claim does not change the receipt or give points.

Open /ops and load pending guest reports to retain or dismiss submissions. Treat them as untrusted. Retention flags a lead for manual follow-up in the database. It never promotes evidence or edits a record. Decisions are audited, and neither decision erases the submission.

## Reading the activity report

Run [report.sql](report.sql) against the writable database to see the last 30 UTC days with guest activity or home visits. It joins only daily totals. No visitor identifier, link, assignment text or submitted evidence appears in the report.

- `home_views` counts homepage loads. `landings` counts visits to the guest instructions, including direct links. `copies` counts successful prompt copies. `handoffs` counts actions to open the instructions in a compatible app or send or copy an instruction link. A handoff cannot confirm that the app opened. `views` and `shares` count receipt views and successful receipt link copies or share actions. These browser counters honor opt-out and do not establish that a recipient opened a link.
- `starts` counts issued grants. `filed` counts reports, including both `leads` and `unresolved` searches. The `targeted_starts` and `targeted_filed` columns are subsets of those totals. `claimed` counts receipts saved to an account. All these outcomes follow the UTC day of the grant, even if the agent filed later.
- `pending` counts only filings queued for manual review. `retained` and `dismissed` count explicit decisions. See the impact dashboard for independently supported results.

Compare filed reports per start once the 15-minute window has closed and retained reports per reviewed filing after triage. A person can copy a prompt multiple times, bypass the homepage or turn off visit counting. The numbers cannot establish individual conversion rates or token use.

## Sources and tests

The private deck includes 11 individual questions based on the [historical leads](../../research/histories/leads.md) and 804 structured questions about merchant losses. The guest queue skips the resolved Heathfield and Thistlemor questions, leaving 813 assignable tasks. The old 1,832 [Lloyd's page candidates](../../research/histories/returns.md) and two individual register questions remain addressable for earlier receipts.

Run from the repository root with Node 24. The D1 test uses the same ELS_RUNTIME_MODULES setup as the other local Worker tests. The browser test uses Chrome, a disposable database and a synthetic login.

```sh
node worker/donate/build-scans.mjs
node --test tests/dona*.test.js tests/impact.test.js
node tests/impact-ui.cjs
node tests/donate-d1.mjs
node tests/donate-ui.cjs
node tests/first-visit-ui.cjs
```

After an edition change, use the generator's --write flag and check the diff against earlier receipts before release. It excludes the reading room's reserved records and requires gross tonnage and a matching return year. Never add private notes or original scans to the static assets.
