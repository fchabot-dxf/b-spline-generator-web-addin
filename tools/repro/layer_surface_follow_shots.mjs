// ORGANIC <-> FLAT + TEXTURE (Fred 2026-12-27, core/stamp/pass-fields.js): headless Chrome (hidden) at 820 x 1180, a fresh
// board (hills, seeded Math.random) with a NEW Vector layer (a 0.3 in flat rectangle, upper left) and a NEW Pixel feature (a
// 0.2 in disc, lower right), each at Organic <-> Flat 0 / 50 / 100 %, Texture 0 % then 100 % -- written through the cards' own setters
// (setLayerStampFields / setHeightStampFields) -- shot in 3D, plus the open Vector and Pixel cards. Prints, per state, the std
// of the heights over each layer's top (its inner points) and the mean.
//   node tools/repro/layer_surface_follow_shots.mjs <outDir> [httpPort=9795] [cdpPort=9796]
// Starts its own tools/brick-matrix/serve.py and Chrome; stops only those two PIDs. workers.dev is blocked.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const OUT = path.resolve(process.argv[2] || 'layer-surface-follow-shots'), HTTP = Number(process.argv[3] || 9795), CDP = Number(process.argv[4] || 9796);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(os.tmpdir(), `layer-surface-follow-shots-${CDP}.log`), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'layer-surface-follow-shots-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--window-size=820,1180', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = JSON.stringify(r.result.exceptionDetails).slice(0, 400); console.log('EVAL', d); return `EVAL ERROR ${d}`; } return r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); console.log('shot', path.join(OUT, name)); };
for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || '').split('\n')[0]); else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); });
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' });
  await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: false });
  const APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: APP });
  for (let k = 0; k < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); k++) await sleep(500);
  const settled = () => ev(`(async()=>{ const m=await import('./core/state.js'); let last='', same=0; for (let i=0;i<120;i++){ await new Promise(r=>setTimeout(r,500));
    const h=m.lastResult?.heights; const k=h ? m.lastResultGeneration + ':' + h[Math.floor(h.length/2)] + ':' + h[Math.floor(h.length/3)] : 'none'; if (k===last){ if(++same>=4) return k; } else { same=0; last=k; } } return last; })()`);
  await settled();
  console.log('tier', await ev(`(async()=>{ document.getElementById('uiTierFull')?.click(); await new Promise(r=>setTimeout(r,500)); const { P } = await import('./core/state.js'); return JSON.stringify({ W: P.widthIn, H: P.heightIn, fit: P.terrainFit, carveZ: P.carveZ }); })()`));
  await settled();
  const EDITOR = `const st = await import('./core/state.js'); const L = await import('./editor/layers.js'); const C = await import('./editor/editor-commit.js');
    const W = (ms) => new Promise((r) => setTimeout(r, ms)); const tabs = await import('./main/editor-tabs.js');
    const shown = () => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; };
    if (!shown()) document.getElementById('viewMode_2d')?.click(); for (let i=0;i<80 && !(shown() && window.svgEditor?._sketchLayer);i++) await W(250); await W(1200);
    const ed = window.svgEditor; const BW = ed._mW || st.P.widthIn, BH = ed._mH || st.P.heightIn;`;
  const APPLY = `document.getElementById('editorApply')?.click(); for (let i=0;i<80 && shown();i++) await W(250); await W(1500);`;
  // the Vector: a NEW layer (addLayer: Organic 0 %, Texture 0 %), a 0.3 in flat rectangle on the board's upper left (editor y runs down)
  const VEC = JSON.parse(await ev(`(async()=>{ ${EDITOR} tabs.setEditorTab('artwork');
    const v = L.addLayer(ed, { skipUndo: true, name: 'Sign' }); Object.assign(v, { depth: 0.3, profile: 'flat', layerName: 'Sign' });
    ed._sketchLayer.rect(BW * 0.34, BH * 0.26).move(BW * 0.1, BH * 0.12).attr({ 'data-layer': v.id, fill: '#b5651d', stroke: '#b5651d', 'stroke-width': 0.02 });
    L.setActiveLayer(ed, v.id); C.commitEdit(ed);
    // the Pixel: '+ New' in the Pixel tab (a NEW feature: HEIGHT_NEW_FIELDS), a 0.2 in disc stamped on the lower right
    tabs.setEditorTab('height'); await W(1200); const H = await import('./main/height-panel.js');
    document.getElementById('heightNew').click(); await W(1500);
    await H.stampHeight([BW * 0.22, -BH * 0.24], { shape: 'round', sizeIn: 2.4, rotation: 0 }, { mode: 'raise', amountIn: 0.2, hardness: 1, falloff: 'smooth', opacity: 1 });
    await H.whenHeightIdle();
    const rec = st.P.heightLayers[st.P.heightLayers.length - 1];
    ${APPLY}
    return JSON.stringify({ vec: v.id, pix: rec.id, vecFields: [v.surfaceFlat, v.surfaceTexture, v.cover], pixFields: [rec.surfaceFlat, rec.surfaceTexture, rec.blend], BW, BH }); })()`));
  console.log('made', JSON.stringify(VEC));
  await settled();
  // the inner points of each layer's top (from the build's own passes): body at its max with all 8 neighbours too
  const probe = (tag) => ev(`(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); const R = await import('./core/engine/rebuild.js');
    const passes = R._collectStampPasses(r.nx, r.nz); const h = r.heights, nx = r.nx;
    const inner = (body) => { let mx = 0; for (const v of body) if (v > mx) mx = v; const ks = [];
      for (let k = 0; k < body.length; k++) { const i = k % nx; if (i < 1 || i >= nx - 1 || k < nx || k >= body.length - nx) continue; let ok = true;
        for (const d of [-nx - 1, -nx, -nx + 1, -1, 1, nx - 1, nx, nx + 1, 0]) if (!(body[k + d] >= mx * 0.999)) { ok = false; break; } if (ok) ks.push(k); } return ks; };
    const stat = (p) => { if (!p) return null; const ks = inner(p.mask.body); const xs = ks.map((k) => h[k]); const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return { n: xs.length, mean: +m.toFixed(4), std: +Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length).toFixed(5), fields: [p.surfaceFlat, p.surfaceTexture] }; };
    return JSON.stringify({ vector: stat(passes.find((p) => p.kind === 'art')), pixel: stat(passes.find((p) => p.kind === 'height')) }); })()`).then((v) => { console.log(tag, v); return v; });
  const set = (flat, texture) => ev(`(async()=>{ const L = await import('./editor/layers.js'); const H = await import('./main/height-panel.js');
    const f = { surfaceFlat: ${flat}, surfaceTexture: ${texture} };
    L.setLayerStampFields(window.svgEditor, ${JSON.stringify(VEC.vec)}, f); H.setHeightStampFields(${JSON.stringify(VEC.pix)}, f); return 'set'; })()`);
  // the camera: an oblique over both layers
  const frame = () => ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(0.9, 0, 0.45, 'ZXY')); o._targetOrb.r = 10.5; o._targetOrb.target.set(0, -0.2, 0.5);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    p._camera.position.addVectors(o._orb.target, new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q)); p._camera.quaternion.copy(o._orb.q);
    if (typeof p.updateFrustum === 'function') p.updateFrustum(); else if (typeof o.updateFrustum === 'function') o.updateFrustum();
    p._needsRender = true; await new Promise((r) => setTimeout(r, 500)); return 'framed'; })()`);
  const results = {};
  for (const texture of [0, 1]) {
    for (const pct of [0, 50, 100]) {
      const tag = `follow-${pct}-texture-${texture ? 'on' : 'off'}`;
      await set(pct / 100, texture); await settled();
      results[tag] = JSON.parse(await probe(tag));
      await frame(); await shot(`${tag}-3d.png`);
    }
  }
  // the cards: the Vector's, then the Pixel's (Full tier: both rows), the sidebar scrolled to the card
  await set(0.5, 0.6); await settled();
  for (const [key, name] of [[`layer:${VEC.vec}`, 'vector-card'], [`height:${VEC.pix}`, 'pixel-card']]) {
    const rect = JSON.parse(await ev(`(async()=>{ const S = await import('./main/layer-stack.js'); const t = await import('./main/sidebar-tabs.js');
      try { t.revealSidebarSection('layers'); } catch (_) {} S.openLayerStackItem(${JSON.stringify(key)}); await new Promise((r) => setTimeout(r, 900));
      const row = document.querySelector('#layerStackCard [data-card-row-wrap="follow"]'); row?.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 500));
      const c = row ? row.closest('.layer-card-body, [data-card-key]') || row.parentElement : null; const b = (c || document.body).getBoundingClientRect();
      const s = row ? row.querySelector('input[type=range]').getBoundingClientRect() : null; const t2 = document.querySelector('#layerStackCard [data-card-row-wrap="texture"] input[type=range]')?.getBoundingClientRect();
      return JSON.stringify({ y: b.y, h: b.height, slider: s && s.height, texture: t2 && t2.height, rows: [...document.querySelectorAll('#layerStackCard [data-card-row-wrap]')].map((r) => r.dataset.cardRowWrap) }); })()`));
    console.log(name, JSON.stringify(rect));
    const y = Math.max(0, Math.min(rect.y - 40, 1180 - 520));
    const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y, width: 820, height: 520, scale: 1 } });
    writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64')); console.log('shot', path.join(OUT, `${name}.png`));
  }
  // SEATING REVIEW (2026-12-27): the phone card at 390 px -- Easy (Sits on the board chips, Z offset's line) at Smooth and at Flat
  // emboss (the build's readout + Raise to clear when the flat top sits under the highest ground), then Full at Flat, and the
  // Pixel's Easy card; the seat report each time
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  for (const [tag, flat, texture, tier, key] of [['easy-smooth', 0, 0, 'easy', `layer:${VEC.vec}`], ['easy-flat', 1, 0, 'easy', `layer:${VEC.vec}`],
    ['full-flat', 1, 0, 'full', `layer:${VEC.vec}`], ['pixel-easy-flat', 1, 0, 'easy', `height:${VEC.pix}`]]) {
    await set(flat, texture); await settled();
    const info = JSON.parse(await ev(`(async()=>{ const W = (ms) => new Promise((r) => setTimeout(r, ms)); const S = await import('./main/layer-stack.js'); const t = await import('./main/sidebar-tabs.js');
      const F = await import('./core/stamp/pass-fields.js');
      document.getElementById(${JSON.stringify(tier === 'easy' ? 'uiTierEasy' : 'uiTierFull')})?.click(); await W(400);
      if (${JSON.stringify(tier)} === 'easy') { document.getElementById('easyTab_layers')?.click(); await W(400); document.getElementById('easyChip_panel-layers')?.click(); await W(400); }
      else { try { t.revealSidebarSection('layers'); } catch (_) {} }
      S.openLayerStackItem(${JSON.stringify(key)}); await W(900);
      const row = document.querySelector('#layerStackCard [data-card-row-wrap="seat"]'); row?.scrollIntoView({ block: 'start' }); let sc = row ? row.parentElement : null; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement; if (sc) sc.scrollTop -= 150; await W(500);
      const rows = [...document.querySelectorAll('#layerStackCard [data-card-row-wrap]')].filter((r) => r.offsetParent).map((r) => r.dataset.cardRowWrap);
      const z = document.querySelector('#layerStackCard [data-card-row-wrap="zOffset"] [data-card-row-note]');
      const btn = z && z.querySelector('button'); const chips = [...document.querySelectorAll('#layerStackCard [data-card-row-wrap="seat"] [data-card-choice]')].map((b) => [b.dataset.cardChoice, b.getBoundingClientRect().height, b.classList.contains('active')]);
      return JSON.stringify({ rows, zNote: z ? z.textContent : null, button: btn ? [btn.textContent, btn.getBoundingClientRect().height] : null, chips, report: F.getSeatReport() }); })()`));
    console.log(tag, JSON.stringify(info));
    results[tag] = info;
    await shot(`${tag}-390.png`);
  }
  writeFileSync(path.join(OUT, 'probe.json'), JSON.stringify(results, null, 1));
  console.log('exceptions', JSON.stringify(errors));
} finally { stop(); }
setTimeout(() => process.exit(0), 500);
