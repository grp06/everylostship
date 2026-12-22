# What the expanded snapshot covers

This is the 14 December 2026 catalog at local commit `1e43177`. Counts refer to catalog pages and indexed references. Two records can describe the same ship. A recorded incident may have ended in recovery.

**Read one page for several investigations.** The 877 priority opportunities cover 473 PDF pages in 67 annual returns. Of those, 571 opportunities are on just 167 pages with multiple priority leads. The broader set has 783 priority leads on 379 pages that also link to at least one other catalog record. The download groups leads by page in `pages.json` and keeps the three source sets separate, with 111 Irish, 204 Nova Scotian and 562 Wikipedia entries.

| Measure | Expanded snapshot |
| --- | ---: |
| Catalog pages included | 268,028 |
| Pages with an existing map cell | 42,999 |
| Unmapped pages included | 225,029 |
| Distinct geographic queue entries | 225,011 |
| Additional editorial, case, review and regional questions | 462 |
| Opportunities | 225,473 |
| Collections | 14 |
| Documents / indexed editions | 3,161 / 3,161 |
| Alternate and downloadable formats | 1,033 |
| Physical pages and leaves | 289,229 |
| Citations including catalog row references | 503,550 |
| Interpretations, contextual clues and reviews | 71,423 |

Of 268,139 original pages, 111 sensitive or unclear pages are excluded entirely. The 18 remaining unmapped pages outside the geographic queue have prior review decisions. Their follow-up questions are editorial. The single overlapping queue slug, SS Mont-Blanc, retains Nova Scotia’s priority B and Wikipedia’s priority C in one brief. Ranks B, C and D have 22,495, 145,581 and 56,058 opportunities respectively. Of all opportunities, 774 are guided.

| Type | Questions |
| --- | ---: |
| Find an original account | 188,139 |
| Check the loss area | 29,510 |
| Review an interpretation | 6,487 |
| Identify the vessel | 621 |
| Compare dates | 344 |
| Distinguish namesakes | 328 |
| Check registration | 42 |
| Explore regional coverage | 2 |

## What counts as evidence

- The 111 annual returns contain 6,861 PDF pages. Unique normalized name and year matches to a single non-directory OCR page yield 11,508 candidates, including 5,359 mapped records. The previously rejected Avanti match stays excluded. An automatic link is a reason to open the page.
- There are 301 register volumes. The 209 with pinned page boundaries provide 282,363 physical leaves including blanks. The other 92 have transcript links without invented page numbers. An additional 1,404 candidate links cover 738 subjects, including 116 priority leads. The optional matcher requires a multiword search term of at least eight characters from a return candidate, a single matching leaf within an openly licensed CC BY-SA volume and a volume starting in the incident year or either of the two prior years. The last eligible edition starts in 1915. It can still find an index, a company or another ship.
- The other five indexed pages come from external references. The directory also includes 1,289 shipwreck lists, 1,109 UK marine investigation reports, 341 external works and ten datasets. The report feed supplies publication dates separately from occurrence dates. A whole name in a title on the exact event date produced 122 possible references for 120 subjects. The Dutch voyage and Michigan collections are linked at dataset level. Publication dates are unknown for many sources.
- The 72 pinned list revisions provided 1,498 extra broad incident hypotheses alongside 2,780 existing proposals. A unique name and full day, explicit casualty wording and a recognized linked place with a matching label are required. There are 3,136 departure clues, 2,119 destinations and 2,898 route warnings. No registration place passed the separate extraction rule. Flag comparison questions remain available. Country associations are incomplete. No coordinates were added or upgraded.
- A single reading of the 1906 page supplied ten tentative broad areas, three date disputes and two unresolved readings. See [readings.json](readings.json). This is a selected example, with no estimate of accuracy elsewhere. The prior [geographic review](../geography/Report.md) documents why automation alone cannot establish incident locations.

## Examples to investigate

1. Open `/api/opportunities?document=return-1906&page=14&type=date`. **Ira D. Sturgis** has 15 February in the list and apparently 14 February in the return. Look for a contemporary notice and compare the candidate register references. **Jennie Wand** has an upper bound in the return. A specific day needs a second source. **Sebago** has 16 versus 17 March.
2. Try `/api/opportunities/review-alicia-1905-d6858547060d`. The [US National Park Service](https://www.nps.gov/places/alicia.htm) gives 20 April. The [return](https://archive.org/download/HECCR1890/1905.pdf#page=22) gives a day later. Could the dates refer to grounding and loss?
3. Try `/api/opportunities/review-captain-ufuk-2016-1b9a0a97ed64`. The [Philippine Department of Finance](https://www.dof.gov.ph/govt-paid-p26-5-million-to-safeguard-vessel) reports a sinking on 17 July and dates its notice 25 July. The catalog has 18 July. The older review suggests a publication delay. Find the underlying 18 July report before accepting that explanation. Two selective Parallel searches checked the department and Park Service accounts. No bulk research or change of date followed.
4. Open `/api/opportunities/case-hebe` for four possible catalog connections. Check the other records through `possibleConnections` before equating the names. For a regional starting point, `/api/opportunities?type=coverage` links to Irish and Nova Scotian records with missing map coverage. The 11,040 and 2,678 counts describe unmapped pages already labeled with those regions. They do not measure wreck density or the entire collections.

## Local checks and limits

Two expanded builds produced identical bytes with Python 3.15.2 on the same machine. The expanded file is 252,133,376 bytes. The SQL export of 128,102,016 bytes re-imported into a fresh in-memory SQLite database with the contents of all 13 tables intact. Both compact and expanded exports loaded into local Miniflare 5.20261208.1. The tests exercise the actual public handler, reverse page links, filters, separation of roles, malformed requests, provenance, aliases and read-only behavior.

Using Node 24.18.0 over loopback with one warm-up and 20 measured requests per query, the 95th percentile was 2.08 ms for the 1906 page, 2.67 ms for all 15 linked ships, 2.98 ms for 12 priority briefs, 4.13 ms for an England incident search and 21.17 ms for priority leads on shared pages. Results include JSON parsing. These timings do not predict production D1 latency or cost.

The index resolves exact URLs and curated aliases. It does not detect every mirrored publication, check current link availability or establish independence between reports. Most questions come from English-language lists. Blank locations and lists outside the pinned sample remain substantial. No general-purpose reader, submission interface or live progress state is included.
