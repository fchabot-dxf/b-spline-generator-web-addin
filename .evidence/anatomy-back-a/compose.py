# Back A evidence sheet: the picked prototype (anatomy-redesign raw/full/backA_s*) over the build on this branch (raw/back_s*),
# then the build's Amount / slider cells. Run: python compose.py
from PIL import Image, ImageDraw, ImageFont
import os
P = r'D:/APPS/b-spline-generator-web-addin-wt/anatomy-redesign/.evidence/anatomy-redesign/raw/full'
seeds = [1, 2, 4, 5, 8, 9]
rows = [
    ('Prototype Back A (picked)', [(os.path.join(P, f'backA_s{s}.png'), f'seed {s}') for s in seeds]),
    ('BUILT Back (this branch), Amount 0.6', [(f'raw/back_s{s}.png', f'seed {s}') for s in seeds]),
    ('BUILT, seed 1: Amount / sliders / Gaunt', [('raw/back_a0.3_s1.png', 'Amount 0.3'), ('raw/back_a1_s1.png', 'Amount 1'), ('raw/back_a2_s1.png', 'Amount 2'),
        ('raw/back_ribangle-20_s1.png', 'Rib Angle -20'), ('raw/back_spine3_s1.png', 'Spine 3'), ('raw/gaunt_s1.png', 'Gaunt (untouched)')]),
]
def crop(im):
    w, h = im.size  # the board sits in the middle of the canvas: keep its box
    return im
ims = [[(crop(Image.open(f).convert('RGB')), t) for f, t in r] for _, r in rows]
cw, ch = 300, int(300 * ims[0][0][0].size[1] / ims[0][0][0].size[0])
pad, head = 8, 26
W = pad + 6 * (cw + pad); H = sum(head + ch + 20 + pad for _ in rows) + pad
sheet = Image.new('RGB', (W, H), (245, 245, 245)); d = ImageDraw.Draw(sheet)
try: f = ImageFont.truetype('arial.ttf', 16); fs = ImageFont.truetype('arial.ttf', 13)
except Exception: f = fs = ImageFont.load_default()
y = pad
for (title, _), r in zip(rows, ims):
    d.text((pad, y + 4), title, fill=(20, 20, 20), font=f); y += head
    for k, (im, t) in enumerate(r):
        x = pad + k * (cw + pad)
        sheet.paste(im.resize((cw, ch)), (x, y)); d.text((x + 4, y + ch + 3), t, fill=(40, 40, 40), font=fs)
    y += ch + 20 + pad
sheet.save('sheet_back_built_vs_proto.png'); print('saved', sheet.size)
