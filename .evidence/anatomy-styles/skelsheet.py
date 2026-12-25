# usage: python skelsheet.py in.json out.png seeds  -> rows = seed, columns = Gaunt / Back / Old female, skeleton then skin
import json, sys, numpy as np
from PIL import Image, ImageDraw
d = json.load(open(sys.argv[1])); outp = sys.argv[2]; seeds = sys.argv[3].split(',')
def light(a, dx, dy):
    gy, gx = np.gradient(a, dy, dx); gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    s = np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1), 0, 1)
    t = (a - a.min()) / max(1e-9, a.max() - a.min()); v = 0.78 * s + 0.22 * t
    return Image.fromarray(np.clip(np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1), 0, 255).astype(np.uint8))
def img(g, kR, kL):
    W, H = g['W'], g['H']
    r = np.array(g[kR]).reshape(H, W); l = np.array(g[kL]).reshape(H, W)
    a = np.concatenate([l[:, :0:-1], r], 1)
    a = (a - a.min()) / max(1e-9, a.max() - a.min()) * 0.45
    return light(a, 7.0 / (a.shape[1] - 1), 10.0 / (H - 1)).resize((231, 330), Image.LANCZOS)
names = {'gaunt': 'Gaunt (approved)', 'back': 'Back', 'elder': 'Old female'}
cols = [(f'{names[s]} {lay}', s, kR, kL) for s in names for lay, kR, kL in (('skeleton', 'R', 'L'), ('body', 'Rs', 'Ls'))]
cw, ch = 241, 360
sh = Image.new('RGB', (len(cols) * cw + 10, len(seeds) * ch + 10), (40, 40, 40)); dr = ImageDraw.Draw(sh)
for r, seed in enumerate(seeds):
    for k, (lab, s, kR, kL) in enumerate(cols):
        x, y = 10 + k * cw, 10 + r * ch
        sh.paste(img(d[f'{s}|{seed}'], kR, kL), (x, y + 20)); dr.text((x, y + 4), f'seed {seed}  {lab}', fill=(230, 230, 230))
sh.save(outp); print(outp, sh.size)
