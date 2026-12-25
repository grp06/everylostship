# The incident cells were too small to use

The [predefined check](Context-protocol.md) failed. The two layouts agreed on 19 possible additional lookups across 18 pages. None was independently clear enough to show on the site. No new hint, evidence, geographic value or credit comes from this test.

| Screen | Suggested / all | Name | Heading | Same line judged possible | Plainly readable | Opening relation | Broad wording | Complete |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Priority, used in development | 9 / 877 | 8 | 9 | 7 | 0 | 0 | 0 | 0 |
| Later, disjoint pages | 10 / 1,856 | 7 | 10 | 7 | 0 | 0 | 0 | 0 |

Each result came from a separate masked image session. The anonymous [check records](context-checks.json) include packet digests and comparisons. A blank reading is a miss. It does not prove the catalog or the suggested wording wrong. Reproduction of the printed incident phrase is unmeasured beyond this failure to read it. The eligibility rate on later pages is already just 0.54% before the check.

## Repeating the measurement

Use the volumes and layout reads in the [earlier study](Reserve-trial.md), with the file digests in the [volume check](pages.mjs). Run `node research/campaign/circumstance-draw.mjs /absolute/private/folder` against those inputs. The pinned selection excludes the 76 previous comparisons before predicting the extra words.

For each original page rendered at 3,000 pixels across, use units of one thousandth of page width, origin at top left. Convert to grayscale. With x the date column, h its heading, n the first character and y the line centre, keep only these rectangles.

- Heading from x − 222 to x − 24, h ± 24.
- Name from max(70, n − 8) to max(227, n + 148), y ± 12.
- Adjacent text from x − 211 to x − 28, y ± 8.

Align the baseline of the two strips below the heading on a white background. Mark the heading A and the target B. The independent sessions did not receive the guesses. The tight mask limits what a reader can see, especially for small type or wrapped lines. A fuller page is a better place for future research.

Run `node research/campaign/context-score.mjs` to check the public aggregate. Append `--replay /absolute/private/folder` with the original packets and masked answers to check their digests and rebuild every comparison. Keep the originals out of the public result.
