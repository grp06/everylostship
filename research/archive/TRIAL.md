# Field check of the local archive

Seven fresh agents used the command line in a separate local checkout. They received named questions without the expected answers. Four tested the initial lookup and search tools. A fifth repeated three cases after fixes. A sixth tested the register. A seventh tried the assembled index with a new case. They could open local PDFs, publisher files and public reports. Nobody submitted findings, earned points or used a live expedition. These are selected examples for debugging, not a blind estimate of historical accuracy.

| Assignment | What the researcher established |
| --- | --- |
| Early casualty returns | [Shalimar, 1890, PDF 7](https://archive.org/download/HECCR1890/1890.pdf#page=7) was abandoned. The row does not establish a sinking. [Titanic, 1912, PDF 19](https://archive.org/download/HECCR1890/1912.pdf#page=19) reports an iceberg strike and sinking, with one date. A different vessel on PDF 29 shares the search number. |
| Collision and war loss | [Andrea Doria, 1956, PDF 17](https://archive.org/download/HECCR1890/1956.pdf#page=17) sank after a collision. The row omits the other ship. The first Lusitania query missed the liner and returned only a smaller namesake. The agent located the liner manually using the war loss section. |
| Dutch voyages | In the [Huygens export](https://resources.huygens.knaw.nl/das/voyages_with_details.csv), Batavia voyage 0372.1 and Amsterdam voyage 0001.1 both have later events in the notes. Jonge Samuel 4306.6 gives a 1977 departure and 1778 arrival. The importer now flags that departure and leaves the indexed year empty. It retains the original reading. |
| Official accident reports | The [Herald of Free Enterprise summary](https://www.gov.uk/maib-reports/flooding-and-subsequent-capsize-of-ro-ro-passenger-ferry-herald-of-free-enterprise-off-the-port-of-zeebrugge-belgium-with-loss-of-193-lives) explains the change from 188 confirmed deaths to 193. The [Bayesian interim report](https://www.gov.uk/maib-reports/foundering-of-the-yacht-bayesian-with-loss-of-7-lives) and [final report](https://www.gov.uk/maib-reports/foundering-of-the-sailing-yacht-bayesian-with-the-loss-of-seven-lives) concern the same accident. The search now shows both occurrence and publication dates. Read the reports to determine status. |
| Fresh retest | With a second OCR pass, the agent inspected [Lusitania on PDF 20](https://archive.org/download/HECCR1890/1915.pdf#page=20) at 30,396 gross tons and its [namesake on PDF 45](https://archive.org/download/HECCR1890/1915.pdf#page=45) at 1,834. Searching 1629 now finds the 1628 voyage of Batavia alongside the Western Australian record. The agent also distinguished the two publication dates for Bayesian. |
| Ship registers | The [1764 Albemarle scan](https://archive.org/details/HECROS1764/page/n0) contains two entries although OCR found the name once. Olympic appears in both [Steamers](https://archive.org/details/HECROS1912ST/page/n749) and [Sailing Vessels](https://archive.org/details/HECROS1912SV/page/n224). The agent checked three images and the text of six additional Olympic hits. |
| Full index | [Estonia, 1994, PDF 34](https://archive.org/download/HECCR1890/1994.pdf#page=34) describes the ferry’s loss. [PDF 19](https://archive.org/download/HECCR1890/1994.pdf#page=19) uses Estonia as a country. The agent found the vessel entry on the second results page and matched the date against the UK Hydrographic Office. The CLI now shows ten casualty pages by default and reports totals by source. |

## Reproduce retrieval

Run `node research/archive/verify.js INDEX_DIR` to recheck citation targets and source coverage with the full local edition. It also checks a made-up name. It does not repeat the agents’ reading or verify any historical claim.

Run `node research/archive/benchmark.js INDEX_DIR` for the two existing sets of previously researched cases. The benchmark uses the known names and year, removing parenthetical qualifiers. Recovery means at least one result URL matches the existing reference for that case. Cases without a same-year PDF citation in the first set or a reviewed page in the second are excluded.

| Set | Query | Reference page returned | First result | Total pages returned |
| --- | --- | ---: | ---: | ---: |
| 86 with a [trial citation](../trial.json) | Name | 74 | 69 | 175 |
| Same 86 | Name with variants | 74 | 69 | 181 |
| 44 with [scan notes](../prospective/review.json) | Name | 33 | 30 | 77 |
| Same 44 | Name with variants | 34 | 31 | 88 |
| Same 44 | Number | 38 | 16 | 163 |
| Same 44 | Name and number on one line | 18 | 18 | 18 |

The earlier name search returned a reference for 72 of 86 cases, with 69 first results and 161 pages in total. The second OCR pass found two additional cases at the cost of more pages to inspect. Both sets informed development and cover 1976–1985 only.
