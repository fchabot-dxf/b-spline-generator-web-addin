# usage: python eldersizes.py in.json out.png  -> one row: the Old female body (a mirrored board: the right side's draws), its size
import json, sys, numpy as np
from PIL import Image, ImageDraw
d = json.load(open(sys.argv[1]))
def light(a, dx, dy):
    gy, gx = np.gradient(a, dy, dx); gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    s = np.clip((-gx * lx + gy * ly + lz) / np.sqrt(gx * gx + gy * gy + 1), 0, 1)
    t = (a - a.min()) / max(1e-9, a.max() - a.min()); v = 0.78 * s + 0.22 * t
    return Image.fromarray(np.clip(np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1), 0, 255).astype(np.uint8))
tiles = []
for seed, g in d.items():
    W, H = g['W'], g['H']; r = np.array(g['Rs']).reshape(H, W)
    a = np.concatenate([r[:, :0:-1], r], 1); a = (a - a.min()) / max(1e-9, a.max() - a.min()) * 0.45
    im = light(a, 7.0 / (a.shape[1] - 1), 10.0 / (H - 1)).crop((0, 0, 2 * W - 1, int(0.75 * H)))
    tiles.append((f"seed {seed}  breast size {g['size']:.2f}  (range 0.80..1.20)", im.resize((220, int(220 * im.size[1] / im.size[0])), Image.LANCZOS)))
w, h = tiles[0][1].size
sh = Image.new('RGB', (len(tiles) * (w + 10) + 10, h + 60), (40, 40, 40)); dr = ImageDraw.Draw(sh)
dr.text((10, 6), 'Old female: breast size per seed (ELDER_VARY.breast, a per-seed draw; body layer, mirrored board)', fill=(230, 230, 230))
for k, (lab, im) in enumerate(tiles):
    sh.paste(im, (10 + k * (w + 10), 44)); dr.text((10 + k * (w + 10), 26), lab.replace('  (range 0.80..1.20)', ''), fill=(230, 230, 230))
sh.save(sys.argv[2]); print(sys.argv[2], sh.size)
