# Which day does the document actually support?

A source match is a check of an event, a vessel and a printed day. It cannot certify the rest of a report. Public display requires an owner action. A second reading needs a different owner and a different publication family. [The queue](../../VERIFICATION.md) suppresses the first answer. Results stay separate from catalog dates. Archived editions and scanned documents below are site-only.

## Historical loss lists

Rebuild the private working table using [the pinned 1919 transcription](admiralty.md), then run from the project root with Node 24.

```sh
node research/impact/check-dates.mjs
node --test tests/donate-register.test.js tests/donate-independent.test.js
```

The script checks all 804 fingerprints and synthesizes matching and deliberately altered reports. The current run admitted 783 candidate list readings. Fifteen dates differ from UKHO, four clauses describe scuttling and two entries (Ikaria and Laconia) are withheld over potential delays between attack and final loss. All 3,216 changes to tonnage, day, method or URL were rejected. These controls share the source edition with the checker. They measure implementation behavior, not historical accuracy.

The source must give an explicit sinking clause. Match only the unique name, gross tonnage and year in the edition. Confirm the specific UKHO profile again when publishing. A possible parallel catalog record never inherits the result. The listed day and the UKHO day must agree. A match counts as one account because the sources may have shared material. Date alone never proves vessel identity. Cite the loss day as listed and keep room for a different final sinking day.

For the three paired ships we also checked the daily entries in the [1916](https://www.naval-history.net/WW1NavyBritishShips-Locations10AttackedMNDate1916.htm) and [1917](https://www.naval-history.net/WW1NavyBritishShips-Locations10AttackedMNDate1917.htm) chronologies against that same edition. A revised entry still needs the original loss day, tonnage and method. Both editions share a vote. Never use the index alone. Page SHA-256 values were `0b920a7396571cfc58a06f2d713ddd90951664d87cabc7888c557b330310031b` and `5fb6bfc70ea165857310c5180bdd30dc85eb95f63dbd558900a50a811e30fc3e` respectively.

Use the independent [patrol diary locators](diaries.json). These sources describe the actual sinking. We checked U-90’s demolition charge on Robert Morris, U-57’s engine-room strike and later observation of Rowanmore, and item 8 of U-87’s list for Saint Mirren. A hit alone would be insufficient. Exact reviewed diary URL, date, name, event and distinguishing detail are required. The diary and the British register have different underlying records, although the revised chronology may draw on both sides. These checks concern the specific facts also printed in the original British register.

## Scans and articles

[Scan definitions](../../worker/donate/scans.js) pin exact URLs, file digests and page locators. Inspect the printed section as well as the date cell. For a new edition, review identity, the type of event and the original date again before changing the pins. The worker fetches the fixed PDF and checks its bytes. A changed file, wrong redirect, summary without a clear event, or wrong page stays private.

| Record | Reading | Limitation |
| --- | --- | --- |
| [Thistlemor, Board of Trade 7357](https://plimsoll.southampton.gov.uk/SOTON_Documents/Plimsoll/19722.pdf#page=1) | The opening finding gives 3 December 1909. Check the annex on page 3 for foundering. | The catalog has 2 December, the departure day. The first three pages of the Devon newspaper scan did not independently establish a full calendar date. |
| [Heathfield, inquiry 7403](https://plimsoll.southampton.gov.uk/SOTON_Documents/Plimsoll/19915.pdf#page=2) | Answer 2 specifies grounding on 13 October 1910. | The opening description alone says on or about. |
| [Flora Ross, Lloyd’s](https://archive.org/download/HECCR1890/1890.pdf#page=21) | Printed page 11, Wrecked, item 483 gives 134 net tons and stranding on 6 November 1890. | The rescue records cross midnight. See the [separate readings](../newspapers/reviewed/gale.json). |
| [USS Monitor, NOAA](https://monitor.noaa.gov/obxtrail/) | The ship history gives sinking on 31 December 1862. | The page lacks canonical metadata and covers other ships. Only its exact reviewed HTML digest and catalog subject qualify. |

## Agent validation

The test used the production Worker code and a disposable database with the full local catalog. No pilot decisions, credentials or reports were sent to production. Raw private reports, source bodies and logs are excluded from Git.

* Eight ship pairs, one independent web search per assigned document. Eight list agents filed leads. Four secondary readers filed leads and four left the day unresolved. The Marina diplomatic note dates an attack. The Armenian newspaper does not establish a full date. The Apapa and Marquette articles were inaccessible to those agents. The Laconia pair agreed, but the passenger account did not resolve the overnight timing to our standard. Only the three diary pairs advanced.
* An initial automated run could see only the register introduction. Three further agents found revised entries instead. Their unrecognized URLs correctly stayed private. The subsequent review added only the three matched entries and directed readers to the actual daily entries.
* Two six-agent trials used a private local transport for the actual start and file handlers. Each assigned three different ships concurrently, then gave each ship to a fresh agent without the prior date. The test harness claimed the reports under separate disposable accounts and explicitly requested publication. Five of six reports passed on the first attempt in each trial. The rejected reports described hours between attack and sinking or qualified a hit count. After narrowing the uncertainty check, both unedited sets replayed as three corroborated dates each. Withdrawal cleared all six readings. These are repeat runs on the same three ships.
* Four agents independently inspected rendered scans. Three dated leads matched the live PDF pins. One newspaper reader left the day unresolved. Three Monitor searches produced one eligible NOAA reading, one inaccessible Navy source and one unsupported article. The test released only the NOAA date to a disposable feed, built the full snapshot and derivatives, then verified removal from the live projection. No release is inferred from publication.

Repeat with separate guest grants, one agent per document. Keep prior answers out of the prompt. Exercise claims and withdrawals only on a disposable deployment. Record inaccessible sources as such. Continue sampling unseen loss-list rows against independent contemporary accounts before extending the date logic. Neither agreement on a small selected sample nor the mutation checks estimate the error rate on the full catalog.
