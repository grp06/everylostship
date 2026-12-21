# Find a page in Lloyd’s casualty returns

Search the 1976–1985 [annual scans](https://archive.org/details/HECCR1890) by ship name, a number such as gross tonnage, or both. The command returns links to physical PDF pages. Check the original table before quoting a row. A number could be a year, a vessel number or another measurement.

## Try one volume

Use Node 24.2 or later. From the repository root, run `npm ci --ignore-scripts`. If you already have the scans from [the archive trial](../TRIAL.md), point `pdfs` at their folder and skip the download. Keep both folders private and outside the checkout.

```sh
pdfs=$(mktemp -d)
index=$(mktemp -d)
curl -fsSL https://archive.org/download/HECCR1890/1979.pdf -o "$pdfs/1979.pdf"
node research/archive/search.js build "$pdfs" "$index" --year 1979
node research/archive/search.js find "$index" --year 1979 --name "Ming Chung" --number 7066
```

This should return [PDF page 37](https://archive.org/download/HECCR1890/1979.pdf#page=37). The printed number is 41. Count the cover when opening a scan locally.

To build all ten volumes, put `1976.pdf` through `1985.pdf` in the same folder, then omit `--year` from the build. Each build replaces the index in that folder after checking every requested file against the [pinned hashes and page counts](../trial-volumes.json). The tool uses the embedded OCR and runs offline. The compressed index contains derived archive text. Keep it out of Git and public downloads.

```sh
node research/archive/search.js build "$pdfs" "$index"
node research/archive/search.js find "$index" --name "Margaret Smith"
node research/archive/search.js find "$index" --year 1978 --name "Trans Saphire" --variants
node research/archive/search.js find "$index" --year 1979 --number 7066
```

## Read the results

- `exact` matches complete adjacent tokens after folding accents, punctuation, case and spacing. A shorter name can occur inside a longer name. `--variants` also allows one insertion, deletion or substitution for names of at least six characters.
- `number` searches for three to six digits and accepts split thousands. Supplying both clues requires them on the same horizontal line. Try them separately if the name wraps, the scan is skewed or the sources disagree.
- `directory: true` marks an alphabetical listing. In 1976–1983, an `index reference` follows a printed number beside the name only when a unique page and nearby pagination support it. Follow `via` to check that reading. For example, the [1978 listing](https://archive.org/download/HECCR1890/1978.pdf#page=114) points to printed page 101 for Margaret Smith, which is [PDF page 94](https://archive.org/download/HECCR1890/1978.pdf#page=94). The last two years use category codes.
- Direct matches come first, then index references, variants and directory pages. Results omit scan text. A listing and its table are one source. Nothing is submitted to the site.
- `coverage` reports the volumes searched and pages with at least one indexed token. Table searches use the left 53% of the page where names and tonnages usually appear. An empty result can reflect cropped text, OCR errors or a missing column. It says little about a ship’s fate.

## Replay the retrieval check

Run `node --test tests/archive-search.test.js` without scans. With the full index, run `node research/archive/benchmark.js "$index"`. The benchmark reports misses and counts a case once if any returned URL matches a reference page in that year.

| Prior cases | Query with year | Reference page returned | First result | Total pages returned |
| --- | --- | ---: | ---: | ---: |
| 86 with a same-year PDF citation in the [trial](../trial.json) | Name | 72 | 69 | 161 |
| Same 86 | Name with variants | 73 | 69 | 169 |
| 44 with a page in the [scan notes](../prospective/review.json) | Name | 32 | 29 | 72 |
| Same 44 | Name with variants | 34 | 31 | 85 |
| Same 44 | Gross tonnage as number | 38 | 16 | 136 |
| Same 44 | Name and number together | 18 | 18 | 18 |

The check uses known labels and removes parenthetical catalog qualifiers from trial names. These examples informed development. They measure page retrieval on previously researched cases. They cannot tell us whether the ship was correctly identified or whether a new search will succeed.
