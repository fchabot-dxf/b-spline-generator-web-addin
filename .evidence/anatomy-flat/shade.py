# usage: python shade.py dump.json out.png  -- top-down: hillshade x height colour, floor cells (min) in red
import json, sys
import numpy as np
from PIL import Image, ImageDraw
d = json.load(open(sys.argv[1]))
tiles = []
for name, r in d.items():
    nx, nz = r['nx'], r['nz']; h = np.array(r['h']).reshape(nz, nx)[::-1]  # row 0 = top of the board
    cz = r['carveZ']; mn = h.min()
    gy, gx = np.gradient(h * 40)
    shade = np.clip(0.55 + (-gx * 0.6 + gy * 0.6) / np.sqrt(1 + gx**2 + gy**2) * 0.8, 0, 1)
    t = h / cz
    rgb = np.stack([0.35 + 0.6 * t, 0.3 + 0.55 * t, 0.25 + 0.4 * t], -1) * shade[..., None]
    flat = h <= mn + 1e-4
    rgb[flat] = [0.85, 0.15, 0.15]
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).resize((nx * 2, nz * 2), Image.NEAREST)
    canvas = Image.new('RGB', (im.width, im.height + 30), 'white'); canvas.paste(im, (0, 30))
    ImageDraw.Draw(canvas).text((4, 4), f"{name}  floor {r['stats']['atMinPct']}%", fill='black')
    tiles.append(canvas)
W = sum(t.width for t in tiles) + 10 * len(tiles); H = max(t.height for t in tiles)
sheet = Image.new('RGB', (W, H), 'white'); x = 0
for t in tiles: sheet.paste(t, (x, 0)); x += t.width + 10
sheet.save(sys.argv[2])
