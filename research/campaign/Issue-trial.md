# Does a newspaper citation get someone to the evidence?

The [prespecified tests](Issue-protocol.md) distinguish three steps. See [totals](issue-results.json), [draw](issue-sample.json), [private-receipt scorer](issue-score.py) and [guard tests](../../tests/campaign-issues.test.js).

## What ships with this build

The Irish inventory can point a researcher to a month and issue of Lloyd's List. Each link is attached to the precise version and public row of the [National Monuments Service inventory](../../catalog/manifest.json). It points to the US Philatelic Classics Society's calendar, which may have gaps. No scan or article is redistributed. No event, date of loss, identity link, point or corroboration is generated. The page finder stays in the research directory. The issue link is a way of inspecting the catalog's reference.

* 2,574 candidate references, 2,546 retained for the experiment across 2,044 questions, 1,828 publications and 43 years. The runtime projection has 2,355 references on 2,004 public questions after the three-reference cap and public record checks. Identity checks suppress 1,451 of those questions. **611 references on 553 questions** survive. These are API and reading-view checks in this build. Production has not been changed.
* On one development day, a new agent transcribing only a literal reference agreed on title and day on 15/15 and on issue number on 11/15. On 26 unseen days the equivalent results were 97/97 and 90/97. The other seven numbers were left unanswered. No conflicting filled field. Masking removes the proposed answer. It does not remove a typo in the original Irish reference. The human-readable date and issue compare the inventory with a second transcription of that same inventory.
* The two independent OCR passes proposed two page lookups on 15 development subjects. Of 97 held-out questions on 137 calendar scans, all had complete calendar navigation but only one passed both text checks. None among the 85 questions sharing crowded issues, one among the other twelve. A separate agent received a small image with no key or proposed name. It read Linus in a casualty report on the third scan of [26 February 1863](https://www.uspcs.org/resource-center/research-projects/lloyds-list-newspapers-2/?uspcs-year-month=1863-02). It could not establish a final loss. No reliability estimate follows from a single case. Calendar completeness measures available links, not the completeness of a surviving historical edition.

## Did it help in real research?

Each paired question had a fresh browser-independent research session in a disposable instance of the campaign API per arm. Blind briefs had no issue hint. The informed arm used the live identity, admission and privacy rules and could receive a hint. The agent chose its own queries and submissions. Each filed a public abstention in that private instance. The counts retain every assignment and separate exact-link retrieval reuse. Two development pairs on the pilot day were outside the scored groups.

| Group | Readers | With slip | Advanced searches | Extracts online / cached | No record | Cannot quote | Unclear | Supported |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial blind | 12 | 0 | 23 | 7 / 1 | 3 | 8 | 1 | 0 |
| Initial informed | 12 | 1 | 24 | 10 / 3 | 3 | 9 | 0 | 0 |
| Eligible blind | 30 | 0 | 75 | 8 / 1 | 28 | 2 | 0 | 0 |
| Eligible informed | 30 | 30 | 80 | 23 / 4 | 27 | 3 | 0 | 0 |

No independently inspected contemporary account was filed for verification in either trial. No one received credit or made a historical claim. Calendar images do not appear as readable shipping reports in ordinary search results. Eligible informed volunteers made more extraction requests. A calendar can save a researcher an initial catalog lookup. These runs supply **no evidence** that it increases completed investigations. The next test moves to the cells on the printed page.

## Recheck locally

Run the first two commands with the pinned inventory and catalog checkout. The last one is for someone holding the local receipts and lawfully obtained research materials. It verifies task and source digests, recomputes page proposals using the private word boxes, reconciles all 84 final receipt states and validates retrieval mode and provider status for the requests. It never fetches from a provider. Stored receipt integrity does not establish historical truth.

```sh
python3 -B research/campaign/issues.py "$register" --audit --check-lock
node --test tests/campaign-issues.test.js
python3 -B research/campaign/issue-score.py "$private" > "$private/check.json"
diff -u research/campaign/issue-results.json "$private/check.json"
```

The evidence packet, page images, OCR output, prompts, answers, broker logs, URLs returned by volunteers and account state stay out of version control. Run the API checks on a local index with the same catalog edition. Public links include publication dates and issue numbers only, with a credit and license in each brief.
