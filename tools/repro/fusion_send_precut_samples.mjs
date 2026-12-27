// Sample Send payloads for tools/repro/fusion_send_precut_check.py (Fred 2026-12-26: "better to cut before"). For each
// case it writes TWO real Send payloads -- `<case>.old.json` (main's Send: the uncut STEPs, no flag; the add-in cuts) and
// `<case>.precut.json` (this branch's Send: main/export-flow.js fusionSendParts, the STEPs cut to the frame and the frame
// payload's bodiesPreCut) -- plus `foreign.step` (a body Fred imported himself: a 5 x 7 in solid overlapping every case's
// panel and its trim region; the check proves no Send path cuts it) and manifest.json.
//   node tools/repro/fusion_send_precut_samples.mjs <outDir> [--cases=a,b] [--owner-grid=369x551]
// The page modules need a DOM: happy-dom's Window supplies one (no browser). Clean + Stamped, both with a surface, as the
// app's Fusion Send (defaultExportOptions with Thicken on and a stamp).
import { Window } from 'happy-dom';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const win = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'CustomEvent',
  'Event', 'DOMParser', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Image', 'HTMLCanvasElement',
  'XMLSerializer', 'MutationObserver', 'ResizeObserver', 'matchMedia', 'location', 'SVGElement', 'KeyboardEvent', 'MouseEvent',
  'PointerEvent', 'innerWidth', 'innerHeight', 'HTMLInputElement', 'HTMLSelectElement', 'Blob', 'FileReader', 'IntersectionObserver',
  'devicePixelRatio']) {
  if (!(k in globalThis) || k === 'navigator') Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true });
}
const H = '../../bspline-frame-builder/b-spline-gen/html/';
const { P, DEFAULT } = await import(`${H}core/state.js`);
const { fusionSendParts, fusionStepVariants } = await import(`${H}main/export-flow.js`);
const { frameSendPayload } = await import(`${H}main/frame-panel.js`);
const { generateThickenedStep } = await import(`${H}core/stepWriter.js`);
const { generateHeightmap } = await import(`${H}core/terrain.js`);
const { buildThickenData, fillFloorIn } = await import(`${H}core/engine/build-thicken-data.js`);

const out = process.argv[2];
if (!out) { console.error('usage: node tools/repro/fusion_send_precut_samples.mjs <outDir> [--cases=a,b] [--owner-grid=369x551]'); process.exit(2); }
const opt = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const [OWNER_NX, OWNER_NZ] = (opt('owner-grid') || '369x551').split('x').map(Number);
mkdirSync(out, { recursive: true });

// [id, template, board W x H, grid nx x nz, frame record extras, board params]
const CASES = [
  // the owner's case (shop PC, 2026-12-26): template_5, 4 x 6, stamp grid 369 x 551, Shell back, Clean + Stamped
  ['owner-t5-shell-4x6', 'template_5', [4, 6], [OWNER_NX, OWNER_NZ], {}, { backMode: 'shell', thickenDir: 'down' }],
  ['t5-shell-4x6-small', 'template_5', [4, 6], [81, 121], {}, { backMode: 'shell', thickenDir: 'down' }],
  ['t1-lip-window-4x6', 'template_1', [4, 6], [81, 121],
    { panelLip: 0.0625, insetWindow: { enabled: true, cx: 0, cy: 0.2, w: 1.8, h: 2.2 } }, { backMode: 'shell', thickenDir: 'down' }],
  ['t20-flat-barsoff-4x6', 'template_20', [4, 6], [81, 121], { bars: false }, { backMode: 'flat', thickenDir: 'down' }],
  ['t14-up-4x6', 'template_14', [4, 6], [81, 121], {}, { backMode: 'shell', thickenDir: 'up' }],
];
const pick = opt('cases') ? new Set(opt('cases').split(',')) : null;
const OPTIONS = { clean: true, cleanSurf: true, stamped: true, stampedSurf: true, includeSVG: false, isVisible: true };
const STAMP = { enabled: false, layers: [], dpi: 96, decal: null, bricks: null, brickOutlines: null };

