# Source readings

Use only the assignment and original sources. Never infer a value from a ship profile, a cached answer or another researcher's result.

- For a fixed source, read the exact document in `task.source` and submit that URL unchanged. Match ship, loss year and incident. In a loss list also match gross tonnage. If search excerpts omit the ship, search the full document. If OCR garbles the decisive words, check the page image. Distinguish the fatal event from earlier damage. In a narrative answer the additional detail question in your private English summary.
- If `task.search` is true, seek a separate firsthand account such as testimony, an inquiry or a diary. Establish how the witness knew. Exclude derivative databases, unattributed retellings and the British list. Give a clean HTTPS article URL without query or fragment, plus an exact locator. These leads stay private.
- Use `file --share` only when both the donor and `task.reading.canShare` authorize publication. Otherwise use `file`. For uncertain results always file unresolved without flags or reading data.

For a clear cause, add a `reading` object to the lead. Include exactly the requested `task.reading.fields`. Example shape for a dated loss list only, with illustrative values to replace.

    {"outcome":"lead","url":"https://example.org/document","locator":"Month, name and gross tons","summary":"Describe the matching row, loss and uncertainty in your own words.","reading":{"method":"mine","day":"1917-05-10"}}

Use method `torpedo`, `gunfire`, `mine`, `bomb` (including a demolition charge) or `scuttled` (scuttling with no specified explosives). Use the printed loss date in YYYY-MM-DD only if the task asks for day. Omit day for checks and searches. Never estimate tokens. A mismatch is a result, not a reason to change the answer.
