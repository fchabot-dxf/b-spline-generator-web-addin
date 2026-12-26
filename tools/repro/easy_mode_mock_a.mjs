// Easy-mode design (2026-12-26), layout A "same sidebar, the advanced tier hidden, a few relative knobs": DISPLAY-ONLY
// mockups made in the real app. Each panel is shot as it is today, then the rows the proposed tier marks 'advanced' get a
// class that hides them (no setting is read or written), a relative knob row is cloned from a real slider row of the same
// panel, an Easy | Full switch and a "N more settings" line are added, and the panel is shot again. Also writes the frame
// template icons (editor/frame-template-icon.js, the app's own helper) for the layout-B mock page.
// Usage: node tools/repro/easy_mode_mock_a.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8981', CDP = Number(process.argv[4] || 9582);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `easy-mode-a-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { x: clip.x, y: clip.y, width: clip.w, height: clip.h, scale: 1 } } : {}) }); if (!r.result) { console.log('SHOT-FAIL', n, JSON.stringify(clip), JSON.stringify(r.error)); return; } writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0) return; } };
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(800);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
}

// The proposed tier per panel: the ids whose rows an EASY view hides, and the relative knob(s) shown in their place.
// knob: { after: id whose row it goes after, clone: id of a slider row to copy the look from, label, members (text), value
// (the drag readout; 0 = at rest, "100%") }.
const PANELS = {
  'panel-skeleton': {
    hide: ['mapZoom', 'seedOffsetX', 'symOffsetX', 'density', 'clustering', 'smoothIntensity', 'smoothRadius', 'smoothRespectSymmetry', 'edgeMarginIn'],
    hideSel: ['.panel-skeleton .panel-body > label.cad-label[style*="font-weight:600"]', '.panel-skeleton .cad-status-divider'],
    knobs: [{ after: 'symmetry', clone: 'peakShape', label: 'Smoothness', members: 'Smoothing Intensity + Smoothing Radius', value: 30, hint: 'Dragging +30%: Smoothing Intensity +0.15 (added: it starts at 0), Smoothing Radius x1.3.' }] },
  'panel-filter': {
    hide: ['textureStrength', 'detailDensity', 'detailStrength', 'detailDensityRespectSymmetry'],
    hideSel: ['#filterTweaksPanel', '.panel-filter .panel-body > label.cad-label:first-child + div'],
    changed: 1,
    knobs: [{ after: 'noiseType', clone: 'scale', label: 'Texture', members: 'Texture Strength + Empty Zone Detail', value: 0 }] },
  'panel-plant': {
    hide: ['plantMainVeinPos', 'plantMainVeinAngle', 'plantVeinHeight', 'plantVeinWidth', 'plantVeinDensity', 'plantRandomness', 'plantCellSize', 'plantCellWalls', 'plantFineMesh', 'plantFollowFrame', 'plantFollowHills', 'plantFollowHillsAmount'],
    hideSel: ['.panel-plant [data-plant-group="veins"]', '.panel-plant [data-plant-group="cells"]', '.panel-plant [data-plant-group="follow"]'],
    knobs: [{ after: 'plantAmount', clone: 'plantAmount', label: 'Leaf relief', members: 'Vein Height + Cell Walls + Fine Mesh', value: 0 }] },
};

const CSS = `.easy-hidden{display:none!important}
.easy-switch{display:flex;margin:0 0 8px;border:1px solid #c7c7cc;border-radius:8px;overflow:hidden;height:32px}
.easy-switch button{flex:1;border:0;background:#fff;font:600 13px system-ui;color:#3a3a3c}
.easy-switch button.on{background:#0a84ff;color:#fff}
.easy-more{display:flex;align-items:center;gap:6px;width:100%;min-height:32px;margin:6px 0 2px;padding:0 10px;border:1px dashed #aeb4bd;border-radius:6px;background:transparent;font:500 12px system-ui;color:#0a5fc4}
.easy-more .dot{width:8px;height:8px;border-radius:50%;background:#ff9f0a;display:inline-block}
.easy-more .chev{margin-left:auto}
.easy-knob-chip{display:inline-block;margin-left:6px;padding:0 6px;border-radius:9px;background:#e8f0fe;color:#0a5fc4;font:600 10px system-ui;vertical-align:middle}
.easy-knob-hint{font-size:10px;opacity:.65;margin:-8px 0 12px}
.easy-knob-row{position:relative}
.easy-knob-row::before{content:'';position:absolute;left:calc((100% - 85px)/2);top:2px;bottom:2px;width:2px;background:#8e8e93;opacity:.55;pointer-events:none}
.easy-knob-row input.easy-knob-read{width:56px;text-align:center;font-weight:600}`;

