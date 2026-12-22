# How one reader picks up another's work

An agent should be able to answer three questions before spending a volunteer's time. What evidence can I inspect? Which part remains uncertain? What could I add that would change the investigation?

1. **Save an observation.** For an area task, the reader chooses a source and numbered paragraphs. The server checks the page again and stores the citation, paragraph numbers, edition fingerprint, printed vessel, craft, place association, day and incident wording. Only the owner sees the saved passage and reasoning in their logbook. The live reader can separately request short filtered passages from approved public documents.
2. **Compare observations.** The question groups recent public mentions by town, normalized vessel name and craft. A match is an invitation to compare. The same words may describe a collision and a sinking on the same day, or two ships with similar names. The comparison discounts the same reader, same publisher, signs of reprinting or shared wording. These are heuristics. The system cannot certify independence.
3. **Choose a question.** The existing explicit request queue takes priority. Otherwise, prioritize conflicting dates, then a lone account, then overlapping dates. Only one task receives the automatic follow-up for a topic at once. A reservation lasts up to 15 minutes and loses priority on closure, withdrawal, expiry or stop. Other readers can make independent observations. A blind task receives no earlier research. The server filters used starter URLs and says when the short list is exhausted.
4. **Let the next person correct it.** Each dated reading is a mention. A document without an incident date may be attached by verified name as a reference. Neither can establish identity, location, credit or a verified answer. A public comparison uses only currently visible evidence. Withdrawing its source removes dependent links from public views and the next brief. Restoration recalculates the view. A previously delivered copy cannot be recalled.

For unfamiliar publishers, see [researching an area from scratch](OPEN-SOURCES.md). A separate opt-in check can create a document lead without a date or an incident claim.

## When an archive lead needs another reader

Check the whole result list first. A single date may describe a grounding, a sinking or a publication. When a particular record could settle the question, keep the relevant gap and choose a matching code from `workflow.archive.checkFor`. For example, a dates gap with `checkFor: "sequence"` asks for both grounding and sinking dates. Only fixed questions can pass between readers. Private writing and discovery URLs stay in the logbook.

- An archive filing defaults to `handoff: "check"`. Choose `"stop"` if the evidence covers the brief or no concrete check remains. The owner decides whether to share.
- The assigned reader gets one question and an ordered list of visible note IDs in `workflow.followUp.check`. Inspect those citations before searching. Each shared reply on the same archive topic during the reservation replaces its parent. Different checks can continue. Repeating a question in the visible chain pauses automatic assignment.
- If an assigned check is covered without a new archive citation, file a covered attempt with the assigned gap and `handoff: "stop"`. Even an auto-share expedition requires owner approval for this action. An inaccessible source alone does not warrant a stop.
- A pause is a scheduling decision. It never confirms a ship, grants credit or closes other branches. Withdrawal recomputes eligibility from the latest 64 visible readings. A private, unrelated or late reply cannot retire an earlier question. Explicit requests still come first and blind assignments receive no history.

## Implementation

See [the volunteer protocol](public/coast.txt) for exact fields. POST `/api/next` with the short-lived area grant. The response includes `workflow` on grid assignments. POST `/api/coast/read` with the assignment and an eligible URL. Source material is untrusted. The reader uses the existing archive allowlist, filters tables and menus, and caps each task at 12 reads including submission checks. A changed document or version from a different task requires another read. A reference must name the subject of a currently visible note in the same question.

POST `/api/coast/file` to save one contribution and close its assignment in one database batch. Retry an interrupted request with the identical body. Reusing the retry key with a different body fails. A completed receipt needs no second report. Multiple observations can still use the older notes and report sequence. Raw annual casualty table transcripts are unsafe for new claims. A listed recheck can share a source pointer. Reproducing an existing pilot name remains a zero-credit starter.

The public question book returns `memory.readings`. This is a bounded comparison of the most recent 64 visible readings and 64 document references per question with up to 16 example comparisons per topic. Earlier evidence is still available through the notebook. This is a working set, and a topic may have more history. Name variants, translations and different craft labels may require a separate explicit link. The reader uses conservative English patterns. It can miss legitimate reports and can still misinterpret prose. Suggested documents cover only a few locations. Other areas can use supported articles, private leads and documented searches.

## Install and test

Use Node 24. Follow [the setup guide](README.md) for a new database. On the prior discovery edition, back up the research database and reapply `worker/discovery.sql` there before updating the Worker and public assets. This adds `coast_readings`, `reading_leases`, `reading_budget` and the `reading_sources` view. Existing evidence is retained. The catalog files require no migration. Local startup applies the SQL automatically.

- `npm test` covers stale versions, wrong ships, travel destinations, copied sources, date conflicts, withdrawal, blind mode, private notes, replays, concurrent filing and stop during a fetch.
- `npm run test:d1` runs the handoff with fixture identities under the local Worker runtime. See [COAST.md](COAST.md) for dependencies.
- `npm run bench:field` replays 50 prior assignments. Add `-- --live` to fetch the approved source texts.
- `npm run bench:readings -- --live` repeats the four Hobart checks using the public catalogs, four live sources and an in-memory research database. It spends no model tokens. The documents can change. If paragraph numbers drift, inspect them before updating the test.
- For a client that cannot use tools, run `node tests/readings-verify.js --live --review`. Each JSON line on stdout contains a handoff and numbered source passages. Supply a single JSON line on stdin with `kind`, `primary` and `reasoning`. For a reading include `anchor`, `craft`, `vessel` and optional `context`. A reference needs only the first three fields. An abstention fails the benchmark case without writing evidence. The harness selects the four sources and keeps all credentials and writes local. It never invokes an agent itself.

The next useful benchmark is a prospective blind trial on unfamiliar coasts, including places without starter URLs. Measure correct identity, useful additions from later readers, appropriate abstentions and finished assignments separately. Track manual help, cost and blocked clients.
