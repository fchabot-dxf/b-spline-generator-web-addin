# usage: python sheet.py in1.json[,in2.json...] out.png [scale] [ids]
import json, sys, numpy as np
from PIL import Image, ImageDraw, ImageFont
ins = sys.argv[1].split(','); outp = sys.argv[2]
sc = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
ids = sys.argv[4].split(',') if len(sys.argv) > 4 else None
def shade(h, nx, nz, carveZ):
    a = np.array(h, dtype=np.float64).reshape(nz, nx)[::-1]  # row j=0 is the board bottom
    px = 7.0 / (nx - 1)  # inches per sample
    gy, gx = np.gradient(a, px)
    gy = -gy
    az, alt = np.radians(315), np.radians(40)
    lx, ly, lz = np.cos(alt) * np.cos(az), np.cos(alt) * np.sin(az), np.sin(alt)
    n = np.sqrt(gx * gx + gy * gy + 1)
    s = (-gx * lx + gy * ly + lz) / n
    s = np.clip(s, 0, 1)
    t = (a - a.min()) / max(1e-9, a.max() - a.min())
    v = 0.78 * s + 0.22 * t
    rgb = np.stack([v * 235 + 10, v * 215 + 15, v * 185 + 20], -1)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
cols = []
for f in ins:
    d = json.load(open(f))
    for mid, runs in d['maps'].items():
        if ids and mid not in ids: continue
        for r in runs:
            lab = mid
            if mid.count('@') in (2, 3) and not mid.split('@')[1].isalpha() and (mid.count('@') == 2 or '=' in mid):
                parts_ = mid.split('@'); i_ = parts_[0]
                nm = 'Plain Smooth Hills' if i_ == 'simplex' else f"{i_.replace('anat-', '').title()}  anatomy {parts_[1]}"
                if len(parts_) > 3: nm += ' ' + parts_[3]
                cols.append((f"{mid} seed {r['seed']} |{nm}  s{r['seed']} {r['ms']:.0f}ms", shade(r['h'], d['nx'], d['nz'], r['carveZ'])))
                continue
            if mid.count('@') >= 3:
                parts_ = mid.split('@'); i_, h_, t_, f_ = parts_[:4]
                T_ = {'simplex': 'Smooth Hills', 'hetero': 'Fibrous Grain', 'sculptural': 'Ridged Armor', 'sandstone': 'Sandstone', 'silk': 'Silk'}
                lab = f"{i_.replace('anat-', '').title()} + {T_.get(t_, t_)}  H{h_} " + (f"terrain {parts_[4]}" if len(parts_) > 4 else f"follow {'ON' if f_ == '1' else 'OFF'}")
                cols.append((f"{mid} seed {r['seed']} |{lab}  s{r['seed']} {r['ms']:.0f}ms", shade(r['h'], d['nx'], d['nz'], r['carveZ'])))
                continue
            cols.append((f"{mid}  sym={d['sym']}  seed {r['seed']}  {r['ms']:.0f}ms", shade(r['h'], d['nx'], d['nz'], r['carveZ'])))
if ids:
    seeds = []
    for c in cols:
        sd = c[0].split('seed ')[1].split()[0]
        if sd not in seeds: seeds.append(sd)
    if all(c[0].split()[0].count('@') == 5 or '|' in c[0] and c[0].split()[0].count('@') in (2, 3) for c in cols):  # the seed is in the spec: keep the given order
        cols.sort(key=lambda c: ids.index(c[0].split()[0]))
    else:
        cols.sort(key=lambda c: (seeds.index(c[0].split('seed ')[1].split()[0]), ids.index(c[0].split()[0])))
w, h = cols[0][1].size
w2, h2 = int(w * sc), int(h * sc)
per_row = int(sys.argv[5]) if len(sys.argv) > 5 else 4
rows = (len(cols) + per_row - 1) // per_row
sheet = Image.new('RGB', (per_row * (w2 + 10) + 10, rows * (h2 + 30) + 10), (40, 40, 40))
dr = ImageDraw.Draw(sheet)
for k, (lab, im) in enumerate(cols):
    x = 10 + (k % per_row) * (w2 + 10); y = 10 + (k // per_row) * (h2 + 30)
    sheet.paste(im.resize((w2, h2), Image.LANCZOS), (x, y + 20))
    dr.text((x, y + 4), lab.split('|')[-1], fill=(230, 230, 230))
sheet.save(outp)
print(outp, sheet.size)
