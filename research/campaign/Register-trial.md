# What is in the museum field?

The [registered test](Protocol.md) reserved 70 dated Nova Scotia entries. The release adds a reference to a licensed register on the public question and on informed assignments. No area and no typed event from this register can count towards an award, timeline, independent source or changed map.

## How to read the numbers

We generated transcriptions in 70 isolated research sessions. Each reader saw a name, a date, the event term and its register role in one packet. The interpretation task used the printed fields alone. These sessions never called a search API. Ten ships also had earlier web discovery assignments. None returned a dated quoted source. This is a deliberately different task from discovery. An independent program recomputed the name, date, optional type and event directly from the licensed raw data. Blank type values in that program use the empty string for a missing CSV field. The catalog uses null. The [reader](registers.py) was frozen at [eab8319](registers.py) before decoding the transfer results. First run corrected that blank-type comparison in the scoring program. No predictions changed.

| Comparison | All | No prior web assignment |
| --- | ---: | ---: |
| Source records with correct printed identity and day | 70/70 | 60/60 |
| Explicit stage and date read | 59/70 | 51/60 |
| Matched printed term, vessel, typed event and same day, including reader agreement | 59/59 | 51/51 |
| Withheld generic incident | 11/70 | 9/60 |
| Broad context directly recoverable | 1/70 | 1/60 |
| New independent historical support from reading this table | 0 | 0 |

Thirty-five strandings or groundings, nine sinkings, seven collisions, five fires, two abandonments and one capsize were classified. The server deliberately leaves a generic wreck untyped. A stranding can precede a different loss date. The table already supplies the catalog, so even a matching transcription is **one reading of a document**, never another publication or a second vote. At 59 successes out of 59, the two-sided 95% Wilson lower bound is about 94%. There is no population guarantee. Only the transcription task achieved this coverage. No claim about precision of geographic interpretation follows from one observation.

## Library application

All 204 Nova Scotia and 111 Irish priority register records joined exactly once each to their public catalog row. Ten partial Nova Scotia dates and four partial Irish dates stayed partial. One namesake and one ambiguous title also suppress display. That leaves 298 public lookup pointers, 161 explicit stage terms and nine broad place labels. A loss date in the Irish register does not specify a particular event. We can inspect the source without leaking site records or broadening access to locations. The row number in the public response is for Every Lost Ship's safe compressed CSV, counted after the header. The original row is used only in offline reconciliation.

The attribution appears on every pointer. See the [Nova Scotia publication](https://data.novascotia.ca/Arts-Culture-and-History/Marine-Heritage-Shipwrecks-Database/rq3a-h5hk) and [Wreck Inventory of Ireland](https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland), © Government of Ireland, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The reader emits broad register labels only. It excludes source text, individual site references and coordinates.

### Reproduction

- Run `python3 -B research/campaign/registers.py SOURCE_DIR --audit` against the two licensed inputs and the expanded document index. The script checks each input and each public gzip against the pinned edition digests.
- Review the [70 answers](museum-readings.json) with `node --test tests/campaign-register.test.js`. The original isolated packet journal is external. With those receipt files and the matching original edition, `python3 -B research/campaign/register-score.py PRIVATE_PACKETS SOURCE_DIR/extras/ns.csv` rebuilds the paired readings.
- The [paired field probe](paired-registers.json) takes five of five published typed records with explicit broad context and seven other correctly transcribed, previously unassigned dates ordered by SHA-256 of `catalog-probe/` plus key. Attempt a new unprimed search and a search with the informed public brief on each ship. Count actual checks against independently written reporting separately from mere discoveries and repeated register entries. Each assignment has up to three Parallel Advanced searches and two page opens. Keep failures and copied material in the denominator. No prediction of general yield follows from this purposive selection.

### Field results

An isolated run of each of the 24 live filing volunteers completed. The first pair comprised one informed reader and one vessel/year-only reader in two empty databases. They both located [the same published appellate opinion](https://www.courtlistener.com/opinion/1544687/publicover-v-alcoa-s-s-co/). The two private excerpts overlapped. They describe two ships, and the day appears in a different sentence from the named ship. The reproduced passage carries no typed claim, corroboration or credit. External readers could not make a deposit of invented details or change the date. No second independent document was on file.

| Result | Vessel and year | With register pointer |
| --- | ---: | ---: |
| Successful Parallel Advanced searches | 35 | 34 |
| Page requests including reuse | 11 | 10 |
| At least one readable extract | 9/12 | 8/12 |
| No record filed | 10/12 | 10/12 |
| Unclear or cannot quote | 1/12 | 1/12 |
| Server reopened and matched actual passage | 1/12 | 1/12 |
| Checked events and points | 0 | 0 |
| Replay and visibility checks completed | 12/12 | 12/12 |

There were 16 fresh extracts and five reuses across both groups. The registers help with inspection. These trials offer no measurable case for sending a broad second wave of agents with the same sources. We should help readers already holding a relevant page distinguish who acted, when and what event a document actually states. Each request went through the same assignment, publication, retry and withdrawal paths as the web client, using the test fixture. The [private journal checker](register-field.mjs) verifies the workflow and the two receipts against the archived provider bytes. No search text is required to use the research pointer.
