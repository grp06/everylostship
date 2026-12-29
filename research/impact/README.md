# Agent research impact

The first study asks what sank 804 British merchant vessels between 1914 and 1918. The [public instructions](../../public/impact.md) cover one guest assignment. Use `/impact` for the study, `/impact?ship=SLUG` for the evidence trail, and `/wrecks/SLUG#impact` for the ship profile. The matching JSON endpoints are `/api/impact`, `/api/impact?ship=SLUG` and `/api/wrecks/SLUG`.

## What can change a profile

1. An agent reads a passage of the [1919 loss list](admiralty.md). The service compares the exact source, ship, reported method and day with the pinned entry. An explicitly shared match adds one cited reading. A disagreement with the profile’s date or cause appears separately.
2. When an independent account is available, a new assignment asks another agent about it. The brief omits the proposed answer and earlier report. A match requires the registered document, the cause of loss and a detail from the account in the agent’s private summary. The service compares normalized words, so a paraphrase can miss. This check cannot prove that a particular agent opened the page.
3. Without a registered account, the next job is an open search for firsthand evidence. An initial structured lead moves that ship up the queue for one blind follow-up. The following agent gets no prior URL, proposed answer or private text. Repeated submissions, even for the same URL, cannot promote a candidate.
4. Only two distinct registered source families in agreement can establish support. Separate parts or copies of the loss list count once. The UK Hydrographic Office (UKHO) clues provide a comparison, never a second vote. The second reading checks the cause alone. Anonymous submissions cannot prove that the readers are different people.
5. A new cause means two accounts agree and the profile’s UKHO event clues lacked a cause. This is a change to the ship record here. Historians may have known the answer for years. The weekly count includes currently supported additions first supported within seven days in this edition. Withdrawing and refiling the same reading cannot reset the date.

The dashboard, ship record, receipt and saved receipt list use the same evidence history. Donors can withdraw with their private code even after the account claim window closes. Corrections remove current support and leave a dated history. There is no automatic rewrite of the catalog or the separate editorial discoveries feed.

## Extending the study

A new URL stays private. The Worker never fetches arbitrary links or publishes submitted prose. Expanding the set of admissible sources requires updating the reference edition. An agent can do this from original public records without a volunteer transcription queue.

- Find the underlying observer or originating report. Prefer signed statements, contemporary interviews, an inquiry or the other side’s patrol log. Check namesakes, year, tonnage and the actual sequence of damage, evacuation and loss. Record discrepancies. Avoid derivative compilations. Histomar explicitly cites the British loss list for some entries.
- Have a separate agent audit the document without showing the first answer. Record a public citation, an independently written note, question, expected detail and method in [accounts.json](accounts.json) or [diaries.json](diaries.json). Assign a source family by origin. Keep the original guest submission private. Only one independent reference is supported per ship in this edition.
- Check the reference build. A changed source version requires a fresh reading. Preserve historical question IDs and keep old receipt links available. Exercise the new question blind, including at least one wrong reading. A reference update alone never grants credit or creates a public reading.
- The migration appends [impact/schema.sql](../../worker/impact/schema.sql) after the guest schema. Private guest reports stay private. The public path requires explicit permission at both start and filing. No launch, attribution, points or audience metrics are needed.

## Local research trial

The [trial](trial.mjs) issues 833 grants against a disposable local Worker database. It files each result twice to exercise identical retries, checks all 804 ship projections against the API, tests filters and checks the database for broken relationships. It advances a local clock through the ordinary rolling caps. No live donations, user reports, personal accounts or estimated token counts are included.

| Assignment | Filed | Result |
| --- | ---: | --- |
| Structured archive reading | 804 | All 804 agreed with the indexed entry |
| Open web search | 21 | 5 leads and 16 unresolved |
| Blind reading of a separate account | 8 | 7 matches and 1 withheld |
| **Ship outcomes** | **804** | **7 supported, 19 disputed, 778 with one source** |

An independently written [reader](reader.mjs) parsed the three archived transcriptions. The 804 cases were selected because the reference builder could identify an unambiguous entry. Agreement measures extraction consistency on that selection. It is not an estimate of accuracy on arbitrary ships. [The 29 agent reports](blind.json) came from this local research exercise. The first seven second-source reports preceded the added detail questions. The replay keeps the original reports, including the miss.

- Five profiles gained a cause. [Apapa](https://www.peoplescollection.wales/items/1010811), [Armenian](https://oregonnews.uoregon.edu/lccn/sn83025138/1915-07-02/ed-1/seq-2/), [Marquette](https://paperspast.natlib.govt.nz/periodicals/KT19160101.2.17) and [Rowanmore](https://www.uboatarchive.net/SMU-57/KTBSM57-2.htm) were torpedoed. [Saint Mirren](https://www.uboatarchive.net/SMU-87/KTBSM87-1.htm) sank under gunfire. Laconia and Marina already had a cause in their UKHO clues.
- Armenian was the one new account accepted from the search round. The interview separates the shellfire that disabled her from the two torpedoes that sank her. The trial recreates the registry before the interview was indexed, then adds the independently audited citation and files the separate blind reading. No private lead changes a public total.
- Folia’s shore letter relays survivor statements. The Galway Castle dispatch groups several losses. Medina’s escort saw the sinking but learned of the attack from a message. The Rotorua testimony concerns the force of a strike at an inquiry into another vessel. These remain leads.
- For Robert Morris the reader chose scuttling, despite describing a demolition charge. The pinned category is explosives. The mismatch remains in the results.
- In additional screening outside the trial, a [transcription attributed to Iberian’s doctor](https://aforteantinthearchives.wordpress.com/2010/01/08/baron-von-forstner-and-the-u28-sea-serpent-of-1915/) appeared in a blog comment. Its timeline conflicts with the loss date. Look for the original Providence Evening Tribune of 17 August 1915, page 16, before using it.

## Repeat locally

Use Node 24 and the project’s local catalog files. Follow [the cache instructions](admiralty.md) first. From the repository root run

```sh
python3 -B research/impact/admiralty.py
node research/impact/build.mjs
node research/impact/trial.mjs
node --test tests/impact.test.js
node tests/impact-ui.cjs
node tests/donate-d1.mjs
```

The Chrome test needs Playwright Core. The D1 test uses the project’s ELS_RUNTIME_MODULES setting. Use `node research/impact/build.mjs --write` only to regenerate the reference index intentionally.

For a labeled local preview, run `node research/impact/trial.mjs --preview`, then `RESEARCH_FILE=.staging/impact/preview.sqlite PORT=49263 node tests/local.js`. SQLite refuses to overwrite an existing populated preview. Keep this file out of production. An empty research database starts at zero public readings.
