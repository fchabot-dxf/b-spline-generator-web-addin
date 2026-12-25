# usage: python bladesheet.py layers-today.json boards-today.json blades.json out.png diagram.png
# rows = seeds 7 / 1234 / 90038; columns = today | A | B | C, each the body layer (upper back) over the board in 3D (its upper
# part); plus the target outline diagram, drawn from BACK_BLADE_SHAPE's numbers (no copied pictures)
import json, sys, numpy as np
from PIL import Image, ImageDraw
lt, bt, bv = (json.load(open(f)) for f in sys.argv[1:4]); outp, diag = sys.argv[4], sys.argv[5]
nx, nz = bt['nx'], bt['nz']
def light(a, dx, dy):
    gy, gx = np.gradient(a, dy, dx); gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    return np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1), 0, 1)
def colour(v): return np.clip(np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1), 0, 255).astype(np.uint8)
def body(g):
    W, H = g['W'], g['H']; r = np.array(g['Rs']).reshape(H, W); l = np.array(g['Ls']).reshape(H, W)
    a = np.concatenate([l[:, :0:-1], r], 1); a = (a - a.min()) / max(1e-9, a.max() - a.min()) * 0.45
    s = light(a, 7.0 / (a.shape[1] - 1), 10.0 / (H - 1)); t = (a - a.min()) / max(1e-9, a.max() - a.min())
    im = Image.fromarray(colour(0.78 * s + 0.22 * t)); return im.crop((0, 0, im.size[0], int(0.62 * H)))
def oblique(h, tilt=np.radians(55), exag=0.5):
    a = np.array(h, dtype=np.float64).reshape(nz, nx)[::-1][: int(0.62 * nz)]
    cell = 7.0 / (nx - 1); s = light(a, cell, cell); t = (a - a.min()) / max(1e-9, a.max() - a.min()); v = 0.85 * s + 0.15 * t
    Y = (np.arange(a.shape[0])[:, None] * cell * np.cos(tilt) - a * exag * np.sin(tilt)) / cell; Y = Y - Y.min() + 2
    img = np.full((int(np.ceil(Y.max())) + 3, nx), -1.0); cols = np.arange(nx)
    for r in range(a.shape[0] - 1):
        lo = np.floor(np.minimum(Y[r], Y[r + 1])).astype(int); hi = np.ceil(np.maximum(Y[r], Y[r + 1])).astype(int)
        for k in range(int((hi - lo).max()) + 1):
            yy = lo + k; ok = yy <= hi; img[yy[ok], cols[ok]] = v[r, ok]
    rgb = colour(np.clip(img, 0, 1)); rgb[img < 0] = (40, 40, 40); return Image.fromarray(rgb)
# ── the target diagram: the outline from BACK_BLADE_SHAPE (inset corners + rounding), the spine of the scapula, labels ──
OUT = [[0.41, 0.125], [0.62, 0.135], [0.82, 0.19], [0.47, 0.465], [0.42, 0.40]]; ROUND = 0.025; ROOT = [0.36, 0.20]; ACR = [0.92, 0.12]
a2 = 0.35; Wd, Hd = 360, 300; sc = Hd / 0.6
def px(x, y): return (40 + x * a2 * sc, 20 + y * sc)
def segd(P, A, B):
    d = B - A; t = np.clip(((P - A) @ d) / (d @ d), 0, 1); return np.linalg.norm(P - (A + t[..., None] * d), axis=-1)
ys, xs = np.mgrid[0:Hd, 0:Wd]; X = (xs - 40) / sc; Y = (ys - 20) / sc; P = np.stack([X, Y], -1)
poly = np.array([[x * a2, y] for x, y in OUT]); area = sum(poly[k][0] * poly[(k + 1) % 5][1] - poly[(k + 1) % 5][0] * poly[k][1] for k in range(5))
e = np.full(X.shape, -np.inf); dmin = np.full(X.shape, np.inf)
for k in range(5):
    A, B = poly[k], poly[(k + 1) % 5]
    e = np.maximum(e, -np.sign(area) * ((B[0] - A[0]) * (Y - A[1]) - (B[1] - A[1]) * (X - A[0])) / np.hypot(*(B - A)))
    dmin = np.minimum(dmin, segd(P, A, B))
