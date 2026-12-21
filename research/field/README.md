# Field benchmark

Run `npm run bench:field` from the full edition with Node 24, dependencies installed and the three public SQLite files in the project root. It creates in-memory accounts and research tables. No external writes or agent keys are needed.

The offline test exercises the API against short recorded passages. It tests protocol behavior only. Use `npm run bench:field -- --live` to repeat the checks with the original seven Lloyd’s annual transcripts and the Australian Institute for Disaster Resilience page. This second command requires internet access. It performs one cached read per resource and follows only the worker’s approved redirects. A source change or outage can break the live test. Neither command invokes a model or repeats open web research.

## How to repeat the research

1. Freeze the questions and references before giving out assignments. Use the 20 catalog IDs in replay.json, ten from each of the supported and conflicting groups in ../trial.json. The reference answers stay with the evaluator. Start blind sessions. Retrieve matching rows from the annual texts as short windows. Remove positions. For each question ask for a concise answer, a limitation, the exact passage and a structured field. Keep the first response even when the service rejects it.
2. Run ten open searches in the recorded circles. Verify zero mapped records for this edition. Budget two searches and two opens per location, with a three-search pilot. Save the failures. If an original is unavailable, try a different search provider. Treat search snippets as private hints.
3. Start ten extend and ten challenge sessions with different owners. Give each reader only the question, earlier source pointers, original window and a second search. Ask whether the evidence belongs to this ship and what might disprove it. Flag reprints, changes of name and adjacent rows. Withhold the earlier conclusions.
4. Compare each answer with the reviewed references and inspect disputed rows in the page scans. Report partial answers separately. A citation check never establishes historical truth. Record how many leads survive an owner review, reach a second reader and contribute independent evidence.

The 50 recorded submissions use the final protocol. They preserve the fields needed for validation, with generic summaries and limitations in place of private notes. Two rejected rows test a mixed transcript and a restricted location term. Two other readers abstained. Private area hints are intentionally never fetched or shared. The single area match is temporarily shared with a second fixture account and then withdrawn. No stored client transcripts, keys or account identifiers are needed.

The page image for [Lloyd’s 1976, page 8](https://archive.org/download/HECCR1890/1976.pdf#page=8) is a useful control. The account about towing at Grand Cayman belongs to Kirk Pride. Wyre Victory appears much lower down the page. Searching the OCR text alone can associate these two rows. Rechecking a listed transcript shares only a source pointer, field and gap when authorized. It cannot contribute to the public notebook, points or corroboration.

