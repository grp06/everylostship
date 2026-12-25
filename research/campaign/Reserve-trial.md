# Checking a printed table against another account

The [selection rules and predictions](Reserve-protocol.md) were frozen before this search. Two separate checks used 76 new subjects each. Image readers received a crop alone. Web researchers received just a ship name and an annual volume year. Both groups used isolated sessions. No field result was published or awarded points.

## Who made it into the comparison

Of 11,508 possible annual-return matches, 8,886 were on pages outside the priority trial. Excluding five previously assigned questions and restricting the years left 3,899. We tested all 1,856 eligible dated civilian list subjects from that group. They occupied 738 physical pages. The same-year identity check excluded 19. The two reading programs rejected 977 for alignment, 102 for offset, 16 for format and four for repeated identity. They located 738 rows. They agreed on a section in 426 and an undamaged month and day in 258. Both fields were present together 176 times. Of those, 100 carried the generic heading Wrecked. It cannot distinguish when or how the loss occurred.

That left 36 entries for collisions, 26 for foundering and 14 for fire. The comparison spans 55 physical pages in 34 volumes. This is a narrow reading task on particularly legible rows. It does not estimate whole-catalog accuracy.

## Re-reading the same document

The 76 masked images yielded 76 matching sections, 74 normalized names, 75 numerical days and 74 unqualified matching days. **72 of 76 complete printed readings matched**, or 94.7%. Two montages cut the names short. One day had a qualification the machine dropped. Another was not a clear single day. The spelling comparison ignores accents and punctuation. All four remain misses. This result falls short of 95% even for the printed fields. No additional table readings have been admitted on this basis.

## Looking for a separate publication

In 76 other sessions volunteers made 203 Parallel Advanced searches and 86 extract requests. Sixteen requests reused a cached result. Twelve readers found nothing, 51 withheld an unclear answer and 13 proposed a comparison based on an opened publication. Those 13 proposals span 12 distinct URLs on 12 hostnames.

A normalized phrase could be reproduced in 10 cases. For nine of those, the volunteer's proposed stage and day coincided with the printed pair. Only five reproduced passages met the app's subject, casualty and year test. One matching suggestion had a publisher in the accepted group. **Zero** yielded an eligible passage with a typed day and corresponding stage. No pair demonstrated both the required statement and independent ancestry. This is zero verified coverage out of 76 cases. Precision on historical claims is undefined. The nine proposals are a discovery signal, with no extra vote from the scans.

Reasons included accounts naming a participant in a different sentence, reporting a vessel lost at sea without specifying the stage, dated chronology entries lacking a named subject, and passages in languages the current event reader does not support. One account from 1977 discusses a damage report on the previous day. Treating this as the date of the later event would create a spurious correction. A fresh reader needs the unresolved question, the source and the boundaries of the reading. Guessing the missing subject or inheriting the volunteer's date would undermine the test.

## Reproduction

Run `node research/campaign/reserve-score.mjs` to verify [the redacted record](reserve-checks.json), unique masked readings, exclusions and fingerprint. `node --test tests/campaign-reserve.test.js` exercises qualifications, stages, absent passages and tamper detection. The optional `--check "$private"` repeats the comparison against the frozen private search and crop files, the catalog and the passage rules at `fc86e0e`. Use that version of the rules for historical replay if subsequent behavior changes. The printed predictions, name and year search packets, image hashes and Advanced receipt chain must all agree. The packet contains third-party material which is not distributed. Offline verification of counts alone cannot reconstruct those searches or reauthenticate the external accounts.
