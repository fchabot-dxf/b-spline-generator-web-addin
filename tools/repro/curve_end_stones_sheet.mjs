// curve-end-stones (Fred 2026-12-30, "Stones at curve ends"): the template_11 9 x 12 sheet -- three frame presets with Corners =
// Long & short at 1.5, each without | with the curve-end stones, and a zoom of each panel's left side (waist to bottom corner).
// Lays through the app's own path (runMigrations -> frameBandsOf -> brickLayInput -> generateBricks, as the vitest pins do),
// writes <outdir>/preview_t11.html + preview_t11_facts.json and screenshots the page to <outdir>/preview_t11.png (headless).
// Usage: node tools/repro/curve_end_stones_sheet.mjs <outdir>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Window } from 'happy-dom';

const OUT = path.resolve(process.argv[2] || '.evidence/curve-end-stones');
mkdirSync(OUT, { recursive: true });
// app-init.js (runMigrations) reads the DOM at import: a happy-dom window, as the vitest environment gives
const win = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'DOMParser', 'CustomEvent', 'Event',
  'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'matchMedia']) {
  if (k in globalThis && k !== 'navigator') continue;
  Object.defineProperty(globalThis, k, { value: typeof win[k] === 'function' && /^[a-z]/.test(k) ? win[k].bind(win) : win[k], configurable: true, writable: true });
}
const ROOT = new URL('../../', import.meta.url);
const imp = (p) => import(new URL(p, ROOT).href);
const { FRAME_PRESETS } = await imp('bspline-frame-builder/b-spline-gen/html/core/bricks/library.js');
const { runMigrations } = await imp('bspline-frame-builder/b-spline-gen/html/main/app-init.js');
const { pascalLike, layBoard } = await imp('tests/brick-legacy-board-helpers.js');

const W = 9, H = 12, T = 'template_11';
const board = (preset, quoin) => {
  const p = { brickSettings: pascalLike({ frameBandPreset: preset, frameBandPatterns: [], pattern: 'none', reliefIn: 0.125, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    sizeByElement: { wall: 0.75, frame: FRAME_PRESETS[preset].bestSize || 1.25, brush: 0.75 }, frameQuoin: quoin }) };
  runMigrations(p);
  return p.brickSettings;
};
const PRESETS = [['florentine_architrave', 'Florentine architrave'], ['three_band', 'Three band (the old three_band_quoin bands)'], ['dentil_cornice', 'Cornice dentil']];
const area = (P) => Math.abs(P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2);
const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const width = (P) => Math.min(...P.map((a, i) => { const b = P[(i + 1) % P.length], L = Math.hypot(b.x - a.x, b.y - a.y); return L < 1e-6 ? Infinity : Math.max(...P.map((v) => Math.abs(cross(a, b, v)) / L)); }));
const COL = { corner: '#c4762b', chain: '#d9a441', curveEnd: '#3d8fd1', band: '#a9bfb3' };
const col = (b) => (b.curveEnd ? COL.curveEnd : b.quoinChain ? COL.chain : b.quoinPart === 'stone' ? COL.corner : COL.band);
const S = 34, pad = 8, Z = 70, zx0 = 0.05, zy0 = 4.9, zw = 3.0, zh = 7.0;
const svgPolys = (frame, s, ox, oy, sw) => frame.map((b) => `<polygon points="${b.polygon.map((p) => `${(ox + p.x * s).toFixed(1)},${(oy + p.y * s).toFixed(1)}`).join(' ')}" fill="${col(b)}" stroke="#333" stroke-width="${sw}"/>`).join('');

