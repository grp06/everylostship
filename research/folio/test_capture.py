"""Offline CLI checks with generated documents only. See capture.md for optional smoke tests."""

import base64
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "capture.py"
HAS_PDF = importlib.util.find_spec("pypdfium2") is not None
HAS_PIL = importlib.util.find_spec("PIL") is not None


def pdf_bytes():
    # Three pages: part of a table stored column-first, a blank, and a rotated crop.
    content = (b"BT /F 16 Tf 40 150 Td (Aurora) Tj 0 -30 Td (North) Tj "
               b"150 30 Td (1906) Tj 0 -30 Td (1907) Tj ET")
    header = (b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] "
              b"/Resources << /Font << /F 3 0 R >> >> ")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [4 0 R 5 0 R 6 0 R] /Count 3 >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        header + b"/Contents 7 0 R >>",
        header + b">>",
        header + b"/Contents 7 0 R /CropBox [20 10 280 190] /Rotate 90 >>",
        b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream",
    ]
    data = b"%PDF-1.4\n"
    offsets = []
    for number, obj in enumerate(objects, 1):
        offsets.append(len(data))
        data += b"%d 0 obj\n" % number + obj + b"\nendobj\n"
    size = len(objects) + 1
    start = len(data)
    data += b"xref\n0 %d\n0000000000 65535 f \n" % size
    data += b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    return data + b"trailer\n<< /Root 1 0 R /Size %d >>\nstartxref\n%d\n%%%%EOF\n" % (size, start)


