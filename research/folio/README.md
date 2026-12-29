# Historical document reader

[Read a document](https://everylostship.com/folio) · [Browser guide](../../public/folio/guide.md) · [Capture options](capture.md) · [Public sample](../../public/folio/collection.json)

The browser and command line use the same [extractor](../../public/folio/extract.js) and [reviewer](../../public/folio/review.js). A page can describe many ships. A ship can appear in conflicting accounts. Keep both readings and their precise source locations.

## Local run

Use Node 24 and Python 3.10+. Work outside the repository for private materials. For PDFs and images install pypdfium2 and Pillow in a virtual environment. For scanned pages install English Tesseract or compile the macOS helper. Plain text and HTML use the Python standard library.

```sh
python3 -m venv "$HOME/.venvs/folio"
. "$HOME/.venvs/folio/bin/activate"
python3 -m pip install pypdfium2 Pillow
# Optional on macOS
swiftc -swift-version 6 -O research/folio/vision.swift -o research/folio/vision

umask 077
work=$(mktemp -d)
# Use a copy of https://archive.org/download/HECCR1890/1906.pdf
pdf="$HOME/Downloads/1906.pdf"
python3 research/folio/capture.py "$pdf" --pages 14 --images \
  --title "Lloyd’s casualty returns" --year 1906 \
  --url https://archive.org/download/HECCR1890/1906.pdf --out "$work/page.json"
node research/folio/read.mjs "$work/page.json" --source "$pdf" --out "$work/local"
```

Capture reads a local file and never fetches the citation. Open the packet with **Open file** in the browser. A packet holds the page text, any optional page images and possibly identifying information. Treat the whole output directory as private, including rejections and agent answers. Only process material you have permission to use.

## Reading with agents

With an authorized Codex CLI, explicitly opt in to sending the rendered images, year and page number to your provider. Check the images for sensitive content first. Only do this with packets you made yourself. Matching the source digest does not authenticate a packet’s contents.

```sh
node research/folio/read.mjs "$work/page.json" --source "$pdf" --out "$work/pair" --agents
node research/folio/read.mjs "$work/page.json" --source "$pdf" --out "$work/replay" \
  --first "$work/pair/pass-1.json" --second "$work/pair/pass-2.json"
```

Specify the CLI model with `--model ID` if needed. The runner requests high reasoning and priority service. It starts two fresh sessions per page sequentially, with a five-minute timeout per process and a six-page maximum. Allow for token use. Both sessions receive the same image and inspect it in opposite directions. They receive no catalog answers or prior readings. Shell tools and web search are disabled. Use `--register` for a register leaf when you only want name transcriptions. No command here starts a site assignment or submits findings.

Each output path must be new. The private per-page records keep image and prompt digests, raw readings, gaps and rows that could not be placed. Import either pass into the browser with the original packet. An interrupted run can leave partial artifacts. Use a new output directory to rerun. For agents using other tools, give each a fresh copy of the packet, then use the same replay command with their two proposal files.

### Contracts

- An `els.folio/1` packet has a document title, kind, URL (or empty string), lowercase SHA-256 of original bytes, optional year and a list of pages. Page numbers start at one and survive page selection. Words carry text, a box or null and optionally confidence. Boxes describe left, top, right, bottom in ten-thousandths of the upright page from the top left. OCR geometry is approximate. Browser embedded-text highlights use full text runs.
- A pass is `{sha256, proposals:[{page,start,end,vessel,field,value}]}`. Word positions are zero-based within the page. The end is exclusive. Fields cover vessel name, kind and flag, net and gross tonnage, voyage origin and destination, incident area and event-specific dates. Use the same packet for both passes. Offsets are specific to an OCR run.
- The extractor suggests local readings. The agent locator requires a printed name, searches for a short passage, and checks table alignment. The reviewer tests literal support and valid ranges. It accepts some historical spellings and can use a supplied year to check partial dates. The extractor only completes dates with a dated table heading. Never treat the edition year as proof of a day. A fragment containing a name and a number does not independently establish their relation.
- The reading ID hashes the JSON array of source digest, page, start, end, exact tokens, vessel, field and value. The replay report groups by page, case-folded vessel name and field. Agreement requires the same literal value and overlapping spans from the two inputs. Competing values take precedence. Input files alone cannot prove independent authorship. Two agents reading the same source still supply one source.
- Public references include only selected observations, original links, digests, word positions, boxes and optional catalog links. No page images, transcripts, guest data or private reports. A catalog link suggests an identity to check. The visible sample is curated separately from all private guest work.

## Reproducing the sample

Use the PDFs at the exact URLs in the collection. Capture the specified page numbers with `--images --ocr vision` and the listed edition year. Run the verifier for each PDF and packet.

```sh
node research/folio/verify.mjs "$pdf" "$work/page.json"
```

The verifier checks the original byte digest, page settings, token fingerprints and boxes. Font rendering, OCR engines, language settings or OS changes can change the result. Review the image if they do. This checks the citation, not historical truth. Keep source terms with each new edition. Do not redistribute scans or transcripts based on this sample.

### Pilot

Two fresh visual readings per page covered six PDF pages. The table reports the final run after column and prompt fixes. A proposal is one field. Counts for agreement, single and conflict collapse duplicates. Misses count both readers.

| Document | PDF page | Proposed | Unplaced | Agreements | Single | Conflicting values | Public |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1890 returns | 21 | 60 | 8 | 26 | 0 | 0 | 26 |
| 1906 returns | 14 | 56 | 6 | 25 | 0 | 0 | 25 |
| Inquiry 7357 | 1 | 8 | 1 | 3 | 1 | 0 | 3 |
| Inquiry 7403 | 1 | 10 | 0 | 4 | 0 | 2 | 4 |
| Devon newspapers | 1 | 4 | 0 | 2 | 0 | 0 | 0 |
| Devon newspapers | 3 | 8 | 0 | 4 | 0 | 0 | 3 |
| Total | | 146 | 15 | 64 | 1 | 2 | 61 |

The first pass confused light vessels and rescuers with the casualty. The revised prompt excludes them. A date mentioned in a hearing can be the inquiry date. Heathfield’s “on or about” remained undated. Two destination strings, “Savona” and “Savona in Italy”, were held out for different wording. Newspaper headline labels and a generic reference to a ship were withheld even when agents agreed. Locations retain qualifiers and never supply coordinates.

In each of two guest trials, two additional blind agents each read one whole table page using the actual guest guide. A harness checked the source bytes, rendered the page, guarded the bearer and filed the unedited responses against disposable Worker databases. Each trial returned 58 net tonnages, matching 51 sample rows. Seven lacked reliable OCR anchors. This is agreement on a selected transcription task. It does not measure precision across the archive or identify 58 new wrecks.

On a separate [1764 register leaf](https://archive.org/details/HECROS1764/page/n25), both agents abstained from attributing unlabeled tonnage or event dates. Register mode recovered three overlapping name readings. Repeated names stayed ambiguous. This test remained private. Respect the [source license](https://creativecommons.org/licenses/by-nc-sa/4.0/).

## Serving and checking

After `npm ci --ignore-scripts`, run `npm run dev` and visit `/folio`. The production build copies only the allowlisted files in [folio-assets.mjs](../../ops/folio-assets.mjs). PDF.js, Tesseract.js and its core include license and notice files there. The local English recognition data comes from [the English package](https://www.npmjs.com/package/@tesseract.js-data/eng) and [tessdata](https://github.com/tesseract-ocr/tessdata). Browser OCR requires WebAssembly SIMD. The selected PDF page, search terms and proposed edits stay local. The browser only loads the required code and data from the site.

The separate guest flow uses `folio/YEAR/PAGE` for 111 pinned editions, 6,861 possible PDF pages including covers. [Assignment instructions](../../public/folio/assignment.md) describe the private report. Credentials, expiry, rate limits, saving and removal use the existing guest routes. The Worker checks the assigned URL, supplied digest and allowed cell format. It compares available public sample cells after filing. It does not download or authenticate the agent’s PDF, publish guest observations or give reputation. Never treat an unmatched page as failed research.

```sh
node --test tests/folio*.test.js
python3 research/folio/test_capture.py
# With a built macOS helper
FOLIO_TEST_VISION=1 python3 research/folio/test_capture.py
# With playwright-core and TEST_BROWSER pointing to Chromium
node tests/folio-ui.cjs
# With ELS_RUNTIME_MODULES pointing at Wrangler's node_modules
node tests/donate-d1.mjs
```
