# usage: python boards.py boards.json out-prefix  -> <prefix>-topdown.png (hillshade, top-down) and <prefix>-3d.png (oblique,
# shaded); rows = the specs' seed / filter, columns = the anatomy (None | Gaunt | Back | Old female). Also prints plateau shares.
import json, sys, numpy as np
from PIL import Image, ImageDraw
d = json.load(open(sys.argv[1])); pre = sys.argv[2]; nx, nz = d['nx'], d['nz']
NAMES = {'none': 'Anatomy None', 'gaunt': 'Gaunt', 'back': 'Back', 'elder': 'Old female'}
FILT = {'chest': 'Anatomical', 'simplex': 'Smooth Hills'}
def grid(m): return np.array(m['h'], dtype=np.float64).reshape(nz, nx)[::-1]  # row 0 = the board's top
def shade_of(a):
    px = 7.0 / (nx - 1); gy, gx = np.gradient(a, px); gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    return np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1), 0, 1)
def colour(v): return np.clip(np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1), 0, 255).astype(np.uint8)
def topdown(a):
    s = shade_of(a); t = (a - a.min()) / max(1e-9, a.max() - a.min())
    return Image.fromarray(colour(0.78 * s + 0.22 * t))
def oblique(a, tilt=np.radians(55), exag=0.5):
    # seen from below the board's bottom edge, tilted: screen y = row * cos(tilt) - height * sin(tilt) (painter's, far first)
    s = shade_of(a); t = (a - a.min()) / max(1e-9, a.max() - a.min()); v = 0.85 * s + 0.15 * t
    cell = 7.0 / (nx - 1)
    Y = (np.arange(nz)[:, None] * cell * np.cos(tilt) - a * exag * np.sin(tilt)) / cell
    off = -Y.min() + 2; Y = Y + off; Hh = int(np.ceil(Y.max())) + 3
    img = np.full((Hh, nx), -1.0); cols = np.arange(nx)
    for r in range(nz - 1):
        y0 = Y[r]; y1 = Y[r + 1]; lo = np.floor(np.minimum(y0, y1)).astype(int); hi = np.ceil(np.maximum(y0, y1)).astype(int)
        for k in range(int((hi - lo).max()) + 1):
            yy = lo + k; ok = yy <= hi
            img[yy[ok], cols[ok]] = v[r, ok]
    rgb = colour(np.clip(img, 0, 1)); rgb[img < 0] = (40, 40, 40)
    return Image.fromarray(rgb)
rows = []
for spec in d['maps']:
    nt, anat, amt, seed = spec.split('@')[:4]; key = (nt, seed, amt, tuple(spec.split('@')[4:]))
    if key not in [r[0] for r in rows]: rows.append((key, []))
    next(r for r in rows if r[0] == key)[1].append(spec)
for kind, fn, sc in (('topdown', topdown, 1.0), ('3d', oblique, 1.0)):
    ims = {s: fn(grid(d['maps'][s])) for r in rows for s in r[1]}
    w = int(nx * sc); h = int(max(im.size[1] for im in ims.values()) * sc)
    ncol = max(len(r[1]) for r in rows)
    sh = Image.new('RGB', (ncol * (w + 10) + 10, len(rows) * (h + 30) + 10), (40, 40, 40)); dr = ImageDraw.Draw(sh)
    for ri, (key, specs) in enumerate(rows):
        for ci, s in enumerate(specs):
            nt, anat, amt, seed = s.split('@')[:4]; im = ims[s]; ab = s.split('@')[4:]
            x, y = 10 + ci * (w + 10), 10 + ri * (h + 30)
            sh.paste(im.resize((w, int(im.size[1] * sc)), Image.LANCZOS), (x, y + 20))
            lab = f"seed {seed}  {FILT.get(nt, nt)}  {NAMES[anat]}" + ('' if anat == 'none' else f" {amt}") + (f"  abdo {ab[0]}" if ab else '')
            dr.text((x, y + 4), lab, fill=(230, 230, 230))
    out = f'{pre}-{kind}.png'; sh.save(out); print(out, sh.size)
# plateaus: the share of the board within 0.01 in of its top / bottom, and the largest flat patch (|slope| < 0.002) near the top
for s, m in d['maps'].items():
    a = grid(m); gy, gx = np.gradient(a, 7.0 / (nx - 1)); flat = np.hypot(gx, gy) < 0.002
    top = a > a.max() - 0.01; bot = a < a.min() + 0.01
    print(f"{s:24s} top {100 * top.mean():5.2f}%  bottom {100 * bot.mean():5.2f}%  flat&top {100 * (flat & top).mean():5.2f}%  flat {100 * flat.mean():5.2f}%")