class Capture(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "Log book.txt"
        self.source.write_bytes("First\fSecond\fSjø   1906.\fLast".encode("utf-8-sig"))
        self.out = self.root / "packet.json"
        self.script = SCRIPT
        self.env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")

    def run_cli(self, *args, fail=False):
        result = subprocess.run([sys.executable, self.script, self.source, "--out", self.out, *args],
                                capture_output=True, text=True, env=self.env, timeout=140)
        self.assertEqual(result.stdout, "")
        self.assertNotIn("Traceback", result.stderr)
        if fail:
            self.assertNotEqual(result.returncode, 0)
            return result.stderr
        self.assertEqual(result.returncode, 0, result.stderr)
        packet = json.loads(self.out.read_bytes())
        self.assertEqual(set(packet), {"schema", "document", "pages"})
        self.assertEqual(packet["schema"], "els.folio/1")
        self.assertEqual(packet["document"]["sha256"], hashlib.sha256(self.source.read_bytes()).hexdigest())
        for page in packet["pages"]:
            keys = {"number", "width", "height", "method", "words"}
            if "--images" in args:
                from PIL import Image
                keys.add("image")
                prefix, data = page["image"].split(",", 1)
                self.assertEqual(prefix, "data:image/jpeg;base64")
                with Image.open(io.BytesIO(base64.b64decode(data, validate=True))) as image:
                    self.assertEqual(image.format, "JPEG")
                    self.assertEqual(image.size, (page["width"], page["height"]))
                    image.verify()
            self.assertEqual(set(page), keys)
            for word in page["words"]:
                if "confidence" in word:
                    self.assertTrue(0 <= word["confidence"] <= 1)
                if word["box"] is not None:
                    x, y, u, v = word["box"]
                    self.assertTrue(all(type(n) is int for n in word["box"]))
                    self.assertTrue(0 <= x < u <= 10000 and 0 <= y < v <= 10000)
        return packet

    def test_metadata_selection_and_indexes(self):
        packet = self.run_cli("--pages", "3-4,1,3", "--year", "1906", "--title", "Register",
                              "--url", "https://example.invalid/register")
        self.assertEqual(packet["document"], dict(title="Register", kind="text", year=1906,
                         url="https://example.invalid/register", sha256=packet["document"]["sha256"]))
        self.assertEqual([p["number"] for p in packet["pages"]], [1, 3, 4])
        self.assertEqual(packet["pages"][1], dict(number=3, width=1, height=1, method="text",
                          words=[dict(text="Sjø", box=None), dict(text="1906.", box=None)]))
        self.assertEqual(self.out.stat().st_mode & 0o777, 0o600)

    def test_html(self):
        self.source = self.source.with_suffix(".html")
        self.source.write_text("<head><title>Private</title></head><script>skip()</script>"
                               "<style>style</style><table><tr><td>Au<b>ro</b>ra</td>"
                               "<td>&amp; Co.</td></tr></table><img src='https://example.invalid'>")
        packet = self.run_cli()
        self.assertEqual(packet["document"]["kind"], "html")
        self.assertEqual(packet["document"]["title"], "Log book")
        self.assertEqual(packet["document"]["url"], "")
        self.assertNotIn("year", packet["document"])
        self.assertEqual([w["text"] for w in packet["pages"][0]["words"]], ["Aurora", "&", "Co."])

    def test_bad_input_does_not_replace_output(self):
        self.out.write_bytes(b"keep")
        for option, value in [("--url", "http://example.invalid"), ("--url", "https://"),
                              ("--url", "https://user@example.invalid"), ("--year", "unknown"),
                              ("--ocr", "vision"), ("--out", self.source)] + [
                                  ("--pages", p) for p in ("", "0", "1,", "3-2", "5", "1-999999999")]:
            with self.subTest(option=option, value=value):
                self.run_cli(option, value, fail=True)
                self.assertEqual(self.out.read_bytes(), b"keep")
        self.assertIn("no page images", self.run_cli("--images", fail=True))
        self.source.write_bytes(b"\x00\x01")
        self.run_cli(fail=True)
        self.assertEqual(self.out.read_bytes(), b"keep")

    def test_limits(self):
        for content, message in [(b"\f" * 100, "100 pages"), (b"A " * 30001, "word limit"),
                                 (b"A" * 250001, "character limit")]:
            self.source.write_bytes(content)
            self.assertIn(message, self.run_cli(fail=True))
            self.assertFalse(self.out.exists())
        with self.source.open("wb") as file:
            file.truncate(129 * 1024 * 1024)
        self.assertIn("128 MiB", self.run_cli(fail=True))

    @unittest.skipUnless(HAS_PDF, "requires pypdfium2")
    def test_embedded_pdf(self):
        self.source = self.source.with_suffix(".pdf")
        self.source.write_bytes(pdf_bytes())
        packet = self.run_cli("--ocr", "embedded")
        self.assertEqual(packet["document"]["kind"], "pdf")
        first, blank, rotated = packet["pages"]
        self.assertEqual([w["text"] for w in first["words"]], ["Aurora", "1906", "North", "1907"])
        x, y, _, _ = first["words"][0]["box"]
        self.assertTrue(1300 <= x <= 1400 and 1800 <= y <= 2100)
        self.assertEqual(blank["words"], [])
        self.assertEqual(rotated["method"], "embedded")
        self.assertGreater(rotated["height"], rotated["width"])
        x, y, _, _ = next(w["box"] for w in rotated["words"] if w["text"] == "Aurora")
        self.assertTrue(7600 <= x <= 7900 and 700 <= y <= 850)

    def fake_engine(self, name, body):
        executable = self.root / name
        executable.write_text(f"#!{sys.executable}\nimport sys\n"
                              "assert sys.stdin.buffer.read().startswith(b'\\x89PNG')\n" + body)
        executable.chmod(0o700)
        self.env["PATH"] = str(self.root)

    @unittest.skipUnless(HAS_PDF and HAS_PIL, "requires pypdfium2 and Pillow")
    def test_auto_per_page_and_forced_ocr(self):
        self.source = self.source.with_suffix(".pdf")
        self.source.write_bytes(pdf_bytes())
        self.fake_engine("tesseract", "assert sys.argv[1:] == ['stdin','stdout','tsv']\n"
                         "print('5\\t1\\t1\\t1\\t1\\t1\\t0\\t5\\t125\\t100\\t89.5\\tAurora')")
        # Isolate auto selection from an installed helper.
        self.script = self.root / "capture.py"
        self.script.write_bytes(SCRIPT.read_bytes())
        pages = self.run_cli("--images")["pages"]
        self.assertEqual([p["method"] for p in pages], ["embedded", "tesseract", "embedded"])
        self.assertEqual(pages[1]["words"], [dict(text="Aurora", box=[0, 60, 1000, 1259], confidence=.895)])
        page = self.run_cli("--ocr", "tesseract", "--pages", "1")["pages"][0]
        self.assertEqual(page["method"], "tesseract")
        self.fake_engine("tesseract", "sys.exit(2)")
        self.assertIn("tesseract failed", self.run_cli("--pages", "2", fail=True))

    @unittest.skipUnless(HAS_PIL, "requires Pillow")
    def test_multipage_image(self):
        from PIL import Image
        self.source = self.source.with_suffix(".tiff")
        Image.new("RGB", (20, 30)).save(self.source, save_all=True, append_images=[Image.new("RGB", (40, 50))])
        self.fake_engine("tesseract", "print('5\\t1\\t1\\t1\\t1\\t1\\t-1\\t5\\t45\\t10\\t95\\tTest')")
        packet = self.run_cli("--ocr", "tesseract", "--pages", "2", "--images")
        self.assertEqual(packet["document"]["kind"], "image")
        page, = packet["pages"]
        self.assertEqual((page["number"], page["width"], page["height"]), (2, 40, 50))
        self.assertEqual(page["words"][0]["box"], [0, 1000, 10000, 3000])
        self.run_cli("--ocr", "embedded", fail=True)

    @unittest.skipUnless(HAS_PIL and sys.platform == "darwin", "requires macOS and Pillow")
    def test_vision_protocol(self):
        from PIL import Image
        self.source = self.source.with_suffix(".png")
        Image.new("RGB", (600, 400), "white").save(self.source)
        self.script = self.root / "capture.py"
        self.script.write_bytes(SCRIPT.read_bytes())
        self.fake_engine("vision", """print('[{"text":"Sea","box":[0.2,0.1,0.6,0.3],"confidence":0.82}]')""")
        page, = self.run_cli("--images")["pages"]
        self.assertEqual(page["method"], "vision")
        self.assertEqual(page["words"], [dict(text="Sea", box=[2000, 1000, 6000, 3000], confidence=.82)])
        if HAS_PDF:
            self.source = self.source.with_suffix(".pdf")
            self.source.write_bytes(pdf_bytes())
            pages = self.run_cli("--pages", "1-2", "--images")["pages"]
            self.assertEqual([p["method"] for p in pages], ["embedded", "vision"])
            self.assertEqual(pages[1]["words"], page["words"])
            self.source = self.source.with_suffix(".png")
        self.fake_engine("vision", "sys.exit(1)")
        self.fake_engine("tesseract", "print('5\\t1\\t1\\t1\\t1\\t1\\t1\\t5\\t45\\t10\\t95\\tSea')")
        self.assertEqual(self.run_cli()["pages"][0]["method"], "tesseract")
        previous = self.out.read_bytes()
        self.assertIn("page 1: vision failed", self.run_cli("--ocr", "vision", fail=True))
        self.assertEqual(previous, self.out.read_bytes())

    @unittest.skipUnless(HAS_PIL, "requires Pillow")
    def test_prose_columns(self):
        from PIL import Image
        self.source = self.source.with_suffix(".png")
        Image.new("RGB", (1000, 1000), "white").save(self.source)
        self.fake_engine("tesseract", """for y in reversed(range(5)):
    for side in (1, 0):
        for x in reversed(range(5)):
            print(5, 1, 1, 1, 1, 1, side*550+x*80, y*100, 60, 40, 90, f'{side}{y}{x}', sep='\\t')
""")
        page, = self.run_cli("--ocr", "tesseract")["pages"]
        self.assertEqual([w["text"] for w in page["words"]],
                         [f"{s}{y}{x}" for s in range(2) for y in range(5) for x in range(5)])

    @unittest.skipUnless(os.environ.get("FOLIO_TEST_VISION") == "1", "opt-in live Vision test")
    def test_live_vision(self):
        from PIL import Image, ImageDraw, ImageFont
        image = Image.new("RGB", (1200, 800), "white")
        ImageDraw.Draw(image).text((150, 150), "Ship Aurora 1906", font=ImageFont.load_default(size=85), fill="black")
        for suffix in (".png", ".pdf"):
            with self.subTest(suffix=suffix):
                self.source = self.source.with_suffix(suffix)
                image.save(self.source, resolution=150)
                page, = self.run_cli("--images", "--ocr", "vision")["pages"]
                self.assertEqual(page["method"], "vision")
                self.assertTrue(any(w["text"] == "Aurora" and w["box"][1] < 5000 for w in page["words"]))


if __name__ == "__main__":
    unittest.main()
