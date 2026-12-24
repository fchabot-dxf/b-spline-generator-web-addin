"""chips-sheet.py -- the layer row pictures (main/layer-stack.js LAYER_CHIPS) beside the approved mock: per size, one PNG with
the mock's lists (listmock2.png: Now / Proposed), the editor list BEFORE (origin/feature-icons), AFTER in Compact, AFTER in
Previews, and the sidebar (Compact, the Lattice card open). Shots: tools/repro/layer_chips_probe.mjs -> chips-before/,
chips-after/. Writes sheets/chips-<size>.png.
Usage: python .evidence/editor-icons/chips-sheet.py
"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "sheets")
os.makedirs(OUT, exist_ok=True)
H = 860  # every panel shown this tall
try:
    FONT = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 22)
    SMALL = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 16)
except OSError:
    FONT = SMALL = ImageFont.load_default()


def fit(im, h=H):
    return im.resize((round(im.width * h / im.height), h), Image.LANCZOS)


def panel(path, crop=None):
    if not os.path.exists(path):
        return None
    im = Image.open(path).convert("RGB")
    if crop:
        im = im.crop(crop)
    end = path.replace(".png", "-end.png")
    if path.endswith(("compact.png", "previews.png")) and "editor-" in path and os.path.exists(end):
        e = Image.open(end).convert("RGB")
        if e.size == im.size and e.tobytes() != im.tobytes():  # the list scrolled: its end below its top
            both = Image.new("RGB", (im.width, im.height * 2 + 8), (246, 246, 248))
            both.paste(im, (0, 0)); both.paste(e, (0, im.height + 8))
            im = both
    return fit(im)


for size, dpr, side_crop in (("desktop", 1, (0, 40, 262, 800)), ("phone", 3, None)):
    panels = [
        ("The mock (approved 2026-12-23)", panel(os.path.join(HERE, "listmock2.png"))),
        ("Before (editor list)", panel(os.path.join(HERE, "chips-before", size, "editor-compact.png"))),
        ("After: Compact", panel(os.path.join(HERE, "chips-after", size, "editor-compact.png"))),
        ("After: Previews", panel(os.path.join(HERE, "chips-after", size, "editor-previews.png"))),
        ("After: sidebar (Compact)", panel(os.path.join(HERE, "chips-after", size, "sidebar-compact.png"),
                                           tuple(v * dpr for v in side_crop) if side_crop else None)),
    ]
    panels = [(t, p) for t, p in panels if p is not None]
    gap, top = 24, 70
    W = sum(p.width for _, p in panels) + gap * (len(panels) + 1)
    sheet = Image.new("RGB", (W, H + top + gap), (246, 246, 248))
    d = ImageDraw.Draw(sheet)
    d.text((gap, 10), f"Layer row pictures, {size} ({'1280x800' if size == 'desktop' else '390x844'})", fill=(20, 20, 24), font=FONT)
    x = gap
    for title, p in panels:
        d.text((x, 42), title, fill=(60, 60, 70), font=SMALL)
        sheet.paste(p, (x, top))
        d.rectangle((x - 1, top - 1, x + p.width, top + p.height), outline=(200, 200, 208))
        x += p.width + gap
    sheet.save(os.path.join(OUT, f"chips-{size}.png"), optimize=True)
    print(f"chips-{size}.png", [t for t, _ in panels])