const facts = { panels: [] }, cells = [], zooms = [];
for (const [preset, label] of PRESETS) {
  for (const on of [false, true]) {
    const r = layBoard(board(preset, { type: 'long_short', size: 1.5, ...(on ? { curveEnds: 'on' } : {}) }), { templateId: T, W, H });
    const frame = [...r.frameBricks, ...(r.archBricks || [])];
    const ce = frame.filter((b) => b.curveEnd), arms = new Map();
    for (const b of frame) if (b.quoinChain) { const k = `${b.quoinChain.corner}${b.quoinChain.arm}`; arms.set(k, (arms.get(k) || 0) + 1); }
    const per = [...new Set(arms.values())].sort().join(' or ') || '0';
    facts.panels.push({ preset, on, frameBricks: frame.length, curveEndStones: ce.length, curveEndAreas: ce.map((b) => +area(b.polygon).toFixed(3)), chainArms: Object.fromEntries(arms),
      thinnest: +Math.min(...frame.map((b) => width(b.polygon))).toFixed(3), bandsReduced: r.bandsReduced ? `${r.bandsReduced.kept}/${r.bandsReduced.requested}` : null });
    const note = on ? `${ce.length} curve-end stones; chain stones per arm: ${per}` : `chain stones per arm: ${per}`;
    cells.push(`<div class="cell"><svg width="${W * S + 2 * pad}" height="${H * S + 2 * pad}">${svgPolys(frame, S, pad, pad, 0.8)}</svg><div class="t">${label}</div><div class="s"><b>${on ? 'WITH stones at curve ends' : 'without (today)'}</b> &middot; ${note}</div></div>`);
    zooms.push(`<div class="cell"><svg width="${zw * Z}" height="${zh * Z}" style="border:1px solid #ccc">${svgPolys(frame, Z, -zx0 * Z, -zy0 * Z, 1)}</svg><div class="s">${label.split(' (')[0]}, ${on ? 'with' : 'without'}: left side, zoomed</div></div>`);
  }
}
const key = (c, t) => `<span class="k" style="background:${c}"></span>${t}`;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:14px;font-family:Segoe UI,Arial,sans-serif;background:#fff;width:2040px}
h1{font-size:21px;margin:0 0 4px;font-weight:600}.sub{font-size:15px;color:#444;margin:0 0 12px}.grid{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}
.cell{padding:2px}.t{font-size:15px;font-weight:600;margin-top:2px}.s{font-size:13px;color:#333}.k{display:inline-block;width:13px;height:13px;vertical-align:-2px;border:1px solid #333;margin:0 4px 0 12px}</style></head><body>
<h1>Corners "Stones at curve ends": template_11, 9 x 12, Long &amp; short at 1.5. Each pair: without | with.</h1>
<div class="sub">Colours:${key(COL.corner, 'corner stones')}${key(COL.chain, 'chain stones')}${key(COL.curveEnd, 'curve-end stones (new)')}${key(COL.band, 'band bricks')}.
A curve-end stone sits where a straight side flows into a curve, centred on that join, 0.77 in along the band (1.2 x the arch keystone, as the all-around waist stones), the bands' full depth.
A chain stops a joint before it. Where the straight between it and a corner or chain stone cannot hold a whole brick, it runs on to a joint off that stone (one stone, no strip).</div>
<div class="grid">${cells.join('')}</div><div class="sub" style="margin-top:10px"><b>Zoom:</b> the left side of each panel, from the waist down to the bottom corner.</div><div class="grid">${zooms.join('')}</div></body></html>`;
writeFileSync(path.join(OUT, 'preview_t11.html'), html);
writeFileSync(path.join(OUT, 'preview_t11_facts.json'), JSON.stringify(facts, null, 1));
console.log(JSON.stringify(facts.panels.map((p) => [p.preset, p.on, p.curveEndStones, p.chainArms, p.thinnest])));

// the PNG: headless Chrome's own screenshot of the page (the Chrome this script starts, killed on a hang)
const png = path.join(OUT, 'preview_t11.png');
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--disable-gpu', `--user-data-dir=${path.join(os.tmpdir(), 'curve-end-sheet-chrome')}`,
  '--hide-scrollbars', `--screenshot=${png}`, '--window-size=2070,1170', 'file:///' + path.join(OUT, 'preview_t11.html').replace(/\\/g, '/')], { stdio: 'ignore', windowsHide: true });
const hang = setTimeout(() => { console.log('chrome hung, killing', chrome.pid); chrome.kill(); }, 60000);
chrome.on('exit', (code) => { clearTimeout(hang); console.log('png', png, 'chrome exit', code); process.exit(code ? 1 : 0); });
