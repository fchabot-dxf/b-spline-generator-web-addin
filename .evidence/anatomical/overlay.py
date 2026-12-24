# usage: python overlay.py heights.json spec feats.json seed out.png  -- the shot with each detected part outlined + named
import json, sys, math
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, '.')
d = json.load(open(sys.argv[1])); spec = sys.argv[2]; F = json.load(open(sys.argv[3]))[sys.argv[4]]
# reuse the shading from sheet.py
src = open('sheet.py').read(); ns = {}
exec(src.split('cols = []')[0].split('ins = ')[0] + src[src.index('def shade'):src.index('cols = []')], ns)
r = d['maps'][spec][0]; nx, nz = d['nx'], d['nz']
im = ns['shade'](r['h'], nx, nz, r['carveZ']).convert('RGB').resize((nx * 2, nz * 2))
W, H = im.size; aspect = 7 / 9
dr = ImageDraw.Draw(im)
col = {'pec': (230, 60, 60), 'deltoid': (60, 140, 240), 'abs': (40, 190, 90)}
for p in F['parts']:
    for side in (1, -1):
        cu = 0.5 + side * p['x'] / aspect; cy = (1 - p['y']) * (H - 1)
        cx = cu * (W - 1)
        sx = (W - 1) / aspect
        pts = []
        for k in range(73):
            a = 2 * math.pi * k / 72; c, s = math.cos(a), math.sin(a)
            rx = (p['rR'] if c * side > 0 else p['rL'])
            ry = p['rU'] if s > 0 else p['rD']
            pts.append((cx + c * rx * sx, cy - s * ry * (H - 1)))
        dr.line(pts, fill=col[p['kind']], width=3)
        dr.text((cx - 18, cy - 6), p['kind'], fill=col[p['kind']])
# the axis chain: rows where the bend is strong enough
ax = F['axis']; n = len(ax) - 1
for j, b in enumerate(ax):
    if abs(b) >= 0.004:
        y = (1 - j / n) * (H - 1)
        dr.ellipse((W / 2 - 3, y - 3, W / 2 + 3, y + 3), fill=(240, 200, 40) if b > 0 else (200, 100, 240))
dr.text((8, 8), 'red = pec, blue = deltoid, green = abs; axis dots: yellow = valley (spine groove), violet = ridge (bead chain)', fill=(255, 255, 0))
im.save(sys.argv[5]); print(sys.argv[5])
