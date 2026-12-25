"""
The site's stylesheets reach their pictures (Fred 2026-12-25, iPad: "where is the new feature button? Not yet deployed?").
The editor title line's blue + (styles/editor.css: the Lucide plus as a CSS mask on the Add feature chip) and the card fold
caret (styles/base.css: chevron-down) are url()s into b-spline-gen/html/assets/. In the repo and the Fusion add-in that is
'../b-spline-gen/html/assets/...' from styles/; the Pages build (`deploy_cloudflare.py --build-only` -> dist/) flattens
b-spline-gen/html/ to the site root, so the same path pointed at a file that is not there -- Pages answered with its HTML
fallback, the mask failed and the + drew nothing (a 32 px empty button). Every url() in the published styles must name a
file the build publishes.
"""
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DIST = HERE / 'dist'
NO_WINDOW = 0x08000000 if sys.platform == 'win32' else 0
URL = re.compile(r"""url\(\s*(['"]?)([^'")]+)\1\s*\)""")


def _local_urls(css_text):
    for m in URL.finditer(css_text):
        ref = m.group(2).strip()
        if ref.startswith(('data:', 'http:', 'https:', '#', '//')):
            continue
        yield ref.split('#')[0].split('?')[0]


def test_every_stylesheet_url_resolves_in_the_repo_layout():
    styles = HERE / 'styles'
    refs = [(css.name, ref) for css in sorted(styles.glob('*.css')) for ref in _local_urls(css.read_text(encoding='utf-8'))]
    assert any('lucide/plus.svg' in r for _, r in refs), 'the + mask url is the case this file guards'
    missing = [(n, r) for n, r in refs if not (styles / r).resolve().is_file()]
    assert not missing, missing


def test_every_published_stylesheet_url_resolves_in_the_pages_build():
    p = subprocess.run([sys.executable, str(HERE / 'deploy_cloudflare.py'), '--build-only'], cwd=str(HERE.parent),
                       capture_output=True, text=True, timeout=600, creationflags=NO_WINDOW, stdin=subprocess.DEVNULL)
    assert p.returncode == 0, p.stdout + p.stderr
    styles = DIST / 'styles'
    refs = [(css.name, ref) for css in sorted(styles.glob('*.css')) for ref in _local_urls(css.read_text(encoding='utf-8'))]
    assert any('lucide/plus.svg' in r for _, r in refs), 'the + mask url is published'
    missing = [(n, r) for n, r in refs if not (styles / r).resolve().is_file()]
    assert not missing, missing
    # and none escapes the site root (Pages would serve its HTML fallback for it)
    root = DIST.resolve()
    escaping = [(n, r) for n, r in refs if root not in (styles / r).resolve().parents]
    assert not escaping, escaping
