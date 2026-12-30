# Historical Admiralty charts

The atlas offers a chart as a way to look up old coastal names in ships’ logs and newspapers. The ship report count, public cells and markers stay unchanged. This collection cannot establish an incident, date or wreck location. **Never use these sheets for navigation.**

## Sources and credit

The [UK Hydrographic Office](https://commons.wikimedia.org/wiki/Creator:United_Kingdom_Hydrographic_Office) published the charts. Wikimedia Commons contributors cataloged, scanned or supplied scans, and georeferenced them. The index links to each file page, with the original scan, source, history and rights statement. It ships no images. For example, [Admiralty Chart 3662, Little Aden Harbour](https://commons.wikimedia.org/?curid=144783679), published in 1957, lists a scale of 1:7,200. The source markup is preserved in [this revision](https://commons.wikimedia.org/w/index.php?oldid=1034330495).

We include only files explicitly marked [PD-UKGov](https://commons.wikimedia.org/wiki/Template:PD-UKGov) on Commons. Check each file page for reuse in your jurisdiction. The index extracts and sorts catalog facts. Credit for the source metadata goes to [Wikimedia Commons contributors](https://commons.wikimedia.org/wiki/Category:Admiralty_Charts_by_number). Commons [reuses structured data under CC0 and licenses page text under CC BY-SA](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia). To the extent attribution and share-alike apply to the adapted metadata, the index is available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Source revision IDs in each row link to the contributors and their changes at `https://commons.wikimedia.org/w/index.php?oldid=REVISION`.

## Coverage and limits

The December 29, 2026 UTC snapshot includes 443 sheets dated 1849 to 1975 from 3,488 Commons files in the chart-number categories. Only 1,422 files had both latitude and longitude fields. European waters account for over half of the selected sheets. Several places have multiple editions. A missing sheet means only that this subset has no match.

The builder requires one georeferenced map with ordered bounds, a known scale between 1:1,000 and 1:250,000 and a diagonal up to 180 km. It rejects implausible dimensions, dateline crossings, ambiguous filenames, conflicting catalog dates or chart numbers, scale conflicts in the description and obvious regional sign errors. It also checks for a shared place word in the filename and description. This can miss older spellings. Matching catalog fields cannot detect all transcription or georeferencing errors.

The search center must lie inside the catalog rectangle. The rectangle can contain margins or land outside the survey. A sheet may cover only part of the selected circle. The year is the catalog publication year. The scanned edition can show later corrections. Readers should check the sheet itself before relying on a historical name.

The offline rows are `[south,north,west,east,scale denominator,page ID,revision ID,chart number,short name,publication year]`. The first containing row wins. Larger-scale sheets come first, then more recent publication years, then lower page IDs. Radius changes do not expand the chart search. Coordinates describe sheet extents only and are omitted from leads.

## Verify or refresh

Run from the repository root with Node 24. Tests are offline. Replay fetches the selected file descriptions by pinned revision in nine serial calls to the [Commons API](https://commons.wikimedia.org/w/api.php) and compares the resulting bytes. Subsequent replays use only the ignored cache in `.staging/tail/charts/`. Commons file moves or deleted pages may require review.

```sh
node --test tests/tail-charts.test.js
node research/coastal/charts.mjs --fetch --replay
node research/coastal/charts.mjs --replay
```

To reassess the collection, start with a fresh cache. Use `node research/coastal/charts.mjs --fetch` to compare the live category index. This reads public file descriptions in serial batches of 50. If Commons asks for a delay, honor it before resuming. Review changes before using `node research/coastal/charts.mjs --write`. Recheck attribution, dates, source links, size and the tests on any refresh.
