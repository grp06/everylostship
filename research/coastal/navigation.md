# Navigation history

These are starting points for archival work. The Worker uses four snapshots from this builder and links each answer to a specific source. No point becomes a wreck report or a marker. Port registers can be out of date, storm tracks can be interpolated and coastal observations can reflect instrument readings or field accounts. A track point alone cannot establish conditions or damage at a town. Never use these indexes for navigation or hazard warnings.

The atlas selects the closest indexed point of each kind inside the circle, with no expansion or interpolation. A voyage must match a town the atlas already placed inside the circle. Its log position can lie outside. Source order is editorial. The other collections have their own notes on [logs](logbooks.md), [charts](charts.md) and [lights](lights.md).

## Rebuild

Use the retained inputs below, captured December 29, 2026. Store the exact response bytes under the given filenames outside version control. The live services update in place. Compare SHA-256 before rebuilding. If a source changes, review the new edition, page totals, identifiers and links before refreshing the snapshot and tests. The atlas never runs this download or build on a visitor's machine.

Run from the repository root with Python 3.9+ and Node 24. The builder reads the atlas gazetteer in read-only mode and writes the four `worker/tail-*.json` indexes named below. No API keys or third-party Python packages are required.

```sh
export WORLD_FILE="$PWD/World.sqlite"
python3 -B research/coastal/navigation.py .staging/tail
node --test tests/tail-navigation.test.js
```

| Input | SHA-256 |
| --- | --- |
| World.sqlite | `ede6ab4cc54ec59f67deb39e8110a00d6a54f34cf93be278f3d70a48f32bbfe4` |
| wpi-all | `6b9dfe0e1bf7a8ed51bc53100eb44aa648cadded575ce97466e9e9f21b2351ae` |
| ibtracs-data | `aff81905546db64b2fc25f18dbeafe2e0804f5a0fb65b94a41fcf1ea4c12d50e` |
| hazel/1.json through hazel/156.json, concatenated in numeric order | `5d396ff51dd0d63649e87342f5fedb6550bae225b6ea862e934117a70296b193` |
| aowl.zip | `b7e8ea385a235b3c7bf79324c113135038af0f7e7d1c23f833354d4edbb11790` |
| aowv.zip | `495f59d3fb752247d68255a96bf0e86a5d69fd63ccd3771a0132187b2e06d5f9` |

## Ports

`wpi-all` is the [Esri World Port Index layer](https://www.arcgis.com/home/item.html?id=b04b76b94059436e93757c301c10026c) based on the National Geospatial-Intelligence Agency's Publication 150. This snapshot uses the Esri service named WPI_Ports2017. Check the [current NGA publication](https://msi.nga.mil/publications/WPI) for changes. The layer identifies port data as public domain. This adaptation carries no US government endorsement or warranty. Use at your own risk.

Save [the ordered feature query](https://services2.arcgis.com/jUpNdisbWqRpMo35/arcgis/rest/services/WPI_Ports2017/FeatureServer/0/query?where=1%3D1&outFields=World_Port_Index_Number,Main_Port_Name,Latitude,Longitude,Country_Code,UN_LOCODE,Harbor_Type,Harbor_Size&returnGeometry=false&orderByFields=World_Port_Index_Number&f=json) as `wpi-all`. From 3,807 rows, `tail-ports.json` keeps 3,803 positions, names and unique positive index numbers. A modern register entry helps compare historical spellings. It cannot establish a port's opening date.

## Tropical cyclone tracks

Gahtan, J. et al. (2024), [International Best Track Archive for Climate Stewardship (IBTrACS), v04r01](https://doi.org/10.25921/82ty-9e16), NOAA NCEI. See also [Knapp et al. (2010)](https://doi.org/10.1175/2009BAMS2755.1). Save the [since-1980 CSV](https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.since1980.list.v04r01.csv) as `ibtracs-data`. NOAA public data, accessed December 29, 2026. Links open the NCICS track by storm identifier.

`tail-storms.json` keeps 23,994 distinct points for 1,778 tracks. Both season and UTC date must be through 2024. Only named main-track tropical points (`NATURE=TS`) with recorded distance to land from 0 through 70 km qualify. Names use the builder's Latin alphabet filter. Longitudes wrap at 180 degrees. Dates refer to track points. Neither landfall nor storm intensity is inferred.

## Coastal observations

National Geophysical Data Center / World Data Service, [NCEI/WDS Global Historical Tsunami Database](https://doi.org/10.7289/V5PN93H7), NOAA National Centers for Environmental Information, accessed December 29, 2026. Access is unrestricted. NOAA offers no warranty of completeness or accuracy.

Save [runup page 1](https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/tsunamis/runups?sourceMinYear=1600&sourceMaxYear=2025&sourceMinEventValidity=4&doubtful=n&itemsPerPage=200&page=1) as `hazel/1.json`. Increment the final page parameter through 156. The builder checks all 31,194 distinct records. It keeps published, non-doubtful [measurements](https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/descriptors/tsunami/runup/measurement-types) with an event ID, definite source event, label of 2 to 68 characters, nonzero coordinates and a reported height above zero and below 100 metres. We keep one observation per coordinate pair for tide gauges (type 2) and one per quarter-degree sample for eyewitness reports and field surveys (1, 4, 5, 8). Only the original observation coordinates are used in searches. Latest source year wins (1600 through 2025), then measurement priority and record ID. The 1,547 station entries and 1,911 other observations in `tail-gauges.json` link to individual runups. The source year can differ from the local arrival year.

## Historical voyage references

Two [Whaling History downloads](https://whalinghistory.org/participate/download/) by New Bedford Whaling Museum, Nantucket Historical Association and Mystic Seaport Museum, Inc., adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

- [American Offshore Whaling Logbook Data](https://whalinghistory.org/aowl/AmericanOffshoreWhalingLogbookData.zip), September 16, 2025, saved as `aowl.zip`.
- [American Offshore Whaling Voyages: A Database](https://whalinghistory.org/aowv/AmericanOffshoreWhalingVoyages.zip), June 19, 2026, saved as `aowv.zip`.

We join the ship name by voyage ID and keep the first eligible dated place reference per town from CoML, Maury or Townsend (1700 through 1925). The accent-folded name must match exactly one [GeoNames](https://www.geonames.org/) city within 25 km of the recorded position (GeoNames, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The runtime checks ID, name and country again for all 34 entries in `tail-voyages.json`. The logbook viewer filters by voyage. Look up the date and place in the transcription. Estimates and interpolated positions make a port call uncertain.