sd = np.where(e <= 0, e, dmin) - ROUND
img = np.full((Hd, Wd, 3), 250, np.uint8); img[sd < 0] = (225, 215, 195); img[np.abs(sd) < 0.0022] = (60, 50, 40)
D = Image.fromarray(img); dr = ImageDraw.Draw(D)
dr.line([px(0, 0), px(0, 0.6)], fill=(150, 150, 150), width=3)
for k in range(11): dr.ellipse([px(0, 0.03 + k * 0.055)[0] - 4, px(0, 0.03 + k * 0.055)[1] - 3, px(0, 0.03 + k * 0.055)[0] + 4, px(0, 0.03 + k * 0.055)[1] + 3], fill=(150, 150, 150))
dr.line([px(*ROOT), px(*ACR)], fill=(150, 60, 40), width=4); dr.ellipse([px(*ACR)[0] - 6, px(*ACR)[1] - 6, px(*ACR)[0] + 6, px(*ACR)[1] + 6], outline=(150, 60, 40), width=2)
lab = lambda xy, t, c=(30, 30, 30): dr.text(xy, t, fill=c)
lab((8, 4), 'spine (vertebrae)'); lab(px(0.95, 0.075), 'acromion', (150, 60, 40)); lab(px(0.50, 0.245), 'spine of scapula', (150, 60, 40))
lab(px(0.25, 0.27), 'medial'); lab(px(0.25, 0.30), 'border'); lab(px(0.50, 0.49), 'inferior angle (rounded)')
lab(px(0.70, 0.37), 'lateral border'); lab(px(0.70, 0.40), '(thick, to the armpit)'); lab(px(0.40, 0.08), 'superior angle')
lab(px(0.92, 0.17), 'glenoid'); lab((60, Hd - 14), 'right blade from behind, ~0.1 board heights off the spine')
D.save(diag)
# ── the sheet ──
seeds = ['7', '1234', '90038']; cols = ['today', 'A', 'B', 'C']
NAMES = {'today': 'today', 'A': 'A: anatomical, moderate wing', 'B': 'B: stronger wing', 'C': 'C: soft, ridge + border'}
tiles = {}
for sd_ in seeds:
    tiles[(sd_, 'today')] = (body(lt[f'back|{sd_}']), oblique(bt['maps'][f'chest@back@1@{sd_}']['h']))
    for v in 'ABC': tiles[(sd_, v)] = (body(bv['layers'][f'back|{sd_}|{v}']), oblique(bv['maps'][f'chest@back@1@{sd_}|{v}']['h']))
cw = 280; b0, o0 = tiles[('7', 'A')]; bh = int(b0.size[1] * cw / b0.size[0]); oh = max(int(t[1].size[1] * cw / nx) for t in tiles.values())
rowh = 20 + bh + 6 + oh + 14
sh = Image.new('RGB', (10 + 4 * (cw + 10), Hd + 30 + len(seeds) * rowh), (40, 40, 40)); dr = ImageDraw.Draw(sh)
sh.paste(D, (10, 10)); dr.text((Wd + 30, 20), 'Back: shoulder blade variants (Anatomical, Amount 1, 7 x 10 in)', fill=(230, 230, 230))
dr.text((Wd + 30, 40), 'each cell: body layer (upper back) over the board in 3D (upper part)', fill=(200, 200, 200))
dr.text((Wd + 30, 60), 'left: the target outline, drawn from BACK_BLADE_SHAPE', fill=(200, 200, 200))
for r, sd_ in enumerate(seeds):
    for c, v in enumerate(cols):
        x, y = 10 + c * (cw + 10), Hd + 30 + r * rowh
        b, o = tiles[(sd_, v)]
        dr.text((x, y + 4), f'seed {sd_}  {NAMES[v]}', fill=(230, 230, 230))
        sh.paste(b.resize((cw, bh), Image.LANCZOS), (x, y + 20)); sh.paste(o.resize((cw, int(o.size[1] * cw / nx)), Image.LANCZOS), (x, y + 26 + bh))
sh.save(outp); print(outp, sh.size)
