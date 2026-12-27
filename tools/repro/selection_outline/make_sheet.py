"""Contact sheet for the selection outline: shots.mjs's <tag>_report.json cells, shrunk to <max_w> px wide, laid out by
tools/grid_composite.py (the repo's declared grid compositor) and saved as JPG.
Usage: python make_sheet.py <shot dir> <tag> <max_w> <out.jpg> [crop_h: keep the top crop_h px of each shot]"""
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image

shot_dir, tag, max_w, out = Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]), sys.argv[4]
crop_h = int(sys.argv[5]) if len(sys.argv) > 5 else 0
report = json.loads((shot_dir / f'{tag}_report.json').read_text())
cells_dir = shot_dir / 'cells'
cells_dir.mkdir(exist_ok=True)
for c in report['cells']:
    im = Image.open(shot_dir / c['file']).convert('RGB')
    if crop_h:
        im = im.crop((0, 0, im.width, min(crop_h, im.height)))
    if im.width > max_w:
        im = im.resize((max_w, round(im.height * max_w / im.width)), Image.LANCZOS)
    im.save(cells_dir / c['file'])
sheet_report = cells_dir / f'{tag}_sheet.json'
short = {}
rows = [next((r.replace(k, v) for k, v in short.items() if k in r), r) for r in report['rows']]
sheet_report.write_text(json.dumps({'rows': rows, 'cols': report['cols'], 'cells': report['cells']}))
here = Path(__file__).resolve().parent
subprocess.run([sys.executable, str(here.parents[1] / 'grid_composite.py'), str(sheet_report), str(cells_dir), out], check=True)
