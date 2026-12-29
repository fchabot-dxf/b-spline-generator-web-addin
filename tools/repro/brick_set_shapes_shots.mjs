// Brick set shapes (Fred 2026-12-28: "Grey and white yes diff"): White rocks and Grey stone declare ONE shape today (crown 0.1,
// shoulder 0.05 in), so on a new board at Wear 0 (the set's shape only) they carve alike. Candidate shape pairs, each a
// declared heightProfile variation (core/bricks/library.js BRICK_SETS; core/bricks/height-profile.js reads it), rendered on
// the same board, seed and camera at Wear 0 and Wear 0.015 in (0.3 of the Wear slider's 0.05).
// Usage: node tools/repro/brick_set_shapes_shots.mjs <outdir> <http port> <cdp port> <mode: 3d | card>
// Needs tools/serve_app.py serving bspline-frame-builder/ on <http port>. Facts -> <outdir>/<mode>_facts.json.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596), MODE = process.argv[5] || '3d';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const SEED = 7, SPACING = 0.011, WEARS = [0, 0.015];
// the candidates: heightProfile values over the sets' own (3 = White rocks, 5 = Grey stone); 'today' = as declared
export const CANDIDATES = [
  { id: 'today', label: 'Today: both crown 0.1 over the plain edge distance (a low pyramid), shoulder 0.05', 3: {}, 5: {} },
  { id: 'A', label: 'A (table values only): rocks a tall pyramid crown 0.3, soft shoulder 0.08; stone a near-flat crown 0.03, crisp shoulder 0.02',
    3: { crown: 0.3, edgeRadiusIn: 0.08 }, 5: { crown: 0.03, edgeRadiusIn: 0.02 } },
  { id: 'B', label: 'B: rocks round river stones (crown 0.35, a round dome, no ridges); stone a level slab (crown 0.15 risen in a 0.04 in rim)',
    3: { crown: 0.35, edgeRadiusIn: 0.08, crownRound: true }, 5: { crown: 0.15, edgeRadiusIn: 0.02, crownReachIn: 0.04 } },
  { id: 'C', label: 'C: rocks as B; stone a split slab: level (0.04 in rim) and leaning its own seeded way (tilt 0.05 in)',
    3: { crown: 0.35, edgeRadiusIn: 0.08, crownRound: true }, 5: { crown: 0.08, edgeRadiusIn: 0.02, crownReachIn: 0.04, tiltIn: 0.05 } },
];
const SET_NAME = { 3: 'white-rocks', 5: 'grey-stone' };
// mode 'final' (the build, owner pick C): no override -- the board's own shape version (library.js SET_SHAPES), before = 1
// (a saved board: the sets as declared), after = 2 (a new board)
const FINAL = [{ id: 'final-before', label: 'Before: setShapes 1 (the sets as declared)', setShapes: 1 }, { id: 'final-after', label: 'After: setShapes 2 (pick C)', setShapes: 2 }];
const RUNS = MODE === 'final' ? FINAL : CANDIDATES;

