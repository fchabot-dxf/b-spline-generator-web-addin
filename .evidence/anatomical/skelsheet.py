# usage: python skelsheet.py out.png key 'file.json|seed|label' ...  key = R (mirrored right side) | RL (left = side 1) | Rs (skin)
import json, sys, numpy as np
from PIL import Image, ImageDraw
outp, key = sys.argv[1], sys.argv[2]
def light(a, dx, dy):
    gy, gx = np.gradient(a, dy, dx); gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    s = np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1), 0, 1)
    t = (a - a.min()) / max(1e-9, a.max() - a.min()); v = 0.78 * s + 0.22 * t
    return Image.fromarray(np.clip(np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1), 0, 255).astype(np.uint8))
cols = []; cache = {}
for arg in sys.argv[3:]:
    f, seed, lab = arg.split('|')
    if f not in cache: cache[f] = json.load(open(f))
    d = cache[f][seed]; W, H = d['W'], d['H']
    src = 'Rs' if key == 'Rs' else 'R'
    r = np.array(d[src]).reshape(H, W)
    l = np.array(d['L']).reshape(H, W) if key == 'RL' else r
    a = np.concatenate([l[:, :0:-1], r], 1)
    a = (a - a.min()) / max(1e-9, a.max() - a.min()) * 0.45
    cols.append((lab, light(a, 7.0 / (a.shape[1] - 1), 9.0 / (H - 1)).resize((280, 360), Image.LANCZOS)))
sh = Image.new('RGB', (len(cols) * 290 + 10, 400), (40, 40, 40)); dr = ImageDraw.Draw(sh)
for k, (lab, im) in enumerate(cols):
    sh.paste(im, (10 + k * 290, 30)); dr.text((10 + k * 290, 10), lab, fill=(230, 230, 230))
sh.save(outp); print(outp, sh.size)
