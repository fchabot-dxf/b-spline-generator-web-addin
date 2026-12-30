import sys, os
from PIL import Image, ImageDraw, ImageFont
d = sys.argv[1]
ids = [('arch','Arch'),('arch_head','Arch head'),('arch_alt','Alternating arch'),('arch_gauged','Gauged arch'),('arch_banded','Banded arch'),('arch_stepped','Stepped arch'),('arch_bead','Bead arch')]
cw, ch = 300, 300
try: font = ImageFont.truetype('arialbd.ttf', 22)
except Exception: font = ImageFont.load_default()
lab = 34
sheet = Image.new('RGB', (cw*3, (ch+lab)*len(ids)), 'white')
dr = ImageDraw.Draw(sheet)
for r,(i,l) in enumerate(ids):
    y = r*(ch+lab)
    dr.text((8, y+6), f'{l} all around  (9x12, Corners Rusticated, Bottom edge On)', fill='black', font=font)
    for c,suf in enumerate(['2d','3d','3d_corner']):
        im = Image.open(os.path.join(d, f'9x12_{i}_all_edge-on_{suf}.png')).convert('RGB')
        im.thumbnail((cw-6, ch-6))
        sheet.paste(im, (c*cw+3+(cw-6-im.width)//2, y+lab+(ch-6-im.height)//2))
sheet.save(os.path.join(d, 'build-sheet.png'))
print(sheet.size)
