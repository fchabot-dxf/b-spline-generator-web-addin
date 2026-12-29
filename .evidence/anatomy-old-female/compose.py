# Old female A2 evidence sheet: the picked prototype A2 (anatomy-redesign raw/elder2/elderA2_s*) over the build on this
# branch (raw/fix/elder_s*: S-curved collarbones, soft costal arch, shallow lit fold), then seed 4's Amount cells.
from PIL import Image, ImageDraw, ImageFont
import os
P = r'D:/APPS/b-spline-generator-web-addin-wt/anatomy-redesign/.evidence/anatomy-redesign/raw/elder2'
seeds = [1, 2, 4, 5, 8, 9]
rows = [
    ('Prototype A2 bony (picked: seed 4)', [(os.path.join(P, f'elderA2_s{s}.png'), f'seed {s}') for s in seeds]),
    ('BUILT Old female (this branch), Amount 0.6: S collarbones, soft arch, lit fold', [(f'raw/fix/elder_s{s}.png', f'seed {s}') for s in seeds]),
    ('BUILT, seed 4', [('raw/fix/elder_a0.3_s4.png', 'Amount 0.3'), ('raw/fix/elder_s4.png', 'Amount 0.6'), ('raw/fix/elder_a1_s4.png', 'Amount 1'),
        ('raw/fix/elder_a2_s4.png', 'Amount 2'), ('raw/fix/elder_none_s4.png', 'Amount 0.6, not mirrored'), (os.path.join(P, 'elderA2_s4.png'), 'proto A2 seed 4')]),
]
ims = [[(Image.open(f).convert('RGB'), t) for f, t in r] for _, r in rows]
w0, h0 = ims[0][0][0].size
cw = 300; ch = int(cw * h0 / w0); pad, head = 8, 26
W = pad + 6 * (cw + pad); H = len(rows) * (head + ch + 20 + pad) + pad
sheet = Image.new('RGB', (W, H), (245, 245, 245)); d = ImageDraw.Draw(sheet)
try: f = ImageFont.truetype('arial.ttf', 16); fs = ImageFont.truetype('arial.ttf', 13)
except Exception: f = fs = ImageFont.load_default()
y = pad
for (title, _), r in zip(rows, ims):
    d.text((pad, y + 4), title, fill=(20, 20, 20), font=f); y += head
    for k, (im, t) in enumerate(r):
        x = pad + k * (cw + pad); sheet.paste(im.resize((cw, ch)), (x, y)); d.text((x + 4, y + ch + 3), t, fill=(40, 40, 40), font=fs)
    y += ch + 20 + pad
sheet.save('sheet_elder_built_vs_A2.png'); print('saved', sheet.size)
