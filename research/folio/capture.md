# Read a local document

Run from the repository root with your Python environment active. Use local files you have the right to process. Keep the original and packet in a private directory outside the repo and any synced or public folder. Even without images the packet can contain the full text, hidden PDF text and sensitive metadata. Review against the scan before relying on a reading.

```sh
python3 research/folio/capture.py "$HOME/private/register.pdf" \
  --out "$HOME/private/register.json" --title "Register of losses" \
  --url https://example.org/register --year 1906 --pages 14,16-17 --images
```

Only the input and `--out` are required. The output directory must exist. A successful run atomically replaces the destination with a mode 0600 file. The URL is a citation, never fetched. Omit credentials, private links and access tokens. The title defaults to the filename stem. The year is optional document metadata. Nothing is uploaded or published.

## Local dependencies

- Text and HTML use Python's standard library. Use UTF-8 or UTF-16 with a byte order mark. A form feed starts a page. HTML extraction reads source order, separates cells and skips scripts and styles. It does not run JavaScript, load resources or compute CSS visibility. These pages use 1 by 1 placeholder dimensions, null boxes and method `text`. Omit `--images` and forced OCR.
- PDFs need `pypdfium2`. Rendering for OCR or `--images` also needs Pillow. Image input needs Pillow and OCR. Supported formats include PNG, JPEG, TIFF, GIF, WebP and BMP. Frames count as pages.
- For Tesseract, put the local `tesseract` executable on PATH with English language data available. For Apple Vision on macOS, build the helper beside the script with Swift 6. Keep the binary out of git.

```sh
swiftc -swift-version 6 research/folio/vision.swift -o research/folio/vision
python3 research/folio/test_capture.py -v
FOLIO_TEST_VISION=1 python3 research/folio/test_capture.py Capture.test_live_vision -v
```

The default suite uses synthetic documents and stand-ins for OCR. Optional dependency tests skip when unavailable. The live check uses Pillow 10.1 or later and pypdfium2 to read a generated PNG and scanned PDF through the compiled helper. Run it in a normal macOS terminal where Vision can initialize. Some restricted processes fail inside Vision with a Foundation error.

## Choosing a reading

`--ocr auto` uses a nonempty PDF text layer per page. Otherwise it tries the executable macOS helper, then Tesseract if available. For scans with a bad text layer or only a page number, force `--ocr vision` or `--ocr tesseract`. Forced engines fail on error. Both receive an upright PNG over stdin. Vision uses English recognition with language correction off. Its confidence is the candidate's score shared by words in that observation. `--ocr embedded` skips OCR and leaves empty PDF pages empty.

`--pages` uses one-based physical page numbers, inclusive ranges and document order. Repeats are removed. The default reads all pages. The result is an `els.folio/1` JSON packet with a SHA-256 digest of the original file bytes. Page numbers survive selection. Word offsets start at zero on each page. Boxes use a top-left origin on a 0 to 10000 scale. The reader groups positioned words across rows and looks for gutters in two- and three-column prose. Unpositioned text retains source order. Check unusual layouts manually. Capture makes no proposals.

`--images` includes whole-page JPEGs for local inspection. Page dimensions match the upright working raster. PDFs render at up to 300 dpi and 3600 pixels on the long side. Images are reduced to at most 4000 pixels on the long side.

Each run accepts up to 100 selected pages, 128 MiB of input (8 MiB for text or HTML) and 128 MiB of output. Each page allows 30,000 words and up to 250,000 source characters for text or a PDF text layer. The entire packet allows 200,000 words of up to 256 characters each. Large JPEGs can be downsampled during decoding. Decoded images are limited to 40 megapixels and 16,000 pixels per side. OCR times out after 120 seconds per engine per page. Use smaller page selections for long volumes.
