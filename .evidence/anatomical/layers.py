# usage: python layers.py lay.json blend.json blendspec out.png [fibres_out.png]
import json, sys, numpy as np
from PIL import Image, ImageDraw
lay = json.load(open(sys.argv[1])); bl = json.load(open(sys.argv[2])); spec = sys.argv[3]; outp = sys.argv[4]
W, H = lay['W'], lay['H']; BW, BH = 7.0, 9.0; ZDEPTH = 0.45
def light(a, dx, dy):
    gy, gx = np.gradient(a, dy, dx); gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    s = np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1), 0, 1)
    t = (a - a.min()) / max(1e-9, a.max() - a.min())
    v = 0.78 * s + 0.22 * t
    return Image.fromarray(np.clip(np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1), 0, 255).astype(np.uint8))
def full(g):  # half grid (row = yb top-down, col = ax) -> full board, mirrored about the axis
    a = np.array(g, dtype=np.float64).reshape(H, W)
    return np.concatenate([a[:, :0:-1], a], 1)
def panel(g):
    a = full(g); a = (a - a.min()) / max(1e-9, a.max() - a.min()) * ZDEPTH
    return light(a, BW / (a.shape[1] - 1), BH / (H - 1)).resize((280, 360), Image.LANCZOS)
r = bl['maps'][spec][0]
b = np.array(r['h']).reshape(bl['nz'], bl['nx'])[::-1]
bim = light(b, BW / (bl['nx'] - 1), BH / (bl['nz'] - 1)).resize((280, 360), Image.LANCZOS)
pl = bl['maps'][spec.replace(spec.split('@')[1], '0', 1)][0] if spec.replace(spec.split('@')[1], '0', 1) in bl['maps'] else None
cols = [('1 skeleton', panel(lay['skel'])), ('2 + thin muscles (fibres)', panel(lay['skelMus'])), ('3 + thin skin, age creases', panel(lay['skin']))]
if pl:
    p0 = np.array(pl['h']).reshape(bl['nz'], bl['nx'])[::-1]
    cols.insert(0, ('0 the plain map (Anatomy 0)', light(p0, BW / (bl['nx'] - 1), BH / (bl['nz'] - 1)).resize((280, 360), Image.LANCZOS)))
cols.append((f"4 blended into the map, Anatomy {spec.split('@')[1]}", bim))
sh = Image.new('RGB', (len(cols) * 290 + 10, 400), (40, 40, 40)); dr = ImageDraw.Draw(sh)
for k, (lab, im) in enumerate(cols):
    sh.paste(im, (10 + k * 290, 30)); dr.text((10 + k * 290, 10), lab, fill=(230, 230, 230))
dr.text((10, 392 - 2), f"Anatomical: Gaunt, seed {spec.split('@')[2]}  (front view, 7x9 in)", fill=(170, 170, 170))
sh.save(outp)
if len(sys.argv) > 5:  # fibres over the skeleton shading
    base = panel(lay['skin']).resize((560, 720), Image.LANCZOS).convert('RGB'); d2 = ImageDraw.Draw(base)
    import colorsys
    fb = lay['fibres']
    for m, mus in enumerate(fb):
        c = tuple(int(255 * x) for x in colorsys.hsv_to_rgb((m * 0.137) % 1, 0.85, 1.0))
        for line in mus['lines']:
            for sgn in (1, -1):
                pts = [(280 + sgn * p[0] * 280, p[1] * 720) for p in line]
                if len(pts) > 1: d2.line(pts, fill=c, width=1)
        if mus['lines']:
            p = mus['lines'][len(mus['lines']) // 2][len(mus['lines'][0]) // 2]
    leg = Image.new('RGB', (900, 740), (40, 40, 40)); leg.paste(base, (10, 10)); dl = ImageDraw.Draw(leg)
    for m, mus in enumerate(fb):
        c = tuple(int(255 * x) for x in colorsys.hsv_to_rgb((m * 0.137) % 1, 0.85, 1.0))
        dl.rectangle([590, 20 + m * 22, 606, 34 + m * 22], fill=c); dl.text((614, 21 + m * 22), mus['name'], fill=(230, 230, 230))
    leg.save(sys.argv[5])
