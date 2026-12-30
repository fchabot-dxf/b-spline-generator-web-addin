"""Top halves of the seven all-around boards' 2D shots, 4 per row, at the framing of the coordinator's top-halves view
(each 2D shot's top 585 px, scaled to 644 px wide, its tile id above). Also one crop of arch_banded_all alone, the same
framing, for Fred to compare with his marked image.  Usage: python arch_all_around_top_halves.py <shot dir> [<previous round dir>]
(with a previous round's dir: compare_arch_banded_all.png, its banded crop beside this one's)"""
import os, sys
from PIL import Image, ImageDraw, ImageFont

d = sys.argv[1]
ids = ['arch', 'arch_head', 'arch_alt', 'arch_gauged', 'arch_banded', 'arch_stepped', 'arch_bead']
CW, CROP, LAB = 644, 585, 20
try:
    font = ImageFont.truetype('arial.ttf', 12)
except Exception:
    font = ImageFont.load_default()

def cell(i):
    im = Image.open(os.path.join(d, f'9x12_{i}_all_edge-on_2d.png')).convert('RGB')
    im = im.crop((0, 0, im.width, CROP))
    im = im.resize((CW, round(CROP * CW / im.width)), Image.LANCZOS)
    out = Image.new('RGB', (CW, im.height + LAB), 'white')
    out.paste(im, (0, LAB))
    ImageDraw.Draw(out).text((4, 4), f'{i}_all', fill='black', font=font)
    return out

cells = [cell(i) for i in ids]
ch = cells[0].height
sheet = Image.new('RGB', (CW * 4, ch * 2), 'white')
for k, c in enumerate(cells):
    sheet.paste(c, ((k % 4) * CW, (k // 4) * ch))
sheet.save(os.path.join(d, 'top-halves.png'))
cells[ids.index('arch_banded')].save(os.path.join(d, 'top-half_arch_banded_all.png'))
print(sheet.size, cells[0].size)
# the 3D top halves (arch_all_around_shots.mjs TOP3D=1: <tag>_3d_top.png), the same grid, each scaled to the cell width
if all(os.path.exists(os.path.join(d, f'9x12_{i}_all_edge-on_3d_top.png')) for i in ids):
    def cell3(i):
        im = Image.open(os.path.join(d, f'9x12_{i}_all_edge-on_3d_top.png')).convert('RGB')
        im = im.resize((CW, round(im.height * CW / im.width)), Image.LANCZOS)
        out = Image.new('RGB', (CW, im.height + LAB), 'white')
        out.paste(im, (0, LAB))
        ImageDraw.Draw(out).text((4, 4), f'{i}_all (3D)', fill='black', font=font)
        return out
    c3 = [cell3(i) for i in ids]
    h3 = c3[0].height
    s3 = Image.new('RGB', (CW * 4, h3 * 2), 'white')
    for k, c in enumerate(c3):
        s3.paste(c, ((k % 4) * CW, (k // 4) * h3))
    s3.save(os.path.join(d, 'top-halves-3d.png'))
    print('3d', s3.size)
# the previous round's banded crop beside this one's (argv[2]: that round's shot dir, its top-half_arch_banded_all.png)
if len(sys.argv) > 2:
    prev = Image.open(os.path.join(sys.argv[2], 'top-half_arch_banded_all.png')).convert('RGB')
    cur = cells[ids.index('arch_banded')]
    names = [os.path.basename(os.path.normpath(p)).replace('build', 'round ') for p in (sys.argv[2], d)]
    cmp_ = Image.new('RGB', (prev.width + cur.width + 12, max(prev.height, cur.height) + LAB), 'white')
    for k, (im, nm) in enumerate(zip([prev, cur], names)):
        x = k * (prev.width + 12)
        cmp_.paste(im, (x, LAB))
        ImageDraw.Draw(cmp_).text((x + 4, 4), f'arch_banded_all: {nm}', fill='black', font=font)
    cmp_.save(os.path.join(d, 'compare_arch_banded_all.png'))
    print('compare', cmp_.size)
