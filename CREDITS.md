# Credits

George Pickett founded Every Lost Ship and supplied the opening research. The original case summaries describe working hypotheses. Each [case](public/cases.js) links to its starting records. Archives and publishers retain their respective rights to linked material. This project's license does not grant rights to reproduce those materials or private submissions.

[Newsreader](https://github.com/productiontype/Newsreader), [Instrument Sans](https://github.com/Instrument/instrument-sans) and [IBM Plex Mono](https://github.com/IBM/plex) are self-hosted under the SIL Open Font License. The [font directory](public/fonts) includes the license files.

The [clipper illustration](public/clipper.png) was generated for this site. It depicts an imaginary ship and is not an archival image.

<details>
<summary>Illustration prompt</summary>

An original exquisitely detailed 19th-century steel engraving, a majestic three-masted square-rigged clipper under full sail, seen from the starboard quarter, bow pointing left, sails billowing in wind, pennants flying, dramatic bow waves in a choppy ocean. A few distant seabirds. Pure very dark petrol navy blue ink linework on pure white blank paper, finely hatched shadows, intricate rigging and distinctive silhouette, dignified historical nautical engraving from a maritime gazette. Wide horizontal vignette, aspect ratio 3:2. Complete ship entirely in frame, keel to topmast, centered, filling most of height, surrounded by a few dynamic engraved breaking waves which softly taper to nothing on both sides and bottom. Preserve unprinted white margins all around, WHITE sky with very few faint etched suggestions of clouds. No coastline, no other ships, no tonal background or paper texture, no rectangle, no border, absolutely no text or labels, no numbers or typography. A beautiful standalone bookplate illustration that floats on a blank page.

</details>

## Catalog sources and reuse

The [Apache 2.0 license](LICENSE) applies to the software. Each catalog collection carries its own terms. The [downloads](https://everylostship.com/sources), [release manifest](public/data/index.json) and [data guide](public/data/README.txt) include attribution and license links. Use the [source manifest](catalog/manifest.json) for input editions and checksums.

Every Lost Ship selected and normalized names, dates and historical fields, added broad regions where available and supplied page slugs. Some regions include nearby waters. The downloads omit positions, source identifiers and raw notes. Retain the original credits, license links and modification notices. Share adaptations of CC BY-SA material under the same or a compatible license.

| Collection | Credit and terms |
| --- | --- |
| [Lists of shipwrecks](https://en.wikipedia.org/wiki/Lists_of_shipwrecks) | Wikipedia contributors via Tristan Hotham’s [World Shipwrecks](https://github.com/Tristan-Hotham/world-shipwrecks) extract ([2026 release](https://doi.org/10.5281/zenodo.23850289)). Adapted list data under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). |
| [Wrecks and obstructions](https://www.admiralty.co.uk/access-data/marine-data) | UK Hydrographic Office. Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). |
| [Wreck Inventory of Ireland](https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland) | © Government of Ireland, National Monuments Service, Department of Housing, Local Government and Heritage. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| [Marine Heritage Shipwrecks Database](https://data.novascotia.ca/Arts-Culture-and-History/Marine-Heritage-Shipwrecks-Database/rq3a-h5hk) | Maritime Museum of the Atlantic. Contains information licensed under the [Open Government Licence – Nova Scotia](https://novascotia.ca/opendata/licence.asp). |
| [Épaves et obstructions](https://diffusion.shom.fr/donnees/base-de-donnees-maritimes-et-littorales/epaves.html) | Shom, [doi:10.17183/EPAVES_OBSTRUCTIONS](https://dx.doi.org/10.17183/EPAVES_OBSTRUCTIONS). Adapted wreck selection under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). |
| [South Australian Register of Historic Shipwrecks](https://data.sa.gov.au/data/dataset/maritime-register-relic-images) | Government of South Australia, Department for Environment and Water. Adapted from the Maritime Register XML under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| [Shipwrecks (WAM-002)](https://catalogue.data.wa.gov.au/dataset/shipwrecks) | Western Australian Museum. Adapted public historical fields under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |

[Featured histories](catalog/features.json) cite their own sources. Historical research only. Never use these records for navigation. No endorsement by the source publishers is implied.

## Research and attribution

The [100-case trial](https://everylostship.com/research) starts from UK Hydrographic Office records and, where available, Wikipedia comparisons credited above. [Individual findings](research/trial.json) cite [Lloyd’s Register casualty returns](https://archive.org/details/HECCR1890) and other historical sources. See the [trial method](research/TRIAL.md) and [scan checksums](research/trial-volumes.json).

The trial and opening case studies are separate from volunteer scores. Shared contributions credit the researcher’s chosen pen name or linked GitHub handle. An automated text match can miss a conflict or a namesake. Check the cited source before relying on an answer.

## The opening records

The 50 [unnamed loss briefs](public/inventory.js) are adapted from the UK Hydrographic Office [Wrecks and Obstructions Text File](https://datahub.admiralty.co.uk/portal/home/item.html?id=60c0908526b844a68494c038a457e1a7), October 2026. Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Historical research only. The UK Hydrographic Office does not endorse this project. Do not use these briefs for navigation.

The source ZIP had SHA-256 `9d02a418f08582dbd9eabd0b8821ec8a877649dfeb9c8a93f514491a01fa04cf`. The download is updated periodically. Our copy had 103,244 rows including obstructions. Of those, 42,630 had an empty name field and a populated wreck category. Filtering status, type, potentially sensitive descriptions and dates in the 1800s and 1900s left 118 candidates with eight-digit loss dates. We selected 50 for this first investigation set. These counts describe inventory fields, not unique unidentified shipwrecks. The public briefs omit positions, chart references and survey identifiers. Their labels are editorial.

### Case studies

- [Sleipner](https://everylostship.com/case/loss-19760712) draws on the [1976 Lloyd’s Register casualty return](https://archive.org/download/HECCR1890/1976.pdf#page=35), printed page 38, and [Benedykt Hac’s 2016 study](https://bibliotekanauki.pl/articles/111504.pdf), page 101.
- [Dai Lung](https://everylostship.com/case/loss-19831121) draws on the [1983 Lloyd’s Register casualty return](https://archive.org/download/HECCR1890/1983.pdf#page=66), PDF page 66, and [USS Kirk to the Rescue](https://archive.org/stream/allhands8041unit/allhands8041unit_djvu.txt), US Navy, All Hands, May 1984, page 43. The linked photograph is credited to Frank Jett.
