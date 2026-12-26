"""build_mock_ring.py -- the merged SCULPT panel's brush-ring feedback mock, plain HTML/SVG, DISPLAY ONLY.

The ring's colour is the face's declared section hue (main/section-themes.js SECTION_THEMES 'sculpt-top' 320 / 'sculpt-bot'
295, the stripe rule THEME_RULES.light.stripe s60 l52) plus the face's own library icon at the ring's edge (vendor/icon-backup.js
'sculpt-top' / 'sculpt-bottom', the icons the two panel headers show). The board views are headless shots of today's app from
above and from below (tools/repro/easy_mode_board_views.mjs). Writes mock_ring.html; render it at 1240x570.

    python docs/design/easy-mode-mock/build_mock_ring.py
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
BACKUP = open(os.path.join(REPO, 'bspline-frame-builder', 'b-spline-gen', 'html', 'vendor', 'icon-backup.js'), encoding='utf8').read()

def lib_icon(name):
    i = BACKUP.index('"' + name + '": "')
    j = BACKUP.index('",\n', i)
    return BACKUP[i + len(name) + 5:j].encode().decode('unicode_escape')

TOP = {'hue': 320, 'icon': lib_icon('sculpt-top'), 'label': 'Top \u00b7 back follows'}
BOT = {'hue': 295, 'icon': lib_icon('sculpt-bottom'), 'label': 'Back only'}
stripe = lambda f: f'hsl({f["hue"]} 60% 52%)'
tint = lambda f: f'hsl({f["hue"]} 55% 90%)'

def ring(face, cx, cy, rx, ry):
    c = stripe(face)
    ix, iy = cx + rx * 0.72, cy - ry * 0.72 - 14
    return (f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="none" stroke="#fff" stroke-width="7" opacity=".9"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{c}" fill-opacity=".12" stroke="{c}" stroke-width="3.5"/>'
            f'<circle cx="{cx}" cy="{cy}" r="3.5" fill="{c}" stroke="#fff" stroke-width="1.5"/>'
            f'<circle cx="{ix}" cy="{iy}" r="17" fill="#fff" stroke="{c}" stroke-width="3"/>'
            f'<g transform="translate({ix - 11},{iy - 11}) scale(0.92)">{face["icon"].replace("<svg ", "<svg width=24 height=24 ")}</g>')

def view(img, face, cx, cy, rx, ry, cap):
    return (f'<figure><div class="v"><img src="assets/{img}"><svg viewBox="0 0 960 720">{ring(face, cx, cy, rx, ry)}</svg></div>'
            f'<figcaption>{cap}</figcaption></figure>')

def switch(on):
    out = ''
    for f in (TOP, BOT):
        sel = f is on
        style = f'background:{stripe(f)};color:#fff;border-color:{stripe(f)}' if sel else f'background:#fff;color:#3a3a3c;border-color:{stripe(f)}'
        out += f'<div class="seg" style="{style}"><span class="si">{f["icon"]}</span>{f["label"]}</div>'
    return f'<div class="sw">{out}</div>'

CSS = """
*{box-sizing:border-box}body{margin:0;width:1240px;height:570px;overflow:hidden;font-family:system-ui,'Segoe UI',sans-serif;background:#f2f2f7;color:#1c1c1e}
.row{display:flex;gap:20px;padding:16px 20px 0}
figure{margin:0;flex:1;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e5ea}
.v{position:relative;height:440px;overflow:hidden}.v img{position:absolute;left:-60px;top:-60px;width:720px}
.v svg{position:absolute;left:-60px;top:-60px;width:720px;height:540px}
figcaption{padding:8px 12px 10px;font-size:13px;line-height:1.35}
.sw{display:flex;margin:10px 12px 2px;border-radius:8px;overflow:hidden;gap:6px}
.seg{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;height:36px;border:2px solid;border-radius:8px;font-size:13px;font-weight:600}
.seg .si svg{width:20px;height:20px;background:#fff;border-radius:4px}
"""

def page():
    a = view('view_above.png', TOP, 410, 330, 70, 40,
             '<b style="color:' + stripe(TOP) + '">Seen from above: the ring is the Top colour</b>, with the Sculpt Top icon. '
             'A stroke started here paints Top (the back follows while Thickness is on).' + switch(TOP))
    b = view('view_below.png', BOT, 470, 400, 70, 40,
             '<b style="color:' + stripe(BOT) + '">Seen from below: the ring is the Back colour</b>, with the Sculpt Bottom icon. '
             'A stroke started here paints the back only.' + switch(BOT))
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body><div class="row">{a}{b}</div></body></html>'

open(os.path.join(HERE, 'mock_ring.html'), 'w', encoding='utf8').write(page())
print('mock_ring')
