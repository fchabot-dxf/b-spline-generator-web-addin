"""All-around brick frames (Fred 2026-12-29): the comparison sheet from tools/repro/arch_all_around_shots.mjs's shots.

    python tools/repro/arch_all_around_sheet.py <shot dir> <out.png> [board]

One block per arch: its 2D row, its 3D row, then a 3D close-up of the bottom-left corner; columns = Bottom edge On (today | all around), Bottom edge Off (today |
all around). Every cell scaled to one width.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SHOTS, OUT = Path(sys.argv[1]), sys.argv[2]
BOARD = sys.argv[3] if len(sys.argv) > 3 else '9x12'
ARCHES = [('arch', 'Arch (Keystone)'), ('arch_head', 'C Arch head'), ('arch_alt', 'E Alternating'), ('arch_gauged', 'F Gauged'),
          ('arch_banded', 'G Banded'), ('arch_stepped', 'H Stepped'), ('arch_bead', 'Bead arch')]
COLS = [('', 'on', 'Today, edge On'), ('_all', 'on', 'ALL AROUND, edge On'), ('', 'off', 'Today, edge Off'), ('_all', 'off', 'ALL AROUND, edge Off')]
CW, LABEL_W, HEAD_H, GAP, M = 330, 150, 46, 10, 16
F = ImageFont.load_default(size=17)
FB = ImageFont.load_default(size=20)
FS = ImageFont.load_default(size=13)
facts = json.loads((SHOTS / 'facts.json').read_text()).get('facts', {})


def cell(entry, edge, view):
    p = SHOTS / f'{BOARD}_{entry}_edge-{edge}_{view}.png'
    if not p.exists():
        return None
    im = Image.open(p).convert('RGB')
    return im.resize((CW, round(im.height * CW / im.width)), Image.LANCZOS)


blocks = []
for aid, label in ARCHES:
    rows = []
    for view in ('2d', '3d', '3d_corner'):
        ims = [cell(aid + suf, edge, view) for suf, edge, _ in COLS]
        h = max((im.height for im in ims if im), default=60)
        rows.append((view, ims, h))
    blocks.append((aid, label, rows))

W = M * 2 + LABEL_W + len(COLS) * (CW + GAP)
H = M * 2 + HEAD_H + sum(sum(h + GAP for _, _, h in rows) + 24 for _, _, rows in blocks) + 40
sheet = Image.new('RGB', (W, H), 'white')
d = ImageDraw.Draw(sheet)
d.text((M, M), f'All-around brick frames -- mock, real app at 390 px, template_2 {BOARD}, 1 in bricks, Corners = Rusticated', fill='black', font=FB)
for ci, (_, _, t) in enumerate(COLS):
    x = M + LABEL_W + ci * (CW + GAP)
    d.rectangle([x, M + 26, x + CW, M + HEAD_H - 2], fill='#dbeafe' if 'ALL' in t else '#eeeeee')
    d.text((x + CW / 2, M + 26 + (HEAD_H - 28) / 2), t, fill='black', font=F, anchor='mm')
y = M + HEAD_H + 6
for aid, label, rows in blocks:
    d.line([M, y, W - M, y], fill='#888888', width=2)
    y += 8
    top = y
    for view, ims, h in rows:
        for ci, im in enumerate(ims):
            x = M + LABEL_W + ci * (CW + GAP)
            if im:
                sheet.paste(im, (x, y))
                d.rectangle([x, y, x + CW - 1, y + im.height - 1], outline='#bbbbbb')
            else:
                d.rectangle([x, y, x + CW, y + h], outline='red')
                d.text((x + 8, y + 8), 'not laid', fill='red', font=F)
        d.text((M + LABEL_W - 10, y + h / 2), {'2d': '2D', '3d': '3D', '3d_corner': '3D corner'}[view], fill='#555555', font=F, anchor='rm')
        y += h + GAP
    d.text((M, top + 4), label, fill='black', font=FB)
    for ci, (suf, edge, _) in enumerate(COLS):
        f = facts.get(f'{BOARD}_{aid}{suf}_edge-{edge}', {})
        note = f.get('note') or ''
        if note:
            d.text((M + LABEL_W + ci * (CW + GAP) + 4, y - GAP - 16), note[:48], fill='#b00020', font=FS)
    y += 16
sheet = sheet.crop((0, 0, W, y + M))
sheet.save(OUT)
print(f'wrote {OUT} {sheet.size}')
