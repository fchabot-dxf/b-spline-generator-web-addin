// node build.mjs <board> [<board> ...] [--no-reload]
//   <board> = a number (96), a range (96-104), or "new" (= 96-104, the round remade 2026-12-31).
// Builds each 4x6 board in turn, in a fresh headless browser, through the app's own UI: New board, 4 x 6 in by value,
// the recipe's frame / terrain / filter / features; saves it through the app's own Save As into the IN-PAGE fake cloud
// (nothing leaves the machine), then reloads it in a NEW browser and shoots it.
// Writes into BOARDS_OUT (default ./out): "<name>.json" (the saved project), "<name>-thumb.jpg" (the app's own Save
// thumbnail), "<name>.png" (reloaded 3D), "<name>-2d.png", "<name>.top.png" (shaded heightmap), "<name>.report.json".
import { startBrowser, waitApp, settle, click, setValue, WD, STL_CACHE, sleep, writeProbeMarker, dropProbeMarker, waitTurn, stopServer } from './lib.mjs';
import * as L from './lib.mjs';
import { newBoard, frameShapeOnly, terrain, thickness, openEditor, closeEditor, addFeature, uploadSvg, dumpState } from './steps.mjs';
import { saveBoard, reloadCheck, shots } from './finish.mjs';
import { RECIPES } from './recipes.mjs';
import { applyNoise, heightsRange } from './noise.mjs';
import { writeFileSync } from 'node:fs';

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const nums = [];
for (const a of process.argv.slice(2).filter((x) => !x.startsWith('--'))) {
  if (a === 'new') { for (let n = 96; n <= 104; n++) nums.push(n); continue; }
  const m = /^(\d+)-(\d+)$/.exec(a);
  if (m) { for (let n = +m[1]; n <= +m[2]; n++) nums.push(n); continue; }
  nums.push(Number(a));
}
const bad = nums.filter((n) => !RECIPES[n]);
if (!nums.length || bad.length) { console.error('usage: node build.mjs <board|from-to|new> ...   unknown:', bad.join(' ') || '(none given)'); process.exit(2); }

// SMK meshes (recipes 85, 88 only): served from BOARDS_STL_CACHE by Fetch interception
const smk = STL_CACHE ? (u) => `${STL_CACHE}/${u.split('/').pop().split('?')[0]}` : null;

async function buildOne(num) {
  const R = RECIPES[num];
  const name = `claude ${num} 4x6 ${R.title}`;
  const report = { name, num, title: R.title, theme: R.theme, out: WD };
  let b = null;
  try {
    if (R.needsStl && !STL_CACHE) throw new Error(`board ${num} inserts SMK meshes: set BOARDS_STL_CACHE`);
    b = await startBrowser({ smk });
    await b.send('Page.navigate', { url: L.APP });
    await waitApp(b); await settle(b);
    log('booted', L.APP);
    await newBoard(b, { carveZ: R.carveZ ?? 1.5 });
    log('new 4x6');
    report.spacing = [await setValue(b, 'spacing', String(R.spacing ?? '0.03'), 'change'), await b.js(`import('./core/state.js').then((s)=>s.P.spacing)`)];
    await settle(b);
    log('spacing', JSON.stringify(report.spacing));
    report.frame = await frameShapeOnly(b, R.template);
    log('frame', JSON.stringify(report.frame));
    report.terrain = await terrain(b, { shapeFlat: R.shapeFlat, textureFlat: R.textureFlat, surfaceIn: 1 });
    log('terrain [shapeFlat, isolateSkeleton(texture flat), surfaceHeightIn]', JSON.stringify(report.terrain));
    if (R.texture != null) { report.textureStrength = [await setValue(b, 'textureStrength', R.texture), await b.js(`import('./core/state.js').then((s)=>s.P.textureStrength)`)]; await settle(b); log('textureStrength', JSON.stringify(report.textureStrength)); }
    if (R.noise) { report.noise = await applyNoise(b, R.noise); log('noise', JSON.stringify(report.noise.state), 'range', JSON.stringify(await heightsRange(b))); }
    report.thickness = await thickness(b, R.thickness ?? 0.1875);
    log('thickness', report.thickness);
    if (R.board) await R.board(b);
    const ctx = { b, log, WD, name, num, sleep, settle, click, setValue, openEditor, closeEditor, addFeature, uploadSvg, report };
    report.features = await R.build(ctx);
    await closeEditor(b);
    await settle(b, 120000);
    report.range = await heightsRange(b);
    log('final range', JSON.stringify(report.range));
    await dumpState(b, `${WD}/${name}.state.json`);
    const saved = await saveBoard(b, name);
    report.saved = saved;
    log('saved', saved.bytes, 'bytes', JSON.stringify(saved.heights));
    report.buildErrors = b.pageErrors.slice();
    await shots(b, `${WD}/${name}.build`);
  } catch (e) {
    report.error = String(e && e.stack || e);
    log('ERROR', report.error);
    if (b) { try { await b.shot(`${WD}/${name}.error.png`); } catch {} }
  } finally {
    if (b) await b.close();
  }
  if (!report.error && !process.argv.includes('--no-reload')) {
    try { report.reload = await reloadCheck(name, report.saved.heights); log('reload', JSON.stringify({ thin: report.reload.thinBadge, same: report.reload.same, diff: report.reload.diff, errors: report.reload.pageErrors })); }
    catch (e) { report.reloadError = String(e && e.stack || e); log('RELOAD ERROR', report.reloadError); }
  }
  writeFileSync(`${WD}/${name}.report.json`, JSON.stringify(report, null, 1));
  log('done', name, report.error ? 'FAILED' : (report.reload && report.reload.same === false ? 'RELOAD DIFFERS' : 'ok'));
  return !report.error;
}

await waitTurn(log);
writeProbeMarker();
let failed = 0;
try {
  for (const n of nums) { if (!(await buildOne(n))) failed++; }
} finally {
  dropProbeMarker();
  stopServer();
}
log(`${nums.length - failed}/${nums.length} built, outputs in ${WD}`);
process.exit(failed ? 1 : 0);
