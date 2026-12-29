# Test the installed skill on historical assignments

Run from the project root with Node 24+ and the project dependencies installed. These trials use the guest Worker, an in-memory database and four temporary home directories. Each command launches the installed helper in a separate process. A test-only [transport](loopback.mjs) sends requests to a loopback server. No production accounts, grants or filings are involved.

Cache the three First World War transcriptions using the [Admiralty instructions](../impact/admiralty.md). For the private trial, cache the [British merchant losses table](https://www.battleships-cruisers.co.uk/merchant_navy_losses.htm) as well. Keep all four documents out of Git. If a digest changes, check the source and parser before rerunning.

```sh
umask 077
mkdir -p .staging/skill
curl -fsSL https://www.battleships-cruisers.co.uk/merchant_navy_losses.htm -o .staging/skill/uk-losses.htm

# Inspect a single report from each collection first.
node research/skill/trial.mjs 1
node research/skill/trial.mjs private 1

# Run all eligible assignments on a fresh database for each collection.
node research/skill/trial.mjs
node research/skill/trial.mjs private
```

The trial starts four assignments every 13 simulated minutes. It checks the assignment and expiry after restart, files once, replays the delivery at the Worker, checks the anonymous receipt for private content, and reconciles all the local histories with the database. Private reports also get a review status check. Run `node --test tests/skill-*.test.js` for interrupted starts, lost responses, returning donors, independent checks and withdrawal.

## Results on the current edition

| Source | Assignments | Outcome |
| --- | ---: | --- |
| British loss lists, 1914–1918 | 804 | 785 single readings and 19 disagreements with existing records |
| Merchant loss table, 1939–1945 | 675 | 561 private leads and 114 unresolved reports |

The [First World War reader](../impact/reader.mjs) extracts the date and cause from the assigned document using name, year and gross tonnage. The three transcriptions count as one source. All 804 readings matched the project's reference extraction. An agreement with that extraction cannot independently confirm what happened.

The [Second World War reader](incidents.mjs) selects unique name and year matches with identical gross tonnage from ship profiles with incident questions. A different date, qualifying remark or unclear cause leaves the question unresolved. Even a clean match is a lead from a secondary compilation. The public evidence counts stayed unchanged.

These are scripted document comparisons on real assignments. They test protocol behavior and receipt handling. They do not measure how often an agent can find a new source on the open web or how often a donor comes back.
