#!/usr/bin/env python3
"""Read selected pages from a local document into a private els.folio/1 packet."""

import argparse
import base64
import ctypes
import hashlib
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from contextlib import closing
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

MIB = 1024 * 1024
MAX_PAGES = 100
MAX_CHARS = 250_000
MAX_WORDS = 30_000
VISION = Path(__file__).resolve().with_name("vision")


def select_pages(spec, count):
    if not count:
        raise ValueError("document has no pages")
    selected = set()
    for part in (spec if spec is not None else f"1-{count}").split(","):
        match = re.fullmatch(r"([0-9]+)(?:-([0-9]+))?", part.strip())
        if not match:
            raise ValueError("use --pages 1,3-5")
        first, last = map(int, (match[1], match[2] or match[1]))
        if not 1 <= first <= last <= count:
            raise ValueError(f"page range must be within 1-{count} in ascending order")
        if last - first >= MAX_PAGES:
            raise ValueError(f"select at most {MAX_PAGES} pages with --pages")
        selected.update(range(first, last + 1))
        if len(selected) > MAX_PAGES:
            raise ValueError(f"select at most {MAX_PAGES} pages with --pages")
    return sorted(selected)


class HTMLText(HTMLParser):
    ignore = {"head", "script", "style", "template", "noscript", "svg", "title"}
    blocks = set("address article aside blockquote br caption div dd dt fieldset figcaption "
                 "figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section "
                 "table tbody td th tr ul".split())

    def __init__(self):
        super().__init__()
        self.hidden = []
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag == "body":
            self.hidden.clear()
        if tag in self.ignore:
            self.hidden.append(tag)
        if tag in self.blocks:
            self.handle_data(" ")

    def handle_endtag(self, tag):
        if self.hidden and tag == self.hidden[-1]:
            self.hidden.pop()
        if tag in self.blocks:
            self.handle_data(" ")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def text_pages(raw, kind, args):
    if args.ocr not in ("auto", "embedded") or args.images:
        raise ValueError("text and HTML have no page images for OCR or --images")
    if len(raw) > 8 * MIB:
        raise ValueError("text or HTML exceeds 8 MiB")
    text = raw.decode("utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig")
    if "\0" in text:
        raise ValueError("unsupported binary input")
    if kind == "html":
        parser = HTMLText()
        parser.feed(text)
        parser.close()
        text = "".join(parser.parts)
    numbers = select_pages(args.pages, text.count("\f") + 1)
    parts = text.split("\f", numbers[-1])
    for number in numbers:
        part = parts[number - 1]
        if len(part) > MAX_CHARS:
            raise ValueError(f"page {number} exceeds character limit")
        words = [{"text": token, "box": None} for token in part.split()]
        yield dict(number=number, width=1, height=1, method="text", words=words)


def normalize(coords):
    if not coords or len(coords) != 4 or not all(math.isfinite(n) for n in coords):
        return None
    box = [min(10000, max(0, round(n * 10000))) for n in coords]
    return box if box[0] < box[2] and box[1] < box[3] else None