const INJECT = (key, spec) => `(()=>{
  const css = document.getElementById('easyMockCss') || Object.assign(document.head.appendChild(document.createElement('style')), { id: 'easyMockCss' });
  css.textContent = ${JSON.stringify(CSS)};
  const spec = ${JSON.stringify(spec)};
  const panel = document.querySelector('.cad-sidebar .panel.${key}');
  const body = panel.querySelector(':scope > .panel-body');
  const hide = (n) => n && n.classList.add('easy-hidden');
  const rowNodes = (id) => { const el = document.getElementById(id); if (!el) return [];
    const wrap = el.closest('[data-plant-control],[data-anatomy-control]'); if (wrap) return [wrap];
    const pair = el.closest('.cad-paired-steppers'); if (pair) return [pair];
    if (el.type === 'checkbox') return [el.closest('label')];
    const row = el.closest('.cad-slider-row') || el.closest('.cad-nested-input,.cad-stepper');
    const lab = row && row.previousElementSibling && row.previousElementSibling.tagName === 'LABEL' ? row.previousElementSibling : null;
    return [lab, row].filter(Boolean); };
  for (const id of spec.hide) for (const n of rowNodes(id)) {
    const p = n.parentElement; hide(n);
    if (p && p !== body && !p.classList.contains('panel-body') && [...p.children].every((c) => c.classList.contains('easy-hidden'))) hide(p);
  }
  for (const s of spec.hideSel) for (const e of document.querySelectorAll(s)) hide(e);
  for (const k of spec.knobs) {
    const [lab, row] = rowNodes(k.clone).length === 1 ? [rowNodes(k.clone)[0].querySelector('label'), rowNodes(k.clone)[0].querySelector('.cad-slider-row')] : rowNodes(k.clone);
    const L = lab.cloneNode(true), R = row.cloneNode(true);
    L.classList.remove('easy-hidden'); R.classList.remove('easy-hidden');
    for (const e of [L, R, ...L.querySelectorAll('*'), ...R.querySelectorAll('*')]) e.removeAttribute('id');
    L.textContent = k.label; L.style.flexDirection = 'row'; L.style.alignItems = 'center'; const chip = document.createElement('span'); chip.className = 'easy-knob-chip'; chip.textContent = 'relative'; L.appendChild(chip);
    R.classList.add('easy-knob-row');
    const range = R.querySelector('input[type=range]'); range.min = '-100'; range.max = '100'; range.step = '1'; range.value = String(k.value);
    const num = R.querySelector('input:not([type=range])'); num.type = 'text'; num.classList.add('easy-knob-read'); num.value = (100 + k.value) + '%';
    const hint = document.createElement('div'); hint.className = 'easy-knob-hint'; hint.textContent = k.hint || (k.value ? 'Dragging: each one ' + (k.value > 0 ? '+' : '') + k.value + '% from where it was. ' : 'Scales from where they are: ') + k.members;
    const anchorNodes = rowNodes(k.after); const anchor = anchorNodes[anchorNodes.length - 1];
    const host = anchor.closest('[data-plant-control]') || anchor;
    host.after(L, R, hint);
  }
  return true;
})()`;

const openOnly = (key) => ev(`(()=>{for (const b of document.querySelectorAll('.sidebar-branch-label')) if (b.getAttribute('aria-expanded')!=='true') b.click();
  for (const h of document.querySelectorAll('.cad-sidebar .cad-sidebar-sections > .sidebar-branch .panel > .panel-header')) { const own = h.parentElement.classList.contains(${JSON.stringify(key)}); if (own === h.classList.contains('collapsed')) { try { window.togglePanel(h); } catch (_) {} } }
  for (const h of document.querySelectorAll('.cad-sidebar .panel.' + ${JSON.stringify(key)} + ' .panel-sub > .panel-header.collapsed')) { try { window.togglePanel(h); } catch (_) {} }
  return true;})()`);
