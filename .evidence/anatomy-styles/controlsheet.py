# usage: python controlsheet.py in.json out.png  -> rows = filter (+ the Back row), columns = default | each control at its end;
# each cell: the body layer, the board top-down, the board in 3D; also prints how much of the anatomy survives (corr of board - plain vs body)
import json, sys, numpy as np
from PIL import Image, ImageDraw
d = json.load(open(sys.argv[1])); nx, nz = d['nx'], d['nz']; outp = sys.argv[2]
def light(a, dx, dy):
    gy, gx = np.gradient(a, dy, dx); gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    return np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1), 0, 1)
def colour(v): return np.clip(np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1), 0, 255).astype(np.uint8)
def bodyimg(g):
    W, H = g['W'], g['H']; r = np.array(g['Rs']).reshape(H, W); l = np.array(g['Ls']).reshape(H, W)
    a = np.concatenate([l[:, :0:-1], r], 1); a = (a - a.min()) / max(1e-9, a.max() - a.min()) * 0.45
    s = light(a, 7.0 / (a.shape[1] - 1), 10.0 / (H - 1)); t = (a - a.min()) / max(1e-9, a.max() - a.min())
    return Image.fromarray(colour(0.78 * s + 0.22 * t))
def oblique(h, tilt=np.radians(55), exag=0.5):
    a = np.array(h, dtype=np.float64).reshape(nz, nx)[::-1]
    cell = 7.0 / (nx - 1); s = light(a, cell, cell); t = (a - a.min()) / max(1e-9, a.max() - a.min()); v = 0.85 * s + 0.15 * t
    Y = (np.arange(nz)[:, None] * cell * np.cos(tilt) - a * exag * np.sin(tilt)) / cell; Y = Y - Y.min() + 2
    img = np.full((int(np.ceil(Y.max())) + 3, nx), -1.0); cols = np.arange(nx)
    for r in range(nz - 1):
        lo = np.floor(np.minimum(Y[r], Y[r + 1])).astype(int); hi = np.ceil(np.maximum(Y[r], Y[r + 1])).astype(int)
        for k in range(int((hi - lo).max()) + 1):
            yy = lo + k; ok = yy <= hi; img[yy[ok], cols[ok]] = v[r, ok]
    rgb = colour(np.clip(img, 0, 1)); rgb[img < 0] = (40, 40, 40); return Image.fromarray(rgb)
FILT = {'simplex': 'Smooth Hills', 'basalt': 'Basalt', 'sculptural': 'Ridged Armor'}
CTL = {'default': 'default', 'anatomyRibs': 'Rib Prominence max', 'anatomySoftTissue': 'Soft Tissue max', 'anatomyAbdomen': 'Abdomen max', 'anatomySkinDetail': 'Skin Detail max', 'anatomyRibAngle': 'Rib Angle -30', 'anatomySpine': 'Spine max',
       'anatomyBodyOffset': 'Body Offset +0.2', 'anatomyChestOffset': 'Chest Offset -0.15', 'anatomyBellyOffset': 'Belly Offset +0.15'}
rows = []
for spec in d['items']:
    nt, style, seed, ctl = spec.split('@'); key = (nt, style, seed)
    if key not in [r[0] for r in rows]: rows.append((key, []))
    next(r for r in rows if r[0] == key)[1].append(spec)
cw = 196; bh = int(cw * 10 / 7); oh = 0; tiles = {}
for spec, g in d['items'].items():
    b = bodyimg(g).resize((cw, bh), Image.LANCZOS); o = oblique(g['h']); o = o.resize((cw, int(o.size[1] * cw / nx)), Image.LANCZOS)
    a = np.array(g['h'], dtype=np.float64).reshape(nz, nx)[::-1]; cell = 7.0 / (nx - 1)
    tv = 0.78 * light(a, cell, cell) + 0.22 * (a - a.min()) / max(1e-9, a.max() - a.min())
    td = Image.fromarray(colour(tv)).resize((cw, bh), Image.LANCZOS)
    tiles[spec] = (b, td, o); oh = max(oh, o.size[1])
    # how much of the body survives on the board: correlation of (board - plain board) with the body layer, on the same grid
    W, H = g['W'], g['H']; r = np.array(g['Rs']).reshape(H, W); body = np.concatenate([r[:, :0:-1], r], 1)
    diff = (np.array(g['h']) - np.array(g['plain'])).reshape(nz, nx)[::-1]
    bi = np.array(Image.fromarray(body.astype(np.float32)).resize((nx, nz), Image.BILINEAR))
    c = np.corrcoef(bi.ravel(), diff.ravel())[0, 1]
    h0 = np.array(d['items'][spec.rsplit('@', 1)[0] + '@default']['h']); dd = np.array(g['h']) - h0
    rms, mx = float(np.sqrt((dd ** 2).mean())), float(np.abs(dd).max()); tiles[spec] = tiles[spec] + ((rms, mx),)
    print(f"{spec:44s} body/board corr {c:+.2f}  vs plain rms {np.sqrt((diff ** 2).mean()):.3f} in  vs default rms {rms:.3f} max {mx:.3f} in")
ncol = max(len(r[1]) for r in rows); rowh = 20 + 2 * bh + 8 + oh + 26
sh = Image.new('RGB', (10 + ncol * (cw + 8), 40 + len(rows) * rowh), (40, 40, 40)); dr = ImageDraw.Draw(sh)
dr.text((10, 10), 'Body sliders on non-anatomical filters (Amount 1, seed 1234, 7 x 10 in; sliders act absolutely; yellow: the board change vs the default cell): body layer / board top-down / board 3D', fill=(230, 230, 230))
for ri, (key, specs) in enumerate(rows):
    for ci, s in enumerate(specs):
        nt, style, seed, ctl = s.split('@'); x, y = 10 + ci * (cw + 8), 40 + ri * rowh
        b, td, o, rms = tiles[s]; ck = ctl.split('=')[0]
        dr.text((x, y + 4), f"{style.title()} {FILT.get(nt, nt)}: {CTL[ck]}", fill=(230, 230, 230))
        if ck != 'default': dr.text((x, y + 30 + 2 * bh + oh), f"vs default: rms {rms[0]:.3f} in, max {rms[1]:.2f} in", fill=(255, 220, 150))
        sh.paste(b, (x, y + 20)); sh.paste(td, (x, y + 24 + bh)); sh.paste(o, (x, y + 28 + 2 * bh))
sh.save(outp); print(outp, sh.size)
