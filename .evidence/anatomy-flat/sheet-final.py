# usage: python sheet-final.py out.png  -- Fred's board (seed 90038), Abdomen 0.10 / 0.30: main d590f1e0 vs the fix, plus the
# Abdomen 0.30 board SAVED by main and reloaded in the fixed build. Each cell: the phone's 3D viewport over a top-down map of
# the app's own heights (hillshade x height; cells at the lowest height in red)
import json, sys
import numpy as np
from PIL import Image, ImageDraw
def topdown(d, name):
    r = json.load(open(f'{d}/{name}.heights.json'))[name]
    nx, nz = r['nx'], r['nz']; h = np.array(r['h']).reshape(nz, nx)[::-1]
    lo, hi = h.min(), h.max(); t = (h - lo) / max(1e-9, hi - lo)
    gy, gx = np.gradient(h * 30)
    sh = np.clip(0.6 + (-gx - gy) * 0.35 / np.sqrt(1 + gx**2 + gy**2), 0.15, 1)
    rgb = np.stack([0.25 + 0.7 * t, 0.22 + 0.6 * t, 0.18 + 0.45 * t], -1) * sh[..., None]
    flat = h <= lo + 1e-4; rgb[flat] = [0.85, 0.12, 0.12]
    return Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).resize((int(nx * 1.8), int(nz * 1.8)), Image.NEAREST), 100 * flat.mean()
CELLS = [('final-main', 's90038-abs0.10', 'Abdomen 0.10  MAIN (cut at 0)'), ('final-fix', 's90038-abs0.10', 'Abdomen 0.10  FIXED'),
         ('final-main', 's90038-abs0.30', 'Abdomen 0.30  MAIN (cut at 0)'), ('final-fix', 's90038-abs0.30', 'Abdomen 0.30  FIXED'),
         ('final-saved', 'saved-on-main-reloaded-fixed', 'Abdomen 0.30  saved by MAIN, reloaded FIXED')]
tiles = []
for d, name, title in CELLS:
    shot = Image.open(f'{d}/phone-390x844_{name}.png').convert('RGB').crop((0, 55, 390, 290))
    td, fp = topdown(d, name)
    c = Image.new('RGB', (390, 40 + shot.height + td.height + 6), 'white'); dr = ImageDraw.Draw(c)
    dr.text((6, 4), f'seed 90038  {title}', fill='black')
    dr.text((6, 20), f'flat at the floor: {fp:.1f}% of the board', fill=(200, 0, 0) if fp > 0.5 else (0, 120, 0))
    c.paste(shot, (0, 40)); c.paste(td, ((390 - td.width) // 2, 40 + shot.height + 4)); tiles.append(c)
g = 8; H = max(t.height for t in tiles)
sheet = Image.new('RGB', (len(tiles) * (390 + g), H + 30), (235, 235, 235))
ImageDraw.Draw(sheet).text((8, 8), 'anatomy-flat: chest (Anatomical) + Gaunt 0.35, Strength 2.68, scale 8.5, 7x10 carve 1.4, template_3 -- phone 390x844; red = cells at the floor height', fill='black')
for i, t in enumerate(tiles): sheet.paste(t, (i * (390 + g), 30))
sheet.save(sys.argv[1]); print(sheet.size)
