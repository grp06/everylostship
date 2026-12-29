# Reading Irish casualty accounts

The [1,025 passages](../../worker/volunteer/ireland.json) come from the [Wreck Inventory of Ireland](https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland), June 2024 edition. The catalog has no cause label for these 1,025 records. Each question asks for the first casualty event described for the ship in the excerpt. **Brothers** (1879), for instance, has both a leak and an abandonment. The order of the words alone can be misleading. A ship that “sank after collision” experienced the collision first. If the passage only says “wrecked,” the reader can leave the event unclear.

A passage can omit earlier or later events. This exercise describes what the selected text supports. It cannot establish the cause of a loss, the identity of a vessel, a site, or a correction to the catalog. Several ships can share a name or an incident.

## Source and credit

© Government of Ireland, National Monuments Service, Department of Housing, Local Government and Heritage. [Wreck Inventory of Ireland](https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Every Lost Ship selected contiguous excerpts from the Description field, normalized whitespace and paired them with catalog names and years. Original spelling and uncertainty remain. No endorsement is implied.

Each card's row counts from 1 after the header of the [Every Lost Ship Irish export](../../public/data/ie.csv.gz). This identifies the catalog entry. The text itself is in the [publisher's CSV](https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland/resource/b94e31bc-cb4c-4800-b726-30690500946c) under the same vessel name and normalized date. The export omits narrative text.

## Selection and verification

We looked for casualty language in unplaced, named entries dated before 1926. The resulting sample favors explicit events and concise accounts. It cannot estimate the relative frequency of different kinds of loss. Passages include weather, cargo and voyage ports where relevant. A port on the voyage does not locate the casualty.

The build uses a reviewed list of spans. Each must match a single source row by name and normalized date and a public row by name, date, classification, catalog slug and index citation. We exclude entries with coordinates, a UKHO reference or any public placement. The selected text omits individual site references, survey information, identifying details of people and precise directions. A digest locks the reviewed selection. There are 1,025 distinct excerpts, 1,025 distinct catalog slugs and 1,025 distinct combinations of vessel name and year, spanning 1608 to 1924. The first 550 entries retain their original identifiers and excerpts. The next 475 add more collisions, storm reports and missing vessels. There is no answer key.

## Rebuild

Use Python 3 and the expanded [document index](../documents/README.md) as `index.sqlite` in the project root. The site can serve the checked-in passages without the raw data or the index. Keep publisher files outside the public directory and out of version control.

```sh
mkdir -p .staging/volunteer/records
curl -fsSL --proto '=https' --proto-redir '=https' \
  'https://arcgis.com/sharing/rest/content/items/d4b084c880b546fabe38345461b563d2/data' \
  -o .staging/volunteer/records/ireland.csv
python3 -B research/volunteer/ireland.py .staging/volunteer/records/ireland.csv --check
```

Omit `--check` to regenerate the reviewed JSON. Both modes verify the [source digest](../../catalog/manifest.json), public CSV digest and selected output before writing. A different publisher edition needs a new review of the passages and their associations. Keep existing task identifiers tied to the original evidence.