def reading_order(words):
    """Cluster by vertical center, then read across cells on the same line."""
    if any(w["box"] is None for w in words):
        return words

    def center(w):
        _, t, _, b = w["box"]
        return (t + b) / 2

    rows = []
    for word in sorted(words, key=center):
        _, t, _, b = word["box"]
        if not rows or center(word) - mid > 0.5 * max(height, b - t):
            mid, height = center(word), b - t
            rows.append([])
        rows[-1].append(word)
    for row in rows:
        row.sort(key=lambda w: w["box"][0])
    # Look for vertical gutters that avoid nearly every word, allowing
    # skew, interrupted headlines and off-centre scans. Long prose needs
    # column-major order. Keep tabular rows together.
    if len(words) >= 50:
        across = [0] * 201
        for w in words:
            l, _, r, _ = w["box"]
            for x in range(l // 50 + 1, (r + 49) // 50):
                across[x] += 1
        for count in ((3, 2) if len(words) >= 180 else (2,)):
            cuts = []
            for i in range(1, count):
                x = round(200 * i / count)
                gap = min(range(x - 13, x + 14),
                          key=lambda k: (sum(across[k-1:k+2]), abs(k - x)))
                if sum(across[gap-1:gap+2]) > len(words) * (.05 if count == 3 and len(words) > 900 else .025):
                    break
                cuts.append(50 * gap)
            if len(cuts) != count - 1:
                continue
            columns = [[] for _ in range(count)]
            for row in rows:
                for word in row:
                    col = sum(word["box"][0] >= cut for cut in cuts)
                    columns[col].append(word)
            if min(map(len, columns)) >= max(len(words) * .20, len(rows) * 2.8):
                return [word for column in columns for word in column]
    return [w for row in rows for w in row]


def embedded(pdf, page):
    # Ask PDFium to transform coordinates so rotation and crop match its raster.
    def point(x, y):
        u, v = ctypes.c_int(), ctypes.c_int()
        if not pdf.raw.FPDF_PageToDevice(page, 0, 0, 10000, 10000, 0, x, y, u, v):
            raise ValueError("cannot map PDF coordinates")
        return u.value / 10000, v.value / 10000

    words = []
    with closing(page.get_textpage()) as layer:
        count = layer.count_chars()
        if count > MAX_CHARS:
            raise ValueError("PDF page exceeds character limit")
        # Use the same character indices for Unicode and boxes. Extracted strings
        # may add or drop characters, shifting all subsequent word positions.
        chars = "".join(chr(pdf.raw.FPDFText_GetUnicode(layer, i) or 32) for i in range(count))
        for match in re.finditer(r"\S+", chars):
            boxes = [layer.get_charbox(i) for i in range(*match.span())]
            x, y = point(min(b[0] for b in boxes), min(b[1] for b in boxes))
            u, v = point(max(b[2] for b in boxes), max(b[3] for b in boxes))
            box = normalize([min(x, u), min(y, v), max(x, u), max(y, v)])
            token = match[0].encode("utf-16-le", "surrogatepass").decode("utf-16-le", "replace")
            words.append(dict(text=token, box=box))
    return words


def tsv_words(data, width, height):
    for line in data.decode("utf-8").splitlines():
        cols = line.split("\t", 11)
        if cols[0] != "5":
            continue
        x, y, w, h = map(int, cols[6:10])
        yield dict(text=cols[11], confidence=float(cols[10]) / 100,
                   box=[x / width, y / height, (x + w) / width, (y + h) / height])


def encode(image, fmt):
    buf = io.BytesIO()
    image.save(buf, format=fmt, quality=88)
    return buf.getvalue()


def recognize(image, method):
    vision_available = sys.platform == "darwin" and os.access(VISION, os.X_OK)
    if method == "auto":
        if vision_available:
            try:
                return recognize(image, "vision")
            except (OSError, ValueError, subprocess.TimeoutExpired):
                if not shutil.which("tesseract"):
                    raise
                print("Vision failed, retrying with Tesseract", file=sys.stderr)
        method = "tesseract"
    if method == "vision":
        if not vision_available:
            raise ValueError("build the macOS vision helper first (see capture.md)")
        command = [str(VISION)]
    else:
        if not shutil.which("tesseract"):
            raise ValueError("OCR needs tesseract on PATH or the macOS vision helper (see capture.md)")
        command = ["tesseract", "stdin", "stdout", "tsv"]
    result = subprocess.run(command, input=encode(image, "PNG"), capture_output=True, timeout=120)
    if result.returncode:
        raise ValueError(f"{method} failed: {result.stderr.decode(errors='replace')[:400].strip()}")
    items = json.loads(result.stdout) if method == "vision" else tsv_words(result.stdout, *image.size)
    words = []
    for item in items:
        token = item["text"].strip()
        if token:
            word = dict(text=token, box=normalize(item.get("box")))
            if 0 <= item["confidence"] <= 1:
                word["confidence"] = item["confidence"]
            words.append(word)
    return method, words


def visual_page(number, size, args, image=None, words=None):
    method = "embedded"
    if words is None:
        try:
            method, words = recognize(image, args.ocr)
        except (OSError, ValueError, subprocess.TimeoutExpired) as error:
            raise ValueError(f"page {number}: {error}") from error
    page = dict(number=number, width=size[0], height=size[1], method=method, words=reading_order(words))
    if args.images:
        page["image"] = "data:image/jpeg;base64," + base64.b64encode(encode(image, "JPEG")).decode()
    return page


def pdf_pages(raw, args):
    import pypdfium2 as pdf

    with closing(pdf.PdfDocument(raw)) as doc:
        for number in select_pages(args.pages, len(doc)):
            with closing(doc[number - 1]) as page:
                w, h = page.get_size()
                if not (0 < w <= 100000 and 0 < h <= 100000):
                    raise ValueError("invalid PDF page dimensions")
                scale = min(300 / 72, 3600 / max(w, h))
                size = math.ceil(w * scale), math.ceil(h * scale)
                words = image = None
                if args.ocr in ("auto", "embedded"):
                    words = embedded(pdf, page)
                    if args.ocr == "auto" and not words:
                        words = None
                if words is None or args.images:
                    with closing(page.render(scale=scale)) as bitmap:
                        image = bitmap.to_pil().convert("RGB")
                yield visual_page(number, size, args, image, words)


def image_pages(raw, args):
    from PIL import Image, ImageOps

    if args.ocr == "embedded":
        raise ValueError("images require OCR")
    with Image.open(io.BytesIO(raw), formats=["PNG", "JPEG", "TIFF", "WEBP", "GIF", "BMP"]) as source:
        for number in select_pages(args.pages, getattr(source, "n_frames", 1)):
            source.seek(number - 1)
            # Oversized register plates can be decoded at half/quarter
            # resolution by libjpeg before the memory-intensive conversion.
            if source.format == "JPEG" and source.width * source.height > 40_000_000:
                source.draft("RGB", (3000, 2000))
            if source.width * source.height > 40_000_000 or max(source.size) > 16000:
                raise ValueError("image exceeds pixel limit")
            image = ImageOps.exif_transpose(source)
            image.thumbnail((4000, 4000))
            rgba = image.convert("RGBA")
            rgb = Image.new("RGB", image.size, "white")
            rgb.paste(rgba, mask=rgba.getchannel("A"))
            yield visual_page(number, rgb.size, args, rgb)


def capture(args):
    if args.url:
        url = urlsplit(args.url)
        if (url.scheme != "https" or not url.hostname or url.username is not None
                or url.port == 0 or re.search(r"[\s\\\x00-\x1f\x7f]", args.url)):
            raise ValueError("provide an HTTPS URL without credentials")
    if not args.file.is_file() or args.file.stat().st_size > 128 * MIB:
        raise ValueError("provide a local file up to 128 MiB")
    if args.out.exists() and args.out.samefile(args.file):
        raise ValueError("output must differ from input")
    with args.file.open("rb") as source:
        raw = source.read(128 * MIB + 1)
    if len(raw) > 128 * MIB:
        raise ValueError("input exceeds 128 MiB")
    suffix = args.file.suffix.lower()
    if raw.startswith(b"%PDF-") or suffix == ".pdf":
        kind, pages = "pdf", pdf_pages(raw, args)
    elif suffix in (".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp", ".bmp", ".gif") or raw.startswith(
            (b"\x89PNG", b"\xff\xd8", b"II*\0", b"MM\0*", b"GIF87a", b"GIF89a")):
        kind, pages = "image", image_pages(raw, args)
    else:
        html = suffix in (".html", ".htm", ".xhtml") or re.match(rb"\s*<(?:!doctype html|html\b)", raw, re.I)
        kind = "html" if html else "text"
        pages = text_pages(raw, kind, args)
    doc = dict(title=args.title or args.file.stem, url=args.url, sha256=hashlib.sha256(raw).hexdigest(), kind=kind)
    if args.year is not None:
        doc["year"] = args.year

    # Stream one page at a time and replace the destination only after all checks.
    with tempfile.TemporaryDirectory(dir=args.out.parent) as staging:
        pending = Path(staging) / "packet"
        with pending.open("wb") as stream:
            os.fchmod(stream.fileno(), 0o600)
            stream.write(b'{"schema":"els.folio/1","document":')
            stream.write(json.dumps(doc, ensure_ascii=False).encode())
            stream.write(b',"pages":[')
            total = 0
            for index, page in enumerate(pages):
                total += len(page["words"])
                if total > 200_000 or any(len(w["text"].encode("utf-16-le")) > 512 for w in page["words"]):
                    raise ValueError("packet exceeds 200,000 words or a token exceeds 256 characters")
                if len(page["words"]) > MAX_WORDS:
                    raise ValueError(f"page {page['number']} exceeds word limit")
                if index:
                    stream.write(b",")
                stream.write(json.dumps(page, ensure_ascii=False, separators=(",", ":")).encode())
                if stream.tell() + 2 > 128 * MIB:
                    raise ValueError("packet exceeds 128 MiB, select fewer pages")
            stream.write(b"]}")
        os.replace(pending, args.out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path, metavar="FILE")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--url", default="", help="HTTPS citation only, never fetched")
    parser.add_argument("--title")
    parser.add_argument("--year", type=int)
    parser.add_argument("--pages", help="one-based page list, e.g. 14,16-17")
    parser.add_argument("--ocr", choices=("auto", "vision", "tesseract", "embedded"), default="auto")
    parser.add_argument("--images", action="store_true", help="include local-only whole-page JPEGs")
    args = parser.parse_args()
    try:
        capture(args)
    except ImportError as error:
        parser.error(f"{error}. Use a Python environment with pypdfium2 for PDFs and Pillow for images or rasterization")
    except Exception as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
