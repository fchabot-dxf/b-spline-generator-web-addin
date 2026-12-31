"""Contact sheet for the 4x6 boards.

    python sheet.py                 the 9 new thumbs (claude 96-104, the app's own Save thumbnails from BOARDS_OUT)
                                    next to the 3 reference thumbs in ./ref (79-95 boards Fred liked)
    python sheet.py 96 97 98        only those boards (+ the references)
    python sheet.py --3d [nums]     the reloaded 3D shots instead (the viewport crop of "<name>.png"), no references

Writes <BOARDS_OUT>/contact-sheet.png (or contact-sheet-3d.png). BOARDS_OUT defaults to ./out, as for build.mjs.
"""
import glob, os, re, sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.environ.get('BOARDS_OUT') or os.path.join(HERE, 'out'))
args = [a for a in sys.argv[1:] if not a.startswith('--')]
three_d = '--3d' in sys.argv
nums = [int(a) for a in args] or list(range(96, 105))

def find(num, suffix):
    hits = [f for f in glob.glob(os.path.join(OUT, f'claude {num} 4x6 *{suffix}'))
            if re.match(rf'^claude {num} 4x6 [^.]+{re.escape(suffix)}$', os.path.basename(f))]
    return hits[0] if hits else None

try:
    font = ImageFont.truetype('arial.ttf', 18)
except Exception:
    font = ImageFont.load_default()

tiles = []  # (label, image or None)
if three_d:
    CROP = (270, 40, 1400, 900)  # the 3D viewport (no sidebar)
    for n in nums:
        f = find(n, '.png')
        tiles.append((os.path.basename(f)[:-4] if f else f'claude {n}: missing', Image.open(f).convert('RGB').crop(CROP) if f else None))
    cw, ch, cols = 560, 426, 3
else:
    for n in nums:
        f = find(n, '-thumb.jpg')
        tiles.append((os.path.basename(f)[:-10] if f else f'claude {n}: missing', Image.open(f).convert('RGB') if f else None))
    for f in sorted(glob.glob(os.path.join(HERE, 'ref', '*-thumb.jpg'))):
        tiles.append(('REF ' + os.path.basename(f)[:-10], Image.open(f).convert('RGB')))
    cw, ch, cols = 512, 384, 4  # the thumbs are 256 x 192: shown at 2x

rows = (len(tiles) + cols - 1) // cols
sheet = Image.new('RGB', (cols * cw, rows * (ch + 30)), 'white')
d = ImageDraw.Draw(sheet)
for i, (label, im) in enumerate(tiles):
    x, y = (i % cols) * cw, (i // cols) * (ch + 30)
    if im is not None:
        sheet.paste(im.resize((cw, ch), Image.LANCZOS), (x, y + 30))
    d.text((x + 8, y + 5), label, fill='black', font=font)
out = os.path.join(OUT, 'contact-sheet-3d.png' if three_d else 'contact-sheet.png')
sheet.save(out)
print(out, len(tiles))
