# Checking the casualty return rows

The initial build located 1,227 candidate rows. A visual check found that a named row can sit below a perfectly legible **Date** heading yet belong to a different table. Fourteen candidates were in war loss lists without a date column.

## What was checked

For each selected PDF, compare its SHA-256 digest with [the volume manifest](../archive/volumes.json). Count physical PDF pages starting at one, including covers. Render a page with Poppler at 2,200 pixels on its long edge. Inspect a band 130 pixels high centered at `round(2200 × row / 1000)` on these portrait pages. Check the printed name, the table layout and the date column. A row marker is a guide near the text baseline. Follow the text across the page, especially on skewed scans.

The first sample comprised 30 rows on 28 pages from 27 annual volumes. Ten deliberate checks covered the first example, a qualified date, the highest and lowest markers, punctuation, variant layouts and later volumes.

- Sebago and Jennie Wand, [1906, page 14](https://archive.org/download/HECCR1890/1906.pdf#page=14)
- Navarre, 1906, page 38
- Deodata and A. H. Hurlburt, 1890, page 22
- Belle O’Brien, 1895, page 47
- Star of Scotland, 1942, page 58
- Bluenose, 1946, page 8
- Amazon River, 1964, page 42
- KIN LING NO.1, 1977, page 77

For 20 additional years, select the original candidate with the lowest SHA-256 digest of its UTF-8 catalog slug within each year. The table lists the picks before exclusions.

| Year | Vessel | PDF page | Year | Vessel | PDF page |
| --- | --- | ---: | --- | --- | ---: |
| 1891 | Ottawa | 29 | 1920 | Chausey | 38 |
| 1894 | Abraham Barker | 11 | 1924 | Koyei Maru | 17 |
| 1898 | Brixham | 45 | 1927 | Sagaland | 29 |
| 1901 | Dauntless | 32 | 1928 | Rodoni | 11 |
| 1905 | Hydrangea | 22 | 1931 | Dainichi Maru | 30 |
| 1908 | John A. Matheson | 18 | 1937 | Oued Mellah | 44 |
| 1910 | Majestic | 23 | 1940 | Kinabalu | 35 |
| 1914 | Nachodka | 19 | 1948 | Silvia Onorato | 8 |
| 1917 | St. Frances | 35 | 1951 | Pollyanna | 21 |
| 1918 | Aboukir | 9 | 1953 | Eleonore | 5 |

All 30 bands contained the expected name. Twenty-seven showed one legible month and day. Jennie Wand had a bound. Aboukir and Star of Scotland had no date column.

## Where the table changes

Screening the PDF text for a centered **War Losses** heading between the preceding Date heading and the candidate returned the groups below. Visual inspection confirmed that all 14 lacked a date column. Check within the page. For example, Bluenose has a date in the earlier table on the same page as Suiyang.

| Volume | PDF page | Exclude from date questions |
| --- | ---: | --- |
| 1916 | 20 | Ashburton, Baron Vernon |
| 1918 | 9 | Aboukir, Andania, Anglo-Canadian, Ardandearg, Aulton, Aurania, Avanti, Birchwood |
| 1918 | 51 | Agios Georgios |
| 1941 | 15 | Penang |
| 1942 | 58 | Star of Scotland |
| 1946 | 8 | Suiyang |

## Hard-to-read cells

A separate screen looked for a digit or month abbreviation near the Date column in either OCR reading. It selected 46 non-war rows where neither reader found one. A visual check of those right-hand bands found 42 empty cells or dashes, three readable days and one approximate date. A missing reading by software is a useful reason to ask a volunteer. In particular, a date in the neighboring account can refer to departure or last contact. Keep blank cells, qualified dates and unreadable print separate.

These are targeted checks of the [Lloyd’s Register Foundation, Heritage & Education Centre scans](https://archive.org/details/HECCR1890). They do not estimate accuracy across the collection, identify wrecks or corroborate incident dates. No scan excerpts or volunteer submissions were added in this audit.
