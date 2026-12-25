# usage: python bladecrop.py layers.json out.png style seed[,seed...]  -> the right shoulder blade, close up (ax 0..1, yb 0..0.62),
# skeleton layer then body layer, per seed; shaded like the sheets, light from the top left
import json, sys, numpy as np
from PIL import Image, ImageDraw
d = json.load(open(sys.argv[1])); outp, style, seeds = sys.argv[2], sys.argv[3], sys.argv[4].split(',')
def light(a, dx, dy):
    gy, gx = np.gradient(a, dy, dx); gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    s = np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1), 0, 1)
    t = (a - a.min()) / max(1e-9, a.max() - a.min()); v = 0.78 * s + 0.22 * t
    return Image.fromarray(np.clip(np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1), 0, 255).astype(np.uint8))
tiles = []
for seed in seeds:
    g = d[f'{style}|{seed}']; W, H = g['W'], g['H']
    for lay, k in (('skeleton', 'R'), ('body', 'Rs')):
        a = np.array(g[k]).reshape(H, W); a = (a - a.min()) / max(1e-9, a.max() - a.min()) * 0.45
        im = light(a, 3.5 / (W - 1), 10.0 / (H - 1))
        h1 = int(0.62 * (H - 1)); im = im.crop((0, 0, W, h1))
        tiles.append((f'seed {seed} {lay}', im.resize((int(W * 3.5 * 0.62 / 0.62 * 1.0 * 0 + 3.5 / 6.2 * 420), 420), Image.LANCZOS)))
w = tiles[0][1].size[0]
sh = Image.new('RGB', (len(tiles) * (w + 10) + 10, 460), (40, 40, 40)); dr = ImageDraw.Draw(sh)
for k, (lab, im) in enumerate(tiles):
    sh.paste(im, (10 + k * (w + 10), 30)); dr.text((10 + k * (w + 10), 10), lab, fill=(230, 230, 230))
sh.save(outp); print(outp, sh.size)
