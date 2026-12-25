// Brick polish (the claude 72 audit, .evidence/brick-diag/brick-polish-sheet.png): each changed place, in the real app.
// Usage: node tools/repro/brick_polish_shots.mjs <outdir> <http port> <cdp port> <W> <H> <tag>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port> (this build, or the base's for "before").
// A fresh board (storage cleared, Math.random seeded): a Bricks layer added in the editor, its Wall and Frame laid; then
// the Brick tab's places (Set row, Size & joint + the joint hint, Generate's note, Pattern None's note, the Wall bar, the
// Brush bar + its Accent row), then Apply and the sidebar's Bricks card. Facts per step -> <tag>_facts.json.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8995', CDP = Number(process.argv[4] || 9595);
const W = Number(process.argv[5] || 390), H = Number(process.argv[6] || 844), TAG = process.argv[7] || `${W}x${H}`;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `brick-polish-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
// an element brought to the middle of its scroller (the editor panel / the sidebar)
const show = (elId) => ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.scrollIntoView({ block: 'center' }); await new Promise(r=>setTimeout(r,500)); const b=e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height)].join(','); })()`);
// the phone's editor drawer dragged up by its handle (a real touch drag), so the panel's sections are on screen
const drawerUp = async () => {
  const r = await ev(`(()=>{ const h=document.querySelector('.editor-drawer-handle'); if(!h) return null; const b=h.getBoundingClientRect(); return [b.left+b.width/2, b.top+b.height/2]; })()`);
  if (!r) { console.log('drawer handle MISSING'); return; }
  const [x, y] = r, to = Math.round(H * 0.3);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let k = 1; k <= 8; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (to - y) * k / 8 }] }); await sleep(30); }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(800);
  console.log('drawer', await ev(`document.querySelector('.editor-drawer')?.getBoundingClientRect().height`));
};
const facts = {};
const note = async (label, expr) => { facts[label] = await ev(`(async()=>{ const $=(i)=>document.getElementById(i); const vis=(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none'; return JSON.stringify(${expr}); })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } }); console.log(label, JSON.stringify(facts[label])); };

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await clickEl('brickTool_wall', 800); await clickEl('brickGenerate', 3000);
await clickEl('brickTool_frame', 800); await clickEl('brickGenerate', 3000);
await clickEl('brickTool_wall', 1200);
if (phone) await drawerUp();

// Set row (item 12) + Size & joint (items 4, 11)
console.log('set', await show('brickSetRow'));
await note('setRow', `{ labels: [...document.querySelectorAll('#brickSetRow button')].filter(vis).map(b=>b.textContent.trim()), cls: $('brickSetRow')?.className }`);
await shot('01-editor-set-row');
console.log('size', await show('brickSizeBlock'));
await note('sizeJoint', `{ controls: [...($('brickSizeBlock')?.querySelectorAll('input,select')||[])].map(c=>c.tagName==='SELECT'?'select':c.type), hint: $('brickGroutSpacingHint')?.textContent, use: $('brickGroutSpacingHintUse')?.textContent || null }`);
await shot('02-editor-size-joint');
// the hint's one-tap fix (item 4): the export resolution set, Display untouched
if ((await ev(`!!document.getElementById('brickGroutSpacingHintUse')`))) {
  await clickEl('brickGroutSpacingHintUse', 1500);
  await note('afterUse', `{ same: (${ST}).P.sameAsDisplayResolution, exportSpacing: (${ST}).P.exportSpacing, spacing: (${ST}).P.spacing, hintShown: vis($('brickGroutSpacingHint')) }`);
  await show('brickSizeBlock');
  await shot('03-editor-size-joint-after-use');
}

// Generate on a bond wall (item 5): the note
await ev(`document.getElementById('cpmToastHost')?.replaceChildren()`);
await clickEl('brickGenerate', 10);
let toast = '';
for (let i = 0; i < 40 && !toast; i++) { await sleep(150); toast = await ev(`[...(document.getElementById('cpmToastHost')?.children||[])].map(e=>e.textContent).join(' | ')`) || ''; }
facts.generateToast = toast; console.log('toast', toast);
await shot('04-generate-same-note');
await sleep(2600);

// Pattern None (item 1): the Wall section's note
await clickEl('brickPattern_none', 3000);
console.log('pattern', await show('brickWallPatternRow'));
await note('wallOff', `{ note: vis($('brickWallOffNote')) ? $('brickWallOffNote').textContent : null, sidebar: $('brickLayWarnings')?.textContent || null }`);
await shot('05-editor-wall-off');
await clickEl('brickPattern_stretcher', 3000);

// the Wall bar (item 9): "Pick bricks" only with a Custom accent
await note('wallBarNone', `{ pick: vis($('brickAccentClick')) ? $('brickAccentClick').textContent : null }`);
await ev(`window.scrollTo(0,0)`);
await shot('06-wall-bar-accent-none');
await clickEl('brickAccentCustomOpen', 2500);
await note('wallBarCustom', `{ pick: vis($('brickAccentClick')) ? $('brickAccentClick').textContent : null, text: $('brickAccentClick')?.textContent }`);
await shot('07-wall-bar-accent-custom');
await clickEl('brickAccentCustomOpen', 1500); // the builder closed again

// the Brush (items 7, 8, 10): its bar and its Accent row
await clickEl('brickTool_brush', 1500);
await note('brushBar', `{ labels: ['brickBrushProfileRow','brickBrushOrientationRow','brickBrushPresetRow'].map(i=>$(i)?.querySelector('.cad-label')?.textContent), striped: $('brickBtnProfileStripped')?.textContent.trim(),
  orientNote: vis($('brickBrushOrientationNote')) ? $('brickBrushOrientationNote').textContent : null,
  presetLabel: (()=>{ const l=$('brickBrushPresetRow')?.querySelector('.cad-label'); if(!l||!vis(l)) return null; const b=l.getBoundingClientRect(), g=document.getElementById('editorToolBarGroup')?.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), barRight: g ? Math.round(g.right) : null, clipped: !!g && b.right > g.right }; })(),
  presetRow: (()=>{ const r=$('brickBrushPresetRow'), g=document.getElementById('editorToolBarGroup')?.getBoundingClientRect(); if(!r||!vis(r)||!g) return null; const b=r.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), barLeft: Math.round(g.left), barRight: Math.round(g.right), fits: b.right <= g.right + 0.5, scrollW: document.getElementById('editorToolBarGroup').scrollWidth }; })(),
  kids: (()=>{ const g=document.getElementById('editorToolBarGroup'); if(!g) return null; return [...g.querySelectorAll('button, .cad-label, .brick-inline-note, .icon-select')].filter(vis).map(e=>(e.id||e.textContent.trim().slice(0,14))+':'+Math.round(e.getBoundingClientRect().left)+'-'+Math.round(e.getBoundingClientRect().right)); })() }`);
console.log('accent', await show('brickBrushAccentRow'));
await note('brushAccent', `{ text: $('brickBrushAccentRow')?.textContent.replace(/\\s+/g,' ').trim(), chipSvg: !!$('brickAccentTrigger_brush')?.querySelector('svg') }`);
await shot('08-brush-bar-and-accent');

// Apply -> the sidebar's Bricks card (items 1, 6, 11, 12): the Wall off first, so its note shows there too
await clickEl('brickTool_wall', 1200);
await clickEl('brickPattern_none', 3000);
await clickEl('editorApply', 3000); await settle();
await ev(`(async()=>{ await (await import('/b-spline-gen/html/main/sidebar-tabs.js')).revealSidebarSection('panel-layers'); const s=await import('/b-spline-gen/html/main/layer-stack.js'); if (s.stackItems().some((i) => i.type === 'brick')) s.openLayerStackItem('bricks'); await new Promise(r=>setTimeout(r,800)); return 1; })()`);
console.log('card', await show('layerStackCardHead'));
await note('sidebarCard', `{ head: $('layerStackCardHead')?.textContent.replace(/\\s+/g,' ').trim(), stamp: !!$('layerStackCardStamp'), stampChecked: $('layerStackCardStamp')?.checked ?? null,
  wallOff: vis($('brickLayWarnings')) ? $('brickLayWarnings').textContent : null,
  quickSize: [...($('brickQuickRow_size')?.querySelectorAll('input,select')||[])].map(c=>c.tagName==='SELECT'?'select':c.type),
  quickSet: [...($('brickQuickRow_set')?.querySelectorAll('button')||[])].map(b=>b.textContent.trim()),
  patternChipTitle: $('brickQuickRow_pattern')?.querySelector('.icon-select-button')?.title }`);
await shot('09-sidebar-card-head');
console.log('quick', await show('brickQuickRow_set'));
await shot('10-sidebar-card-quick-rows');
console.log('warn', await show('brickLayWarnings'));
await shot('11-sidebar-card-wall-off');
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill();
console.log('done');
