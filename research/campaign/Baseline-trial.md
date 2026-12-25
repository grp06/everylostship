# Clearer lines failed to transfer

The [frozen frame](Baseline-protocol.md) yielded **zero nominations in 407 records**. There is no historical precision estimate or blinded score. No new reader sessions were started on the held-out pages. The scan is not evidence of a new location. The gating problem moved upstream to matching the correct line in the first place.

- The PDF and second layout respectively returned 101 and 214 individually named lines. Jointly, 350 records failed table alignment, 50 exceeded the layout offset, three had unsupported formats and two repeated a name. Two passed the row locator with no new shared qualifying opening.
- Across all 407 records, 398 had no acceptable opening in either reading. Two had the first only, five had the second only, and two reproduced matching water names. Those two differed by 15 and 26 vertical units between layouts, beyond the predefined limit of 12. A word on the wrong line could be a different event. Do not relax the threshold using these results.
- The development improvements (12/19 and 6/6) remain diagnostic. A better image helped a reader on previously located rows. It did not make this a useful way to reach new subjects. The [original result](Context-trial.md) is unchanged.

## Reproduce

Run `node research/campaign/baseline-score.mjs "$private"` against the original layouts, sealed nominations and private readings. This rechecks the study frame, both sets of development answers and image digests, and the entire no-match result. The SHA-256 for each ordered private transcript manifest (anonymous case digest, packet digest and comparisons) is pinned in the script. No private locations or images are required to run the synthetic tests.
