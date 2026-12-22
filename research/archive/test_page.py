import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from page import page


class PageTests(unittest.TestCase):
    def test_rejects_unknown_or_unpinned_scans_before_rendering(self):
        base = 'https://archive.org/download/HECCR1890/'
        with tempfile.TemporaryDirectory() as temp, patch('page.subprocess.run') as render:
            folder = Path(temp)
            (folder / '1914.pdf').write_bytes(b'wrong edition')
            for url in ['file:///tmp/bad', base + '1914.pdf#page=0', base + '1914.pdf#page=999',
                        base + '1880.pdf#page=1', base + '1914.pdf?token=bad#page=1',
                        base + '1914.pdf#page=39']:
                with self.assertRaises(ValueError):
                    page(folder, url)
            render.assert_not_called()

    def test_only_the_requested_page_is_rendered(self):
        import hashlib
        pdf = b'fixture'
        png = b'\x89PNG\r\n\x1a\n'
        meta = {'pages': 42, 'sha256': hashlib.sha256(pdf).hexdigest()}
        with tempfile.TemporaryDirectory() as temp, patch.dict('page.VOLUMES', {'1914': meta}), \
                patch('page.subprocess.run') as render:
            folder = Path(temp)
            (folder / '1914.pdf').write_bytes(pdf)
            render.return_value.stdout = png
            url = 'https://archive.org/download/HECCR1890/1914.pdf#page=39'
            self.assertEqual(page(folder, url), png)
            self.assertEqual(render.call_args.args[0][1:5], ['-f', '39', '-l', '39'])
            self.assertEqual(render.call_args.kwargs['input'], pdf)
