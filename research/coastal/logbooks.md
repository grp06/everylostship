# Ships’ logs

This offline sample offers a named voyage, a day to look up and a weather observation. For example, open the [Abel Tasman voyage](https://doi.org/10.1594/PANGAEA.745984), choose the tab-delimited file and search for `1827-09-04`. In the wind direction column, code 361 means calm. The date and observation identify an entry in a published transcription. The historical position is approximate. The archive may give a different date on the manuscript page.

Treat each result as a starting point for reading a ship’s log. Keep it separate from casualty evidence, reports, markers and shipping density estimates. Coverage reflects surviving, transcribed logbooks and the quality filters below. It favors North Atlantic and European trade routes. An empty search cannot show that nobody sailed there.

## Attribution

García-Herrera, Ricardo (2007), [CLIWOC Database 2.1 (final release, original IMMA format)](https://doi.org/10.1594/PANGAEA.743343), PANGAEA.

In Jones, Philip D, Wheeler, Dennis A, Können, Gunther P, Koek, Frits B, Prieto, Maria del Rosario and García-Herrera, Ricardo (2007), [Climatological observations from ship logbooks between 1750 and 1854 (release 2.1)](https://doi.org/10.1594/PANGAEA.611088), PANGAEA.

Voyage tables by García-Herrera, Ricardo, Können, Gunther P, Wheeler, Dennis A, Prieto, Maria del Rosario, Jones, Philip D and Koek, Frits B (2010), *Meteorological observations during [named ship] cruise …*, PANGAEA. Each result links to its individual voyage DOI, which gives the full citation and archive credit. Adapted under [CC BY 3.0 Unported](https://creativecommons.org/licenses/by/3.0/). We selected, matched, normalized, thinned and summarized the observations. We use [DataCite](https://api.datacite.org/dois) titles and geographic bounds for matching and display. See the [fixed-width field descriptions](https://stvno.github.io/page/cliwoc/) for CLIWOC position and weather codes.

## Selection and limits

* We parse the original 287,114 fixed-width records, using the release's standardized date and Greenwich longitude. PANGAEA supplies the series membership. DataCite provides 5,155 titles with a parseable start day and a single bounding box. The builder requires the same named ship and start date, then the same four geographic extremes within one logbook. It accepts only the initial segment attaining those extremes, stopping at a date reversal, repeated date, gap over seven days, ship change or point outside the bounds. It skips ambiguous matches and unnamed vessels. This conservative join loses many real entries. The bounds do not constitute independent confirmation of each daily position.
* The selected day must fall in 1750–1854 and agree with the unshifted Gregorian logbook date. Entries need a weather flag or usable wind direction. We skip interpolated and inserted coordinates and require at least one neighboring day. A jump of more than 485 km between consecutive days disqualifies the entry. This is a plausibility screen, not an accuracy guarantee. The database can contain erroneous dates, uncertain meridians and transcription errors.
* Both coordinates come from navigation observations (position codes 2/2) for 19,822 entries. In 1,153 entries one component uses dead reckoning. We retain those only alongside a 2/2 observation on an adjacent day, and flag that uncertainty. Navigation observations can themselves be imprecise. We round wind direction to eight compass points, preserve codes for calm and variable winds, and show up to two reported weather flags. A missing flag does not establish fair weather.
* We keep one recorded point per 0.1-degree square, preferring the stronger position method, then a reported weather event, then source order. To fit the Worker bundle, the offline builder then filters the 38,726 eligible observations to the vicinity of the published atlas shoreline. It retains every point within 300 km of any vertex, including lake shores and islands, plus extra points in adjacent 300 km Cartesian grid cells. This preserves coverage for all benchmark-eligible centers even at the atlas maximum of 250 km. It omits some open-ocean entries. The result is **20,975 entries from 1,002 voyages with 293 distinct ship labels**. A label can refer to multiple ships. A route shown in the citation comes from the voyage title. It does not establish a stop in the search circle.
* The Worker parses only overlapping latitude bands. It measures great-circle distance to the indexed observation and selects the nearest one inside the search radius. It never fills gaps between observations. A lead exposes no location fields or map links. The historical data must never be used for navigation.
* The bundled JSON contains `ships[doi suffix] = [ship, optional origin, optional destination]` and latitude bands of sorted `[lat, lon, doi suffix, YYYYMMDD, wind code, seven weather bits, dead-reckoning flag]` rows. The bands are serialized separately to bound request work. All source data stays local during searches. A reader can follow the linked DOI to PANGAEA.

## Verification and rebuild

Before the shoreline filter, we checked 687 entries across 20 voyage tables for agreement on the date, source position, weather flags and wind code when used. We took five examples and 16 more DOIs with `random.Random(258).sample(sorted(doi_numbers), 16)` in Python 3.15. The two sets shared one voyage. For example, [Conway on 2 December 1820](https://doi.org/10.1594/PANGAEA.747943) has rain and fog, [Echo on 19 March 1837](https://doi.org/10.1594/PANGAEA.748774) has variable winds and [Hoop on 4 May 1791](https://doi.org/10.1594/PANGAEA.749630) reports ice. Search for the observation date in the daily table. Its published line numbers can differ from the raw file’s row order.

From the repository root with Python 3.9+ and Node 24, run

```sh
python3 research/coastal/logbooks.py .staging/tail/logs
node --test tests/tail-logs.test.js
```

The build needs Node 24 and the pinned public `public/atlas/coast.bin.gz` for the offline shoreline filter. The first build downloads the original ZIP, [series record](https://ws.pangaea.de/oai/provider?verb=GetRecord&metadataPrefix=pan_md&identifier=oai:pangaea.de:doi:10.1594/PANGAEA.611088) and six DataCite metadata batches. The builder pins the archive, series membership and normalized metadata with SHA-256. The 2.46 GB expanded logbook file is read directly from its ZIP. Subsequent builds use the local cache.