const rectOfPanel = (key) => ev(`(()=>{const p=document.querySelector('.cad-sidebar .panel.'+${JSON.stringify(key)}); p.scrollIntoView({block:'start'}); const r=p.getBoundingClientRect(); return JSON.stringify({x:Math.max(0,r.left),y:Math.max(0,r.top),w:r.width,h:Math.min(r.height, innerHeight-Math.max(0,r.top))});})()`).then(JSON.parse);
const pickStyle = (sel) => ev(`(()=>{const s=document.getElementById(${JSON.stringify(sel)}); if(!s||s.options.length<2) return null; s.value=s.options[1].value; s.dispatchEvent(new Event('change',{bubbles:true})); return s.value;})()`);
// settings shown in a panel (a slider + its number box = one; the stepper's - / + not counted)
const countShown = (key) => ev(`(()=>{const p=document.querySelector('.cad-sidebar .panel.${key}'); const vis=(e)=>!e.closest('.easy-hidden,[hidden]') && e.getClientRects().length>0;
  let n=0; for (const e of p.querySelectorAll('input[type=range],select,input[type=checkbox],.relief-toggle,.segmented-group')) if (vis(e)) n++;
  for (const e of p.querySelectorAll('input[type=number]')) if (vis(e) && !(e.closest('.cad-slider-row') && e.closest('.cad-slider-row').querySelector('input[type=range]'))) n++; return n;})()`);

const report = {};
for (const [tag, w, h, mobile] of [['phone', 390, 2400, true], ['desktop', 1280, 2400, false]]) {
  await load(w, h, mobile);
  await pickStyle('plant'); await sleep(300); await settle();
  report[tag] = {};
  for (const key of Object.keys(PANELS)) {
    await openOnly(key); await sleep(700);
    report[tag][key] = { today: await countShown(key) };
    await shot(`A_${tag}_${key}_today`, await rectOfPanel(key));
  }
  for (const [key, spec] of Object.entries(PANELS)) {
    await openOnly(key); await sleep(400);
    await ev(INJECT(key, spec)); await sleep(200);
    const shown = await countShown(key);
    const today = report[tag][key].today;
    report[tag][key].easy = shown;
    await ev(`(()=>{const b=document.querySelector('.cad-sidebar .panel.${key} > .panel-body'); const more=document.createElement('button'); more.type='button'; more.className='easy-more';
      more.innerHTML = (${today} - ${shown} + ${spec.knobs.length}) + ' more settings' + (${spec.changed || 0} ? ' <span class="dot"></span> ${spec.changed || 0} changed' : '') + '<span class="chev">Show \u203a</span>'; b.appendChild(more);
      if (!document.querySelector('.easy-switch')) { const sw=document.createElement('div'); sw.className='easy-switch'; sw.innerHTML='<button class="on">Easy</button><button>Full</button>';
        const host=document.querySelector('.sticky-actions'); host.insertBefore(sw, host.firstChild); } return true;})()`);
    await sleep(300);
    await shot(`A_${tag}_${key}_easy`, await rectOfPanel(key));
  }
  // the real window size, easy, Terrain Shape open under the switch
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: mobile ? 844 : 800, deviceScaleFactor: 1, mobile }); await sleep(800);
  await openOnly('panel-skeleton'); await sleep(400);
  await ev(`(()=>{const p=document.querySelector('.cad-sidebar .panel.panel-skeleton'); p.scrollIntoView({block:'start'}); return true;})()`); await sleep(400);
  await shot(`A_${tag}_window_easy`);
}
// frame template icons + labels for the layout-B page (the app's own helper, in the page)
const frames = await ev(`(async()=>{const { templateIconSvg, boardOutlineIconSvg } = await import('/b-spline-gen/html/editor/frame-template-icon.js');
  const { FRAME_DEFS } = await import('/b-spline-gen/html/core/frame-record.js');
  const sel = document.getElementById('frameTemplate'); const opts = [...sel.options].map(o=>({ id:o.value, label:o.textContent.trim() }));
  return JSON.stringify(opts.map(o=>({ ...o, svg: templateIconSvg(FRAME_DEFS, o.id, 64) || boardOutlineIconSvg(64) })));})()`);
writeFileSync(`${OUT}/frame-icons.json`, frames || '[]');
writeFileSync(`${OUT}/mock-a-report.json`, JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
console.log('done', JSON.stringify(report));
