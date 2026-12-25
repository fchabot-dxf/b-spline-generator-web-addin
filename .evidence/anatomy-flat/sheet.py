# usage: python sheet.py <app dir> out.png  -- before/after sheet: rows = seeds, columns = Abdomen 0.10 / 0.30 x today ('clip')
# / prototype ('fit'); each cell = the phone's 3D viewport (390 px wide, the real app) over a top-down height map of the app's
# own built heights (hillshade x height; the floor cells, at the lowest height, in red)
import json, sys, os
import numpy as np
from PIL import Image, ImageDraw
D = sys.argv[1]
SEEDS = [90038, 7, 42]; COLS = [(0.10, 'clip'), (0.10, 'fit'), (0.30, 'clip'), (0.30, 'fit')]
def topdown(name):
    r = json.load(open(f'{D}/{name}.heights.json'))[name]
    nx, nz = r['nx'], r['nz']; h = np.array(r['h']).reshape(nz, nx)[::-1]
    lo, hi = h.min(), h.max(); t = (h - lo) / max(1e-9, hi - lo)
    gy, gx = np.gradient(h * 30)
    sh = np.clip(0.6 + (-gx - gy) * 0.35 / np.sqrt(1 + gx**2 + gy**2), 0.15, 1)
    rgb = np.stack([0.25 + 0.7 * t, 0.22 + 0.6 * t, 0.18 + 0.45 * t], -1) * sh[..., None]
    flat = h <= lo + 1e-4; rgb[flat] = [0.85, 0.12, 0.12]
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).resize((nx * 2, nz * 2), Image.NEAREST)
    return im, 100 * flat.mean()
cells = []
for seed in SEEDS:
    row = []
    for ab, mode in COLS:
        name = f's{seed}-abs{ab:.2f}-{mode}'
        shot = Image.open(f'{D}/phone-390x844_{name}.png').convert('RGB').crop((0, 55, 390, 290))
        td, fp = topdown(name)
        td = td.resize((int(td.width * 0.9), int(td.height * 0.9)))
        c = Image.new('RGB', (390, 40 + shot.height + td.height + 6), 'white')
        d = ImageDraw.Draw(c)
        d.text((6, 4), f'seed {seed}  Abdomen {ab:.2f}  {"TODAY (cut at 0)" if mode == "clip" else "PROTOTYPE (fit below 0)"}', fill='black')
        d.text((6, 20), f'flat at the floor: {fp:.1f}% of the board', fill=(200, 0, 0) if fp > 0.5 else (0, 120, 0))
        c.paste(shot, (0, 40)); c.paste(td, ((390 - td.width) // 2, 40 + shot.height + 4))
        row.append(c)
    cells.append(row)
cw = 390; ch = max(c.height for r in cells for c in r); g = 8
sheet = Image.new('RGB', (len(COLS) * (cw + g), 30 + len(SEEDS) * (ch + g)), (235, 235, 235))
ImageDraw.Draw(sheet).text((8, 8), 'anatomy-flat: chest (Anatomical) + Gaunt 0.35, Strength 2.68, scale 8.5, 7x10 carve 1.4 -- red = cells at the floor height', fill='black')
for j, r in enumerate(cells):
    for i, c in enumerate(r): sheet.paste(c, (i * (cw + g), 30 + j * (ch + g)))
sheet.save(sys.argv[2]); print(sheet.size)
