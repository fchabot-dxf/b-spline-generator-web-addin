"""build_mock_b.py -- the EASY-MODE layout B mock pages (a distinct simplified view), plain HTML/CSS, DISPLAY ONLY.

Writes mock_b_phone_texture.html, mock_b_phone_frame.html and mock_b_desktop.html next to this file. The tiles are real:
the filter thumbnails come from tools/filter-lab/grid.mjs --all-modes (one tile per app filter), the frame icons from the
app's own editor/frame-template-icon.js (assets/frame-icons.json, written by tools/repro/easy_mode_mock_a.mjs), the board
from a headless shot of today's app. Render them headless at 390x844 / 1280x800 (tools/repro/easy_mode_mock_b.mjs).

    python docs/design/easy-mode-mock/build_mock_b.py
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
FILTERS = json.load(open(os.path.join(HERE, 'assets', 'filters.json')))
FRAMES = json.load(open(os.path.join(HERE, 'assets', 'frame-icons.json')))
# the frame tiles in the template list's order (Rectangle first, then 1, 2, 3 ...)
def frame_order(f):
    head = f['label'].split('.')[0]
    return -1 if not head.isdigit() else int(head)
FRAMES = sorted(FRAMES, key=frame_order)

CSS = """
*{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1c1c1e;background:#f2f2f7}
.top{display:flex;align-items:center;gap:8px;height:52px;padding:0 10px;background:#fff;border-bottom:1px solid #e5e5ea}
.top .title{font-style:italic;font-weight:600;font-size:17px;margin-right:auto}
.ibtn{width:40px;height:40px;border:1px solid #d1d1d6;border-radius:8px;background:#fff;display:flex;align-items:center;justify-content:center}
.ibtn svg{width:20px;height:20px;stroke:#3a3a3c;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ibtn.primary{background:#1d5fe0;border-color:#1d5fe0}.ibtn.primary svg{stroke:#fff}
.mode{display:flex;border:1px solid #c7c7cc;border-radius:8px;overflow:hidden;height:32px}
.mode b{display:flex;align-items:center;padding:0 12px;font-size:13px;font-weight:600;background:#fff;color:#3a3a3c}
.mode b.on{background:#0a84ff;color:#fff}
.preview{position:relative;background:#fff;overflow:hidden}
.preview img{width:100%;height:100%;object-fit:cover;object-position:center 40%}
.dims{position:absolute;left:10px;bottom:10px;background:rgba(255,255,255,.9);border-radius:8px;padding:4px 10px;font:600 12px system-ui;color:#3a3a3c}
.steps{display:flex;gap:6px;overflow:hidden;padding:10px 12px 6px}
.step{flex:0 0 auto;display:flex;align-items:center;gap:6px;height:34px;padding:0 12px;border-radius:17px;background:#fff;border:1px solid #d1d1d6;font-size:13px;font-weight:600;color:#3a3a3c}
.step .n{width:20px;height:20px;border-radius:50%;background:#e5e5ea;font-size:11px;display:flex;align-items:center;justify-content:center}
.step.done .n{background:#34c759;color:#fff}
.step.on{background:#0a84ff;border-color:#0a84ff;color:#fff}.step.on .n{background:#fff;color:#0a84ff}
.sheet{background:#fff;border-radius:16px 16px 0 0;box-shadow:0 -4px 18px rgba(0,0,0,.12);padding:6px 14px 0}
.grab{width:40px;height:5px;border-radius:3px;background:#c7c7cc;margin:2px auto 8px}
.sheet h2{margin:0;font-size:18px} .sheet .sub{font-size:12px;color:#6e6e73;margin:2px 0 10px}
.tiles{display:grid;gap:8px}
.tile{border:2px solid transparent;border-radius:10px;background:#f2f2f7;overflow:hidden;text-align:center;font-size:11px;font-weight:600;color:#3a3a3c;padding-bottom:4px}
.tile img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover}
.tile .ico{display:flex;align-items:center;justify-content:center;aspect-ratio:1/1;background:#faf7f2}.tile .ico svg{height:52px;width:auto}
.tile.sel{border-color:#0a84ff;box-shadow:0 0 0 2px rgba(10,132,255,.25)}
.tile span{display:block;padding:3px 2px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.knob{margin:12px 0 0}
.knob .lab{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600}
.knob .chip{padding:0 7px;border-radius:9px;background:#e8f0fe;color:#0a5fc4;font-size:10px;font-weight:600}
.knob .val{margin-left:auto;font-variant-numeric:tabular-nums}
.track{position:relative;height:36px}
.track .bar{position:absolute;left:0;right:0;top:16px;height:4px;border-radius:2px;background:#d1d1d6}
.track .mid{position:absolute;left:50%;top:8px;width:2px;height:20px;background:#8e8e93}
.track .th{position:absolute;top:6px;width:24px;height:24px;border-radius:50%;background:#0a84ff;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.knob .ends{display:flex;justify-content:space-between;font-size:11px;color:#8e8e93;margin-top:-4px}
.cta{display:flex;gap:8px;padding:12px 0 14px}
.cta .go{flex:1;height:48px;border:0;border-radius:12px;background:#0a84ff;color:#fff;font-size:16px;font-weight:700}
.cta .back{width:96px;height:48px;border:1px solid #d1d1d6;border-radius:12px;background:#fff;font-size:15px;font-weight:600;color:#3a3a3c}
.full{font-size:12px;color:#0a5fc4;text-align:center;padding:0 0 10px}
.caption{position:absolute;right:8px;top:60px;background:rgba(28,28,30,.78);color:#fff;font-size:11px;padding:3px 8px;border-radius:6px}
/* desktop */
.desk{display:grid;grid-template-columns:1fr 420px;height:748px}
.desk .preview{height:748px}.desk .preview img{object-fit:contain;padding:30px}
.side{background:#fff;border-left:1px solid #e5e5ea;padding:12px 16px;overflow:hidden}
.acc{border:1px solid #e5e5ea;border-radius:12px;margin-bottom:8px;overflow:hidden}
.acc .h{display:flex;align-items:center;gap:10px;height:48px;padding:0 12px;font-weight:700;font-size:14px}
.acc .h .n{width:24px;height:24px;border-radius:50%;background:#e5e5ea;font-size:12px;display:flex;align-items:center;justify-content:center}
.acc.done .h .n{background:#34c759;color:#fff}
.acc .h .pick{margin-left:auto;font-weight:500;font-size:12px;color:#6e6e73;display:flex;align-items:center;gap:6px}
.acc.on{border-color:#0a84ff}.acc.on .h{background:#eef5ff}.acc.on .h .n{background:#0a84ff;color:#fff}
.acc .b{padding:4px 12px 12px}
"""

ICON = {
    'back': '<path d="M15 18l-6-6 6-6"/>',
    'undo': '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
    'download': '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/>',
    'folder': '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
}
def ibtn(name, primary=False):
    return f'<div class="ibtn{" primary" if primary else ""}"><svg viewBox="0 0 24 24">{ICON[name]}</svg></div>'

def knob(label, rel, value, left, right, pos):
    chip = '<span class="chip">relative</span>' if rel else ''
    return (f'<div class="knob"><div class="lab">{label}{chip}<span class="val">{value}</span></div>'
            f'<div class="track"><div class="bar"></div>{"<div class=mid></div>" if rel else ""}<div class="th" style="left:calc({pos}% - 12px)"></div></div>'
            f'<div class="ends"><span>{left}</span><span>{right}</span></div></div>')

STEPS = [('Size', 'done'), ('Frame', 'done'), ('Texture', 'on'), ('Hills', ''), ('Extras', ''), ('Save', '')]
def steps(on):
    out = []
    for i, (s, _) in enumerate(STEPS):
        idx = [x[0] for x in STEPS].index(on)
        cls = 'on' if s == on else ('done' if i < idx else '')
        n = '&#10003;' if cls == 'done' else str(i + 1)
        out.append(f'<div class="step {cls}"><span class="n">{n}</span>{s}</div>')
    return '<div class="steps">' + ''.join(out) + '</div>'

def filter_tiles(cols, n, sel='simplex'):
    t = ''.join(f'<div class="tile{" sel" if f["id"] == sel else ""}"><img src="assets/filter_{f["id"]}.png"><span>{f["label"]}</span></div>' for f in FILTERS[:n])
    return f'<div class="tiles" style="grid-template-columns:repeat({cols},1fr)">{t}</div>'

def frame_tiles(cols, n, sel='1. Hourglass'):
    t = ''
    for f in FRAMES[:n]:
        name = f['label'].split('. ', 1)[-1]
        t += f'<div class="tile{" sel" if f["label"] == sel else ""}"><div class="ico">{f["svg"]}</div><span>{name}</span></div>'
    return f'<div class="tiles" style="grid-template-columns:repeat({cols},1fr)">{t}</div>'

def top(desktop=False):
    extra = (ibtn('folder') + '<div class="mode"><b class="on">Easy</b><b>Full</b></div>' + ibtn('download', True)) if True else ''
    return f'<div class="top">{ibtn("back")}<span class="title">Unsaved</span>{ibtn("undo")}{extra}</div>'

def page(body, w, h):
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>{CSS} body{{width:{w}px;height:{h}px;overflow:hidden}}</style></head><body>{body}</body></html>'

def phone_texture():
    body = (top() + f'<div class="preview" style="height:282px"><img src="assets/preview_board.png"><div class="dims">7 x 9 in &middot; 1.5 in deep</div></div>'
            + steps('Texture')
            + '<div class="sheet"><div class="grab"></div><h2>Texture</h2><div class="sub">Pick a look. Tap again for a new seed.</div>'
            + filter_tiles(3, 6)
            + knob('Texture', True, '100%', 'softer', 'stronger', 50)
            + '<div class="cta"><button class="back">Back</button><button class="go">Next: Hills &rsaquo;</button></div></div>')
    return page(body, 390, 844)

def phone_frame():
    body = (top() + f'<div class="preview" style="height:330px"><img src="assets/preview_board.png"><div class="dims">7 x 9 in &middot; 1.5 in deep</div></div>'
            + steps('Frame').replace('Texture</div>', 'Texture</div>')
            + '<div class="sheet"><div class="grab"></div><h2>Frame</h2><div class="sub">Its shape. Fitting ones for this board first.</div>'
            + frame_tiles(4, 8)
            + '<div class="cta"><button class="back">Back</button><button class="go">Next: Texture &rsaquo;</button></div></div>')
    return page(body, 390, 844)

def desktop():
    hour = next(f for f in FRAMES if f['label'] == '1. Hourglass')['svg'].replace('height="64"', 'height="22"').replace('width="50"', 'width="17"')
    acc = (
        '<div class="acc done"><div class="h"><span class="n">&#10003;</span>Size<span class="pick">7 x 9 in, 1.5 in deep</span></div></div>'
        f'<div class="acc done"><div class="h"><span class="n">&#10003;</span>Frame<span class="pick">{hour} Hourglass</span></div></div>'
        '<div class="acc on"><div class="h"><span class="n">3</span>Texture<span class="pick">Smooth Hills</span></div><div class="b">'
        + filter_tiles(4, 8)
        + knob('Texture', True, '100%', 'softer', 'stronger', 50)
        + knob('Grain', False, '3.7', 'big', 'fine', 30)
        + '</div></div>'
        '<div class="acc"><div class="h"><span class="n">4</span>Hills<span class="pick">Mirror X</span></div></div>'
        '<div class="acc"><div class="h"><span class="n">5</span>Extras<span class="pick">text, border, leaf...</span></div></div>'
        '<div class="cta"><button class="go">Next: Hills &rsaquo;</button></div>'
    )
    body = top(True) + f'<div class="desk"><div class="preview"><img src="assets/preview_board.png"><div class="dims">7 x 9 in &middot; 1.5 in deep</div></div><div class="side">{acc}</div></div>'
    return page(body, 1280, 800)

for name, fn in [('mock_b_phone_texture', phone_texture), ('mock_b_phone_frame', phone_frame), ('mock_b_desktop', desktop)]:
    open(os.path.join(HERE, name + '.html'), 'w', encoding='utf8').write(fn())
    print(name)