const phone = MODE === 'card';
const W = phone ? 390 : 1400, H = phone ? 844 : 900;
const PROFILE = path.join(os.tmpdir(), `brick-set-shapes-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', `--window-size=${W},${H}`,
  ...(phone ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 80 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
if (!wsUrl) { console.log('NO CDP'); chrome.kill(); process.exit(1); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = r.result.exceptionDetails.exception?.description?.split('\n')[0]; errors.push('EVAL ' + d); console.log('EVAL-EXC', d); } return r.result?.result?.value; };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const facts = { mode: MODE, seed: SEED, spacing: SPACING, wears: WEARS, candidates: RUNS.map((c) => c.label), shots: {} };

await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()' });
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
const boardFacts = () => ev(`(async()=>{ const st=${ST}; const b=st.P.brickSettings||{}; return JSON.stringify({ heightModel: b.heightModel ?? null, wearIn: b.wearIn ?? null, topRoundIn: b.topRoundIn ?? null, top: b.brickTopMode ?? null, uniform: b.uniformBricks ?? null }); })()`);
facts.bootBoard = await boardFacts(); console.log('boot board', facts.bootBoard);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await clickEl('brickTool_wall', 800);
facts.addedBoard = await boardFacts(); console.log('added board', facts.addedBoard);

/** The wall on set `setId`, re-laid on the fixed seed. */
const laySet = async (setId) => {
  const r = await ev(`(async()=>{ const W=(ms)=>new Promise(r=>setTimeout(r,ms)); const BP=await import('/b-spline-gen/html/main/brick-panel.js');
    BP.selectBrickRegion('wall'); await W(600); BP.setWallPattern(${JSON.stringify({3:'fieldstone',5:'coursed_rubble'})}[${setId}]); await W(3000);
    const s=document.getElementById('brickSeed'); if (s) { s.value='${SEED}'; s.dispatchEvent(new Event('input', { bubbles: true })); await W(3000); }
    const st=${ST}; return JSON.stringify({ set: st.P.brickSettings.setIds && st.P.brickSettings.setIds.wall, seed: st.P.brickSettings.seed, pattern: st.P.brickSettings.pattern,
      model: st.P.brickSettings.heightModel, reliefIn: st.P.brickSettings.reliefIn, bricks: document.querySelectorAll('[data-brick-gen="1"][data-brick="wall"]').length }); })()`);
  console.log('lay', setId, r); return JSON.parse(r || '{}');
};

if (MODE === 'card') {
  for (const setId of [3, 5]) {
    facts.shots[setId] = await laySet(setId);
    await clickEl('editorApply', 3000); await settle();
    await ev(`(async()=>{ await (await import('/b-spline-gen/html/main/sidebar-tabs.js')).revealSidebarSection('panel-layers'); const s=await import('/b-spline-gen/html/main/layer-stack.js'); if (s.stackItems().some((i) => i.type === 'brick')) s.openLayerStackItem('bricks'); await new Promise(r=>setTimeout(r,900)); const e=document.getElementById('layerStackCardHead'); if (e) e.scrollIntoView({ block: 'start' }); await new Promise(r=>setTimeout(r,500)); return 1; })()`);
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const f = `${OUT}/card-390_${SET_NAME[setId]}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f);
    await clickEl('viewMode_2d', 3000); await clickEl('brickTool_wall', 800);
  }
} else {
  await ev(`(async()=>{ const { updateP } = ${ST}; updateP('spacing', ${SPACING}); return 1; })()`); await settle();
  for (const setId of [3, 5]) {
    const lay = await laySet(setId);
    // a throwaway first frame: the very first snapshot of a session reads the camera before it is placed (measured: the
    // whole-board view came out for the first shot)
    for (const C of (setId === 3 ? [RUNS[0], ...RUNS] : RUNS)) {
      for (const wear of WEARS) {
        const raw = await ev(`(async()=>{
          const W = (ms) => new Promise((r) => setTimeout(r, ms));
          const { brickSetById } = await import('/b-spline-gen/html/core/bricks/index.js');
          window.__shapeOrig = window.__shapeOrig || Object.fromEntries([3, 5].map((k) => [k, { ...brickSetById(k).heightProfile }]));
          const cand = ${JSON.stringify({ 3: C[3] || {}, 5: C[5] || {} })};
          for (const k of [3, 5]) { const hp = brickSetById(k).heightProfile; for (const key of Object.keys(hp)) delete hp[key]; Object.assign(hp, window.__shapeOrig[k], cand[k]); }
          const st = ${ST}; const P = st.P; P.brickSettings.wearIn = ${wear};
          ${C.setShapes ? `P.brickSettings.setShapes = ${C.setShapes};` : ''}
          const { resolveGrid } = await import('/b-spline-gen/html/core/terrain.js');
          const { updateStampMasks } = await import('/b-spline-gen/html/main/stamp-mask-manager.js');
          const { rebuild } = await import('/b-spline-gen/html/core/engine.js');
          const { updatePreviewSculptMode } = await import('/b-spline-gen/html/core/sculpt-interaction.js');
          const { AppState } = await import('/b-spline-gen/html/main/app-state.js');
          const grid = resolveGrid(P.widthIn, P.heightIn, P.spacing);
          let w = 0; while (rebuild.isRebuilding && w < 60000) { await W(50); w += 50; }
          await updateStampMasks(grid.nx, grid.nz);
          w = 0; while (rebuild.isRebuilding && w < 60000) { await W(50); w += 50; }
          await rebuild(AppState.preview, updateStampMasks, updatePreviewSculptMode);
          await W(300);
          const p = window.__preview, o = p._orbit, T = p._THREE;
          for (let pass = 0; pass < (window.__shapeWarm ? 2 : 4); pass++) {
            o._targetOrb.q.setFromEuler(new T.Euler(0.95, 0, 0.55, 'ZXY')); o._targetOrb.r = 5.2; o._targetOrb.target.set(0, 0, 0);
            o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
            p._camera.position.addVectors(o._orb.target, new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q)); p._camera.quaternion.copy(o._orb.q);
            if (typeof p.updateFrustum === 'function') p.updateFrustum(); p._needsRender = true; await W(900);
          }
          window.__shapeWarm = true;
          const res = st.lastResult; let h = 0; for (let k = 0; k < res.heights.length; k += 7) h = (Math.imul(h, 31) + Math.round(res.heights[k] * 1e5)) | 0;
          return JSON.stringify({ hp: brickSetById(${setId}).heightProfile, nx: grid.nx, heightsHash: h });
        })()`);
        const info = JSON.parse(raw || '{}');
        const dataUrl = await ev('window.__preview.getSnapshot(820, 560)');
        const f = `${OUT}/3d-820_${SET_NAME[setId]}_${C.id}_wear${wear}.png`;
        if (dataUrl) writeFileSync(f, Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'));
        facts.shots[path.basename(f)] = { lay, ...info };
        console.log('shot', f, raw);
      }
    }
  }
}
facts.errors = errors.slice(0, 12);
writeFileSync(`${OUT}/${MODE}_facts.json`, JSON.stringify(facts, null, 1));
ws.close(); chrome.kill();
