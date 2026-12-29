// The Bricks regroup (owner 2026-12-28, "Don't remove important ones"): the measured 3D effect of each control the mock retires
// (Overall %, Soften outline, Recessed | Flush, Lift, Rustic) on a fresh board, and how close the control that would cover the
// same need gets (Overall % 50 vs Height halved; Flush vs Grout depth 0 / a hair). Each case starts from the same base board
// (the settings restored, re-laid), writes its fields through the brick panel's own commit, and diffs the live heightmap
// (lastResult.heights) against the base -- and, for a "covered by" pair, against the covering control's result.
// Usage: node tools/repro/bricks_retired_effects.mjs <outdir> [http port] [cdp port]
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || '.evidence/bricks-regroup');
const HP = process.argv[3] || '18781', CDP = Number(process.argv[4] || 19781);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
try { await fetch(`http://127.0.0.1:${HP}/`); console.error(`port ${HP} is already in use`); process.exit(2); } catch { /* free */ }
const PROFILE = path.join(os.tmpdir(), `bricks-retired-${CDP}-${Date.now()}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=820,1180', 'about:blank'], { stdio: 'ignore', windowsHide: true });
const stop = () => { for (const p of [chrome, server]) { try { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} } try { rmSync(PROFILE, { recursive: true, force: true }); } catch {} };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: false });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(900); if (a === await gen() && i > 0) return; } };
await send('Page.navigate', { url: URL }); await sleep(1500);
for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await settle();
await ev(`(async()=>{ const s = await import('/b-spline-gen/html/main/layer-stack.js'); if (!s.stackItems().some((i) => i.type === 'brick')) await s.addStackFeature('brick'); })()`);
await settle(); await sleep(1500); await settle();
// the base: its settings kept, its heights kept in the page (window.__base)
await ev(`(async()=>{ const S=${ST}; window.__baseSettings = JSON.parse(JSON.stringify(S.P.brickSettings)); window.__base = Float32Array.from(S.lastResult.heights); window.__keep = {}; return S.lastResult.nx + 'x' + S.lastResult.nz; })()`);
const grid = await ev(`(async()=>{ const S=${ST}; return S.lastResult.nx + 'x' + S.lastResult.nz; })()`);
console.log('grid', grid);
// one case: restore the base settings, write `patch` (a JS statement on s = P.brickSettings), commit, settle, diff
const run = async (name, patch, commit = 'generate', keepAs = null) => {
  await ev(`(async()=>{ const S=${ST}, B=${BP}; for (const k of Object.keys(S.P.brickSettings)) delete S.P.brickSettings[k]; Object.assign(S.P.brickSettings, JSON.parse(JSON.stringify(window.__baseSettings)));
    const s = S.P.brickSettings; ${patch}; B.commitBrickSetting(${JSON.stringify(commit)}); })()`);
  await sleep(800); await settle();
  const r = JSON.parse(await ev(`(async()=>{ const S=${ST}; const h=S.lastResult.heights, b=window.__base; let n=0, max=0, sum=0;
    for (let i=0;i<h.length;i++){ const d=Math.abs(h[i]-b[i]); if (d>1e-4){ n++; sum+=d; if(d>max) max=d; } }
    ${keepAs ? `window.__keep[${JSON.stringify(keepAs)}] = Float32Array.from(h);` : ''}
    return JSON.stringify({ changedPct: +(100*n/h.length).toFixed(1), maxIn: +max.toFixed(4), meanIn: n ? +(sum/n).toFixed(4) : 0 }); })()`));
  console.log(name.padEnd(44), JSON.stringify(r));
  return r;
};
const vs = (a, b) => ev(`(()=>{ const x=window.__keep[${JSON.stringify(a)}], y=window.__keep[${JSON.stringify(b)}]; let n=0,max=0,sum=0; for (let i=0;i<x.length;i++){ const d=Math.abs(x[i]-y[i]); if(d>1e-4){n++;sum+=d;if(d>max)max=d;} } return JSON.stringify({ changedPct: +(100*n/x.length).toFixed(1), maxIn: +max.toFixed(4), meanIn: n? +(sum/n).toFixed(4):0 }); })()`).then(JSON.parse);
const res = { grid, cases: {}, pairs: {}, errors };
res.cases.base_again = await run('base again (noise floor)', '', 'generate');
res.cases.overall50 = await run('Overall % 50', 's.strength = 0.5', 'surface', 'overall50');
res.cases.heightHalf = await run('Height 0.0625 (covers Overall % 50?)', 's.reliefIn = 0.0625', 'auto', 'heightHalf');
res.pairs.overall50_vs_heightHalf = await vs('overall50', 'heightHalf');
res.cases.soften025 = await run('Soften outline 0.25', 's.softness = 0.25', 'surface', 'soften');
res.cases.soften005 = await run('Soften outline 0.05', 's.softness = 0.05', 'surface');
res.cases.edgeRound01 = await run('Edge rounding 0.1 (covers Soften outline?)', 's.edgeByElement = { ...(s.edgeByElement||{}), wall: 0.1, frame: 0.1, brush: 0.1 }', 'surface', 'edge');
res.pairs.soften025_vs_edgeRound01 = await vs('soften', 'edge');
res.cases.flush = await run('Flush joints (Wall)', "s.groutProfileByElement = { ...(s.groutProfileByElement||{}), wall: 'flush' }", 'surface', 'flush');
res.cases.depth0 = await run('Grout depth 0, Recessed (covers Flush?)', "s.groutProfileByElement = { ...(s.groutProfileByElement||{}), wall: 'recessed' }; s.groutDepthByElement = { ...(s.groutDepthByElement||{}), wall: 0 }", 'surface', 'depth0');
res.cases.depthHair = await run('Grout depth 0.005, Recessed (covers Flush?)', "s.groutProfileByElement = { ...(s.groutProfileByElement||{}), wall: 'recessed' }; s.groutDepthByElement = { ...(s.groutDepthByElement||{}), wall: 0.005 }", 'surface', 'depthHair');
res.pairs.flush_vs_depth0 = await vs('flush', 'depth0');
res.pairs.flush_vs_depthHair = await vs('flush', 'depthHair');
res.cases.wallLift = await run('Lift 0.0625 (Wall, per element)', 's.elementLevelIn = { ...(s.elementLevelIn||{}), wall: 0.0625 }', 'generate', 'wallLift');
res.cases.heightPlus = await run('Height 0.1875 (covers the Wall Lift?)', 's.reliefIn = 0.1875', 'auto', 'heightPlus');
res.pairs.wallLift_vs_heightPlus = await vs('wallLift', 'heightPlus');
res.cases.frameLift = await run('Lift 0.0625 (Brick frame, per element)', 's.elementLevelIn = { ...(s.elementLevelIn||{}), frame: 0.0625 }', 'generate');
res.cases.featureLift = await run('Lift 0.1 (the card\'s, zOffset; new board)', 's.zOffset = 0.1', 'surface');
res.cases.rustic05 = await run('Rustic 0.5 (Wall)', 's.rusticByElement = { ...(s.rusticByElement||{}), wall: 0.5 }', 'generate');
res.cases.rustic1 = await run('Rustic 1 (Wall)', 's.rusticByElement = { ...(s.rusticByElement||{}), wall: 1 }', 'generate');
res.cases.seedNew = await run('Seed changed (the nearest other control to Rustic)', 's.seed = (s.seed || 1) + 7', 'generate');
writeFileSync(`${OUT}/retired-effects.json`, JSON.stringify(res, null, 2));
console.log(JSON.stringify(res.pairs, null, 1));
ws.close(); stop();
process.exit(0);
