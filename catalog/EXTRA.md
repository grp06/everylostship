# Regional collections

The catalog can read four more collections with `--extras <folder>`. Use a new private folder outside the checkout for each edition. Never publish the source files or extracted locations. The build only passes through a small set of historical fields. See [extra.py](extra.py) for the edition, checksum, required credits and source-specific checks.

| Collection | Input rows | Selected here | Limits |
| --- | ---: | ---: | --- |
| [Nova Scotia](https://data.novascotia.ca/Arts-Culture-and-History/Marine-Heritage-Shipwrecks-Database/rq3a-h5hk) | 4,939 | 4,909 | Incidents include strandings and damage. Matching source name, date, event and vessel type count once. January 1 dates are reduced to years. Conflicting nameplate years and loss dates leave the date blank. |
| [Shom](https://diffusion.shom.fr/donnees/base-de-donnees-maritimes-et-littorales/epaves.html) | 4,787 | 2,085 | Wreck layer only, including overseas territories. Omit aircraft, fragment labels, alternative names and unclear names. Only dates in recognizable opening event phrases are extracted. Other records can be undated. |
| [South Australia](https://data.sa.gov.au/data/dataset/maritime-register-relic-images) | 751 | 685 | The 2017 Maritime Register XML includes named ships, unidentified objects and relics. Exclude relic labels and marked protected zones. Omit narrative, imagery and location fields. |
| [Western Australia](https://catalogue.data.wa.gov.au/dataset/shipwrecks) | 305 | 142 | Partial public service covering ships, aircraft and relics. Keep only named shipwreck records with usable dates. Do not infer dates from serial numbers. |

These counts precede the shared publication filters. They count records, and several can describe the same incident. Public ship pages may refer to a loss without any identification of physical remains. The state extracts in Australia are separate from the Australian national database.

## Reproduce the input folder

From the repository root, run the following in Bash. This needs curl, Python 3 and bsdtar with 7-Zip support. All four archives are publicly licensed. Their URLs can deliver new editions over time. The importer fails closed if any source is missing, truncated or changed.

```bash
set -eu
extras=$(mktemp -d)
download() {
  curl --fail --silent --show-error --location --proto '=https' --max-time 180 \
    --output "$extras/$1" "$2"
}
download ns.csv 'https://data.novascotia.ca/api/views/rq3a-h5hk/rows.csv?accessType=DOWNLOAD'
download fr.7z 'https://services.data.shom.fr/INSPIRE/telechargement/prepackageGroup/EPAVES-PACK_DL/prepackage/EPAVES_PACK/file/EPAVES_PACK.7z'
bsdtar -xOf "$extras/fr.7z" EPAVES_PACK/CSV/WRECKS_DIFF.csv > "$extras/fr.csv"
download sa.xml 'https://data.sa.gov.au/data/dataset/7d6268cf-2f79-4a69-9254-6085e283a8f4/resource/ae5604a4-be6b-407b-92f7-d076de7ad625/download/maritimeregister.20170518.xml'
download wa-data.json 'https://public-services.slip.wa.gov.au/public/rest/services/SLIP_Public_Services/People_and_Society/MapServer/0/query?where=1%3D1&outFields=unique_num%2Cname%2Ctype_of_si%2Crig%2Cwhen_lost%2Cprotected%2Csunk_code&returnGeometry=false&orderByFields=oid&f=json'
python3 - "$extras" <<'PY'
from collections import Counter
from catalog.extra import extra
import sys
print(Counter(row["source"] for row in extra(sys.argv[1])))
PY
python3 -m unittest discover -s tests -p 'test_extra.py'
echo "Pass --extras $extras to the catalog builder"
```

Before changing a pinned edition, verify the license, source fields and expected row count. Check for new aircraft, uncertain labels, directions, locations, private information or identifiers embedded in names or codes. Inspect aggregate counts and public differences offline. Use the raw input checksum for each source, except Shom, where the pinned checksum is for the extracted wreck CSV. Update the manifest in [extra.py](extra.py) only after validating the differences. Keep the previous working edition until the new catalog passes the same checks.

## Credits and reuse

- Maritime Museum of the Atlantic. Contains information licensed under the [Open Government Licence – Nova Scotia](https://novascotia.ca/opendata/licence.asp).
- Shom, [Épaves et obstructions](https://dx.doi.org/10.17183/EPAVES_OBSTRUCTIONS). The normalized selection is shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Government of South Australia, Department for Environment and Water. Adapted from the Maritime Register XML under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Western Australian Museum. Adapted from Shipwrecks (WAM-002) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Retain attribution when reusing these records. The software license covers code only.
