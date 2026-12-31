// Frame layer selection outline on a portal board (Fred 2026-12-31, "why is the outline so wrong"): a template with an arch
// top + arcs, the older Soldier + Stretcher preset at 0.6 in, Bottom edge Off, the Frame layer picked in the 2D editor; shots + the
// outline's measured geometry. Usage: node tools/repro/frame_outline_select.mjs <outdir> <tag> [template_id ...]
import path from 'node:path';
import { startSession, sleep } from './selection_outline/cdp.mjs';
const OUT = path.resolve(process.argv[2]), TAG = process.argv[3] || 'x', TPLS = process.argv.slice(4).length ? process.argv.slice(4) : ['template_10'];
const S = await startSession({ out: OUT });
await S.boot(1400, 900, false);
const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
const click = (id, wait = 800) => S.ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(id)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
console.log('2d', await click('viewMode_2d', 3000));
for (let i = 0; i < 40 && !(await S.ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(500);
console.log('add brick', await S.ev(`(async()=>{ const S=${LS}; const k = await S.pickAddType('brick', S.ADD_PICKERS[1]); await new Promise(r=>setTimeout(r,2500)); return String(k); })()`));
for (const tpl of TPLS) {
  console.log('tpl', tpl, await S.ev(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); s.value=${JSON.stringify(tpl)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2500)); return s.value; })()`));
  console.log('region', await S.ev(`(async()=>{ const B=await import('/b-spline-gen/html/main/brick-panel.js'); B.selectBrickRegion('frame'); await new Promise(r=>setTimeout(r,900)); return 1; })()`));
  console.log('size', await S.ev(`(async()=>{ const e=document.getElementById('brickSize'); e.value='0.6'; e.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,1200)); return e.value; })()`));
  console.log('preset', await S.ev(`(async()=>{ const { P }=await import('/b-spline-gen/html/core/state.js'); P.brickSettings.frameBandPreset='soldier_stretcher'; return P.brickSettings.frameBandPreset; })()`));
  console.log('edge', await click('brickFrameBottomEdge_off', 800));
  console.log('gen', await click('brickGenerate', 4000));
  const row = await S.ev(`(async()=>{ const S=${LS}; const r=S.stackListRows().find((x)=>x.key==='bricks' && x.label==='Frame'); return JSON.stringify(r||null); })()`);
  console.log('row', row);
  const r = JSON.parse(row);
  if (r) console.log('pick', await S.ev(`(async()=>{ const S=${LS}; const ok=await S.selectEditorRow('bricks', ${JSON.stringify(r.sub)}); await new Promise(r=>setTimeout(r,2500)); return String(ok); })()`));
  await S.shot(path.join(OUT, `${TAG}_${tpl}.png`), { x: 0, y: 0, width: 1400, height: 900, scale: 0.8 });
}
console.log('errors', JSON.stringify(S.errors));
process.exit(0);
