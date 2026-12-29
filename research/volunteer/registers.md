# Reading the sailing register

The opening set contains 31 possible catalog matches on 28 leaves of [Lloyd’s Register of Shipping, 1905–1906, Sailing Vessels](https://archive.org/details/HECROS1906SV). The questions cover 13 gross tonnages, 10 build years and 8 official numbers. Each row has one question. A name in the register is a starting point for comparing ships. It cannot establish which vessel was later involved in a casualty.

## Credit and terms

The scans are by Lloyd’s Register Foundation, Heritage & Education Centre, via Internet Archive. The [archive item metadata](https://archive.org/metadata/HECROS1906SV) lists [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The adapted WebP excerpts in `public/volunteer/registers/` carry the same license. Retain the attribution, link to the book and license, and describe any further changes when sharing them. Catalog metadata retains its [original credits](../../CREDITS.md).

Each excerpt places the original column headings above a cropped row. Empty strips mark omitted rows and, for build years, intervening columns. Small horizontal offsets account for page skew. The original scan remains available from the reader. For example, [leaf 213](https://archive.org/details/HECROS1906SV/page/n213) shows both Jennie Wand and Jennie Stella. Leaf numbers start at zero and can differ from the printed pagination. The year in the task is the end of the edition period.

This permission applies to this particular volume. The separate [casualty returns](https://hec.lrfoundation.org.uk/archive-library/casualty-returns) have [different terms](https://heritage.lrfoundation.org.uk/licensing). The excerpt builder never reads or copies them.

## How to reproduce the excerpts

The selection uses the 31 indexed `register_candidate` links in the alphabetical section before leaf 400. The source rows and requested fields were visually checked against each page. The [crop manifest](registers.json) stores each original JPEG’s SHA-256 and, by catalog slug, its leaf, field, left edge of the name column, top of the header, row position and horizontal adjustment. Coordinates use the same scale as a 1,200-pixel-high page. No transcribed answers are included in the manifest.

Run from the repository root with Python 3, Pillow with WebP support, the expanded `index.sqlite`, and curl. The published crops used Pillow 13.0.0 and libwebp 1.6.0. Other encoders may change the output bytes.

```sh
python3 research/volunteer/registers.py .staging/volunteer/registers --fetch --output .staging/volunteer/rebuilt
diff -r public/volunteer/registers .staging/volunteer/rebuilt/public/volunteer/registers
diff worker/volunteer/registers.json .staging/volunteer/rebuilt/worker/volunteer/registers.json
```

Omit `--fetch` to use cached images offline. Omit `--output` to replace the generated files in the checkout. The builder checks the edition license, leaf, catalog link and original image digest. A changed scan needs visual review before updating any hash. Give a new question or different evidence a new task ID so old readings remain tied to their original source.