function board([W, Ht], [NX, NZ], extra) {
  const p = { ...DEFAULT, widthIn: W, heightIn: Ht, carveZ: 0.9, seed: 41118, scale: 3.7, noiseType: 'simplex', symmetry: 'x',
    edgeMargin: 0, terrainFit: 'fill', thickenEnabled: true, thickness: 0.25, ...extra };
  const { heights: clean } = generateHeightmap({ ...p, nx: NX, nz: NZ, terrainFloorIn: fillFloorIn(p) });
  const stamped = Float32Array.from(clean);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {   // a 0.12 in stamp crossing the middle (the Stamped body)
    const x = -W / 2 + (i * W) / (NX - 1), y = -Ht / 2 + (j * Ht) / (NZ - 1);
    if (Math.hypot(x - 0.2, y + 0.7) < 1.1) stamped[j * NX + i] -= 0.12;
  }
  const offsetPts = buildThickenData(stamped, NX, NZ, p, {}).data.offsetPts;
  return { p, clean, stamped, offsetPts };
}

const manifest = { cases: [], foreign: 'foreign.step' };
for (const [id, templateId, wh, grid, frameExtra, boardExtra] of CASES) {
  if (pick && !pick.has(id)) continue;
  const t0 = Date.now();
  const { p, clean, stamped, offsetPts } = board(wh, grid, boardExtra);
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, p, { exportOrientation: 'z-up', frame: { templateId, ...frameExtra } });
  const shared = { widthIn: wh[0], heightIn: wh[1], carveZ: P.carveZ, nx: grid[0], nz: grid[1], orientation: 'z-up', options: OPTIONS };
  const args = { shared, heights: stamped, offsetPts, unstamped: clean, options: OPTIONS };
  const runs = {
    old: { frame: frameSendPayload(), stepVariants: fusionStepVariants(args) },   // main's Send: uncut, no flag
    precut: fusionSendParts({ ...args, isAppend: false }),                         // this branch's Send
  };
  const entry = { id, templateId, board: wh, grid, frame: frameExtra, params: boardExtra, files: {} };
  for (const [path, { frame, stepVariants }] of Object.entries(runs)) {
    const payload = { params: { ...P }, stepVariants, filename: `B-Spline-${id}.step`, isPreview: false, isAppend: false, frame,
      isVisible: true, stamp: STAMP };
    const file = `${id}.${path}.json`;
    const text = JSON.stringify(payload);
    writeFileSync(join(out, file), text);
    entry.files[path] = { file, bytes: text.length, bodiesPreCut: !!(frame && frame.bodiesPreCut),
      stepBytes: stepVariants.map((v) => [v.name, v.stepText.length]) };
  }
  entry.genMs = Date.now() - t0;
  manifest.cases.push(entry);
  console.log(JSON.stringify(entry));
}

// Fred's own imported body: a 5 x 7 in solid (a gentle 0.6..0.9 in top over a 0.25 in Thicken), centred on every board --
// it overlaps each panel, its trim region and its window, so an automated cut would reach it
{
  const W = 5, Ht = 7, NX = 26, NZ = 36;
  const top = new Float32Array(NX * NZ), bot = new Float32Array(NX * NZ * 3);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = -W / 2 + (i * W) / (NX - 1), y = -Ht / 2 + (j * Ht) / (NZ - 1), k = j * NX + i;
    top[k] = 0.75 + 0.15 * Math.sin(x) * Math.cos(y);
    bot.set([x, y, top[k] - 0.25], k * 3);
  }
  writeFileSync(join(out, 'foreign.step'), generateThickenedStep(top, bot, { widthIn: W, heightIn: Ht, nx: NX, nz: NZ, name: 'Foreign',
    options: { clean: true } }, top));
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`wrote ${manifest.cases.length} case(s) (old + precut payloads), foreign.step and manifest.json to ${out}`);
process.exit(0);
