# usage: python sheetl.py out.png per_row scale crop 'file.json|spec|label' ...   crop = x0,y0,x1,y1 fractions or 'full'
import json, sys, numpy as np
from PIL import Image, ImageDraw
outp, per_row, sc, crop = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
def shade(h, nx, nz):
    a = np.array(h, dtype=np.float64).reshape(nz, nx)[::-1]
    px = 7.0 / (nx - 1); gy, gx = np.gradient(a, px); gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    s = np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1), 0, 1)
    t = (a - a.min()) / max(1e-9, a.max() - a.min()); v = 0.78 * s + 0.22 * t
    return Image.fromarray(np.clip(np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1), 0, 255).astype(np.uint8))
cache = {}; cols = []
for arg in sys.argv[5:]:
    f, spec, lab = arg.split('|')
    if f not in cache: cache[f] = json.load(open(f))
    d = cache[f]; r = d['maps'][spec][0]; im = shade(r['h'], d['nx'], d['nz'])
    if crop != 'full':
        x0, y0, x1, y1 = [float(q) for q in crop.split(',')]; W, H = im.size
        im = im.crop((int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)))
    cols.append((lab, im.resize((int(im.size[0] * sc), int(im.size[1] * sc)), Image.LANCZOS)))
w2, h2 = cols[0][1].size; rows = (len(cols) + per_row - 1) // per_row
sh = Image.new('RGB', (per_row * (w2 + 10) + 10, rows * (h2 + 30) + 10), (40, 40, 40)); dr = ImageDraw.Draw(sh)
for k, (lab, im) in enumerate(cols):
    x = 10 + (k % per_row) * (w2 + 10); y = 10 + (k // per_row) * (h2 + 30)
    sh.paste(im, (x, y + 20)); dr.text((x, y + 4), lab, fill=(230, 230, 230))
sh.save(outp); print(outp, sh.size)
