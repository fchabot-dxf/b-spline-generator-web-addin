"""composite.py -- lays the easy-mode mock shots side by side with captions (PIL). DISPLAY ONLY.
    python docs/design/easy-mode-mock/composite.py <dir with A_*.png> <dir with mock_b_*.png> <ref dir> <out dir>
"""
import sys, os
from PIL import Image, ImageDraw, ImageFont
A, B, REF, OUT = sys.argv[1:5]
os.makedirs(OUT, exist_ok=True)
F = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 15)
FB = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 17)

def captioned(img, cap, sub=''):
    h = 50 if sub else 30
    out = Image.new('RGB', (img.width, img.height + h), 'white')
    d = ImageDraw.Draw(out)
    d.text((8, 5), cap, fill='#1c1c1e', font=FB)
    if sub: d.text((8, 27), sub, fill='#6e6e73', font=F)
    out.paste(img, (0, h))
    return out

def row(imgs, title, gap=16):
    w = sum(i.width for i in imgs) + gap * (len(imgs) + 1)
    h = max(i.height for i in imgs) + 52
    out = Image.new('RGB', (w, h), '#e5e5ea')
    d = ImageDraw.Draw(out)
    d.text((gap, 12), title, fill='#1c1c1e', font=FB)
    x = gap
    for i in imgs:
        out.paste(i, (x, 44)); x += i.width + gap
    return out

op = lambda *p: Image.open(os.path.join(*p)).convert('RGB')
PANEL = {'panel-skeleton': ('Terrain Shape', 15, 6), 'panel-filter': ('Terrain Texture', 10, 5), 'panel-plant': ('Plant (Maple)', 13, 3)}
for key, (name, today, easy) in PANEL.items():
    t = captioned(op(A, f'A_phone_{key}_today.png'), f'Today: {today} settings')
    e = captioned(op(A, f'A_phone_{key}_easy.png'), f'Easy: {easy} shown, the rest hidden')
    slug = name.split(' (')[0].lower().replace(' ', '-')
    row([t, e], f'Main app: {name}, phone 390 px, today vs Easy (layout A)').save(os.path.join(OUT, f'A_phone_{slug}.png'))
strips = []
for key, (name, today, easy) in PANEL.items():
    strips.append(captioned(op(A, f'A_desktop_{key}_today.png'), f'{name.split(" (")[0]}', f'today: {today}'))
    strips.append(captioned(op(A, f'A_desktop_{key}_easy.png'), f'{name.split(" (")[0]}', f'Easy: {easy}'))
row(strips, 'Main app: desktop 1280 px sidebar column, today vs Easy for the three panels (layout A)', gap=12).save(os.path.join(OUT, 'A_desktop_three-panels.png'))
captioned(op(A, 'A_phone_window_easy.png'), 'Main app: Easy (layout A), phone 390x844', 'Easy | Full switch above Generate; Terrain Shape simplified').save(os.path.join(OUT, 'A_phone_window.png'))
captioned(op(A, 'A_desktop_window_easy.png'), 'Main app: Easy (layout A), desktop 1280x800', 'same sidebar, the advanced tier hidden, a relative Smoothness knob mid-drag').save(os.path.join(OUT, 'A_desktop_window.png'))
captioned(op(REF, 'today_phone-390x844_first-look.png'), 'Main app: today, phone 390x844').save(os.path.join(OUT, 'today_phone.png'))
captioned(op(REF, 'today_desktop-1280x800_first-look.png'), 'Main app: today, desktop 1280x800').save(os.path.join(OUT, 'today_desktop.png'))
pt = captioned(op(B, 'mock_b_phone_frame.png'), 'Step 2: Frame', 'tiles = frame-template icons')
px = captioned(op(B, 'mock_b_phone_texture.png'), 'Step 3: Texture', 'tiles = the filters, one relative knob')
row([pt, px], 'Main app: Easy layout B (a distinct simplified view), phone 390x844, bottom sheet').save(os.path.join(OUT, 'B_phone.png'))
captioned(op(B, 'mock_b_desktop.png'), 'Main app: Easy layout B, desktop 1280x800', 'big preview, steps as cards on the right, one primary action').save(os.path.join(OUT, 'B_desktop.png'))
print('ok')
