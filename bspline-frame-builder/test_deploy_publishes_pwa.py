"""
The installable app (Fred 2026-12-05): the Pages build (`deploy_cloudflare.py --build-only` -> dist/) publishes the web
app manifest at the site root next to the page that links it, every icon the manifest and the page name, and the
manifest's Content-Type rule in the site _headers. No service worker is published (no offline use: every launch loads
the live deploy).
"""
import json
import re
import struct
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DIST = HERE / 'dist'
NO_WINDOW = 0x08000000 if sys.platform == 'win32' else 0


def _png_size(p):
    b = p.read_bytes()
    assert b[:8] == b'\x89PNG\r\n\x1a\n', p
    return '%dx%d' % struct.unpack('>II', b[16:24])


def test_pages_build_publishes_the_manifest_and_its_icons():
    p = subprocess.run([sys.executable, str(HERE / 'deploy_cloudflare.py'), '--build-only'], cwd=str(HERE.parent),
                       capture_output=True, text=True, timeout=600, creationflags=NO_WINDOW, stdin=subprocess.DEVNULL)
    assert p.returncode == 0, p.stdout + p.stderr
    manifest = json.loads((DIST / 'manifest.webmanifest').read_text(encoding='utf-8'))
    page = (DIST / 'bspline_gen_palette.html').read_text(encoding='utf-8')
    head = page.split('</head>')[0]
    assert '<link rel="manifest" href="manifest.webmanifest">' in head
    assert (DIST / manifest['start_url']).is_file()
    for icon in manifest['icons']:
        assert _png_size(DIST / icon['src']) == icon['sizes'], icon
    touch = re.search(r'<link rel="apple-touch-icon" sizes="180x180" href="([^"]+)">', head).group(1)
    assert _png_size(DIST / touch) == '180x180'
    headers = (DIST / '_headers').read_text(encoding='utf-8')
    assert '/manifest.webmanifest\n  Content-Type: application/manifest+json' in headers
    assert not (DIST / 'sw.js').exists()
