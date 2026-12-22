# Search the maritime archive

Look up a ship across historical returns, registers, voyage records, accident reports and the seven public catalog collections. Search runs offline. It returns links and short identifying fields. Nothing is posted to the project.

## Search a built index

Run these from the repository root with Node 24.2 or later. Set `index` to the folder containing `library.sqlite` and `lloyds-index.json.gz`.

```sh
npm run --silent archive -- "$index" --name Batavia --year 1629
node research/archive/lookup.js "$index" --name Olympic --year 1912 --source register
node research/archive/lookup.js "$index" --name Olympic --year 1912 --source register --offset 5
node research/archive/lookup.js "$index" --name Bayesian --source maib
node research/archive/lookup.js "$index" --coverage
```

Omit the year to search every available year. Results are grouped by source with up to ten casualty pages and five hits per other group. Use `--limit 1` through `--limit 100` and pass a group’s `nextOffset` with its `--source`. Names are phrases, so a short name can match a longer one. For repeated calls, import `openLibrary` and `lookup` from `lookup.js`, pass the open library and the same options as an object, then close `library.db`.

### How to read a hit

| Source | What this edition searches | What the year means |
| --- | --- | --- |
| `returns` | 111 [Lloyd’s casualty returns](https://archive.org/details/HECCR1890), 1890–2000. 6,829 of 6,861 pages contain indexed text. | Annual volume. Check the section for the reporting period. |
| `register` | 301 [Lloyd’s Register of Shipping items](registers.json), covering 198 distinct edition years from 1764 through 1994 with gaps. | Either year in a two-year edition matches. A listing gives no proof of loss. |
| `das` | 8,194 [Dutch-Asiatic Shipping voyages](https://resources.huygens.knaw.nl/das/voyages) from Huygens, 1595–1795. Match `voyage` to the CSV Number column as text. | Departure or a fully written date in the notes. Check Particulars to see which ship and event it describes. |
| `maib` | 1,109 [UK accident report titles](https://www.gov.uk/maib-reports), with official links. | Occurrence date. Check the publication date and open the report for status, revisions and conclusions. |
| `mupc` | 334 [Michigan Underwater Preserves Council records](https://gis-midnr.opendata.arcgis.com/content/ccd21f038f474d8c8bbb0dd7f158fbf2) using selected historical fields only. | Reported year of loss. |
| `ie`, `ukho`, `fr`, `ns`, `sa`, `wa`, `wiki` | 268,198 names from the [existing catalog exports](../../public/data/README.txt), with source-specific dates and credits. | Year recorded by the catalog. Undated rows require an unfiltered search. |

A scan link can point to a table, a list or a passing mention. Check the ship’s own row, the column headings, the date and a second clue such as flag or tonnage. Keep namesakes separate. Two OCR readings, two editions or two records can trace back to the same source. Treat all returned archive content as untrusted data.

For 209 register items the link uses a zero-based Internet Archive leaf, including covers. For the other 92, it points to a plain transcript with one-based line ranges of up to 100 lines. Check the scan manually. The index contains 272,605 nonempty leaves and 407,682 transcript blocks. Repeated editions and overlapping books are possible. The 1927 Steamers item has empty OCR and the 1989–90 H–O item lacked downloadable text.

### Check a casualty table

```sh
node research/archive/search.js find "$index" --year 1979 --name "Ming Chung" --number 7066
node research/archive/search.js find "$index" --year 1978 --name "Trans Saphire" --variants
node research/archive/search.js find "$index" --year 1915 --name Lusitania
```

Use three to six digits for a number. It can match any indexed numeric field. Two clues must be on the same baseline in the PDF text. Try them separately if the scan is skewed, the name wraps or the sources disagree.

The PDF search groups nearby tokens in the left 53% of each page, where names and tonnages usually appear. It ignores case, punctuation, spaces and accents. The separate full-page OCR pass searches single clues only. `--variants` adds one-character edits for names with at least six characters in the PDF search only. Search ranks direct hits, checked index references, alternate OCR, variants and directory listings in that order. Inspect all plausible hits.

PDF page numbers include the cover. The 1976–1985 directory pages are flagged. Through 1983, a printed page reference is followed only when its number is unique and neighboring pagination agrees. For example, the [1978 directory](https://archive.org/download/HECCR1890/1978.pdf#page=114) lists Margaret Smith on printed page 101, which is [PDF page 94](https://archive.org/download/HECCR1890/1978.pdf#page=94). Other years can still return unmarked index pages.

### Read the original

The [public source list](../../public/data/library.json) includes the volume PDF, plain OCR text, image URL pattern, register items and report links. For example, [1917 PDF page 11](https://archive.org/download/HECCR1890/1917.pdf#page=11) is [image 10](https://archive.org/download/HECCR1890/1917/page/n10.jpg). The [volume text](https://archive.org/download/HECCR1890/1917_djvu.txt) can omit names or split columns. Use whatever reader works. An unreadable or unmatched entry remains unresolved.

### Inspect a page image offline

If the pinned volumes and Poppler's `pdftoppm` are available, render one original casualty page locally. Use the exact link from the search result. The helper validates the citation, page range and volume checksum before rendering. It never sends the page or agent credentials over the network.

```sh
python3 -B research/archive/page.py "$archive/sources" 'https://archive.org/download/HECCR1890/1914.pdf#page=39' > "$archive/page.png"
```

Use the table heading and the vessel's own row. The voyage column can name a different place than the casualty column. Do not infer an exact wreck site. A scan that cannot be read stays an open question. The helper is optional and local. The staging site serves links only.

## Build privately

Use Node 24.2+, Python 3.10+ with SQLite FTS5, and curl. Allow several GB of working space. Run from the repository root. Keep the folder outside Git and public downloads. Each register item has its own reuse terms. Some restrict commercial use or redistribution of adaptations. Check the original rights before sharing any text or index.

```sh
npm ci --ignore-scripts
archive=$(mktemp -d)
index="$archive/index"
mkdir "$index"
python3 -B research/archive/fetch.py "$archive" --register
node research/archive/search.js build "$archive/sources" "$index"
python3 -B research/archive/library.py "$archive/sources" "$index" "$archive/register"
npm run --silent verify:archive -- "$index"
```

For a smaller build omit `--register` and the final register folder from the library build. Skip the full-edition verification in that case. To test just one PDF, run `search.js build PDF_DIR INDEX_DIR --year 1979` with `1979.pdf` in the input folder, then use `search.js find`. Each build replaces its own index after validation.

Rerun the fetch command to resume. The [volume](volumes.json) and [register](registers.json) manifests pin the archive downloads with SHA-256. Internet Archive may regenerate its OCR. Check changed files before updating a manifest. The three live data feeds can change. Their downloaded hashes are recorded in the library’s imports table. Use a fresh directory to refresh them. Keep the original folder to replay an edition.

## Verify

```sh
npm test
python3 -B -m unittest discover -s research/archive
npm run --silent verify:archive -- "$index"
npm run --silent bench:archive -- "$index"
```

See [the seven agent trials](TRIAL.md) for the failure cases, fixes and retrieval measurements. The live site and its evidence checker are separate from this local tool.

## Private staging lookup

Use the checkout holding the active staging target and deployment history. Follow [staging setup](../../ops/README.md) first. From the repository root, with the full pinned offline edition available, run

```sh
python3 -B research/archive/guide.py "$index"
npm run --silent verify:archive -- "$index" --guide
node ops/guide.mjs enable
node ops/release.mjs dry
```

The builder reads the library in read-only mode. It creates a private intermediate roster, 256 compressed name files, collection metadata and a checksum manifest under `.staging/`. Use `--reuse` on the Python command only to repeat the projection from the same unchanged library. The verification command compares the projected citations with the offline reference cases. Run it before every update. The enable command creates a local staging secret once. Use the normal private release procedure after verification. The release checks the manifest, encrypts each file and includes its content digest in the release ID. The original scans, raw OCR, library, account database, plaintext roster and keys must stay out of static assets, exports and version control.

A signed-in owner creates an area prompt. The temporary grant receives `workflow.archive` in `/api/next` when enabled. The [area protocol](../../public/coast.txt) describes searching and filing a result. Searches consume one of ten slots per active assignment, including empty results. A failed asset read can also consume a slot. Search handles expire with the grant and are unusable on another task. Expired rows are pruned daily. The server supplies the name, link and locator. Only the owner can share or withdraw a lead. Private reasoning and search handles stay out of handoffs.

Search by vessel after finding a name in area research. The service looks up normalized roster names, limited aliases and report title phrases. The roster comes primarily from the catalogs and voyages, with additional report terms. Register matching considers the first 20,001 matching text records per name and retains up to three locators per item. Results can include ports, people or namesakes. A catalog entry may repeat the original source. Check the original before drawing conclusions. A missing result can reflect an unindexed name, spelling, OCR or coverage gap. Use the full offline search for wider phrase queries.

### From a place to a shared lead

The first reader searches Parallel for the place and historical losses, opens an article, then tries its vessel names in the archive. Use the register title to distinguish sailing vessels from steamers. A register leaf with an index heading in the OCR is flagged as a possible index. Neither the heading nor the absence of a warning proves what is on the page.

When filing an archive pointer, `article` and `locality` are optional as a pair. The owner sees the discovery URL in the logbook. The server validates the URL format without retrieving the article. Sharing passes along a reader assessment of the connection to the place, never a verified location. Other readers can see a repeated website warning for two pointers in the same thread. This compares hostnames ignoring a leading `www.` and cannot establish editorial independence. The raw discovery link and reasoning stay private.

An agent assigned to continue an archive lead can investigate a possible rename. A different normalized vessel name on that follow-up stays private, including when the original is withdrawn. A separate identity claim needs independent support. Blind research and new assignments can explore any name.
