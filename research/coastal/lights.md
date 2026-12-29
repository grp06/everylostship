# Lighthouse history

The atlas uses the nearest named light in the selected circle as a starting point for reading charts and ships’ logs. A lighthouse entry supplies no evidence of a shipwreck. A tower may have been moved, replaced or demolished. Records give no assurance that a light still operates.

## Source

Tristan Hotham (2026), [Lighthouses of the World: Where They Stand, When They Were Built, the Oldest and the Tallest](https://doi.org/10.5281/zenodo.23857614), Zenodo. Adapted from `lighthouses/data/lighthouses.csv` under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The survey derives these fields from [Wikidata](https://www.wikidata.org/) ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)). Each displayed entry links to its Wikidata item, which can change after the survey. We omit the separately licensed list of tallest lighthouses.

## Selection

Of 9,770 rows, **7,862** have one recorded position and pass the name filters. We drop blank and generic names, ID placeholders and labels indicating unrelated features such as airfields. These filters rely on labels and cannot verify an individual site. Lake and river lights remain in scope. Geographic completeness varies with local contributions to Wikidata.

**5,335** entries have a single recorded inception year in the range 1600 to 2026. We omit dates from earlier periods where precision is uncertain, dates beyond the survey year and records with competing dates. Even a single year can refer to an earlier light on the same site. It cannot establish when ships first used the light.

`worker/tail-lights.json` contains rows sorted by latitude in the form `[lat, lon, numeric Wikidata ID, name, optional year]`. The radius check uses the positions as published. Search returns the distance to the recorded site and its individual Wikidata link. Different towers can share a name or a position.

## Rebuild

Run from the project root with Python 3.8+ and Node 24. The builder verifies the ZIP SHA-256 (`3dbf73571d31cf74877b65139e81919e24838d6f98a6a5549057092a9b97154c`) before parsing and works offline after the download.

```sh
mkdir -p .staging/tail
curl -fL 'https://zenodo.org/api/records/23857614/files/lighthouses_data_and_code.zip/content' -o .staging/tail/lights-data.zip
python3 research/coastal/lights.py .staging/tail/lights-data.zip
node --test tests/tail-lights.test.js
```
