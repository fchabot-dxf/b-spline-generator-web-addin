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
pt = captioned(op(B, 'mock_b_phone_frame.png'), 'Board > Wood frame', 'tiles = the frame-template icons')
px = captioned(op(B, 'mock_b_phone_texture.png'), 'Texture > Terrain Texture', 'tiles = the filters, one relative knob')
row([pt, px], 'Main app: Easy layout B, phone 390x844 (categories, panel chips, bottom sheet)').save(os.path.join(OUT, 'B_phone.png'))
captioned(op(B, 'mock_b_desktop.png'), 'Main app: Easy layout B, desktop 1280x800', 'big preview; category tabs, panel chips and the open panel on the right').save(os.path.join(OUT, 'B_desktop.png'))
print('ok')

# the merged SCULPT panel (tools/repro/easy_mode_mock_sculpt.mjs) and the brush-ring mock (build_mock_ring.py), when present
S = os.path.join(os.path.dirname(A), 's')
if os.path.exists(os.path.join(S, 'S_phone_today.png')):
    for tag, label in (('phone', 'phone 390 px'), ('desktop', 'desktop sidebar column')):
        t = captioned(op(S, f'S_{tag}_today.png'), 'Today: two panels', 'Sculpt Top (Surface) ... Sculpt Bottom (Features)')
        m1 = captioned(op(S, f'S_{tag}_merged_top.png'), 'Merged: face Top', 'the back follows the top')
        m2 = captioned(op(S, f'S_{tag}_merged_bot.png'), 'Merged: face Back only', 'the underside only')
        row([t, m1, m2], f'Main app: one SCULPT panel (in Shape), {label}: today vs merged').save(os.path.join(OUT, f'S_{tag}_sculpt.png'))
if os.path.exists(os.path.join(B, 'mock_ring.png')):
    captioned(op(B, 'mock_ring.png'), 'Main app: 3D view, the brush ring shows the face it will paint (colour + the face icon)',
              'declared hues sculpt-top 320 / sculpt-bot 295 (too close: see the doc); the Top / Back switch wears the same colours and icons').save(os.path.join(OUT, 'S_ring.png'))
print('ok sculpt')
