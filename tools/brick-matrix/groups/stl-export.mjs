// Brick matrix group 'stl-export': the website's Download ▾ menu (Fred 2026-11-30: "all download options in the same button",
// main/download-menu.js) and its STL (main/export-flow.js exportStl) in the real app. Declared rows / constants for this group
// live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
//   0. desktop: a REAL tap on the header's Download ▾ opens ONE menu, STEP / All files / Choose STEP files / STL / SVG; STEP saves ONE .step;
//      Choose STEP files opens the export dialog (Export STEP inside); SVG saves the 2D drawing (an .svg the page hands saveAs);
//   1. desktop: Download ▾ > STL (REAL taps) saves a .stl (the blob the page hands its saveAs, read back): named
//      <project>.stl, size > 0, the binary STL parses (84 + 50 x count bytes), every edge shared by exactly two triangles in
//      opposite directions, outward (signed volume > 0), its height = the 3D view's DRAWN board (the trimmed panel, its rim
//      and edge walls; the bars are a separate piece) in mm, within tolIn;
//   2. STL Units = inches (Export Settings' select, by value): the same taps save the same solid / 25.4;
//   3. phone 390 x 844 (touch): the open menu's every entry is on screen and a >= minPx touch target; a REAL touch on STL
//      saves the .stl.
export const STL_EXPORT_ROWS = {
  header: 'btnDownload', menu: 'downloadFormatMenu', formats: ['step', 'stepAll', 'stepPick', 'stl', 'svg'], button: 'downloadFormat_stl',
  step: 'downloadFormat_step', stepPick: 'downloadFormat_stepPick', svg: 'downloadFormat_svg', wizard: 'exportWizardModal', wizardExport: 'btnWizardExport',
  wizardCancel: 'btnWizardCancel', units: 'stlUnits',
  desktop: { width: 1366, height: 900 }, phone: { width: 390, height: 844 }, minPx: 28,
  tolIn: 0.005, introducedBy: 'stl-export', // tolIn: a trimmed back is read under each top point (the view draws its own points)
};
export const rows = [];

let send, js, jsJSON, setValue, sleep, exists, editorOpen, apply, checkRow, realTap, waitApp;
export function bind(ctx) { ({ send, js, jsJSON, setValue, sleep, exists, editorOpen, apply, checkRow, realTap, waitApp } = ctx); }
export async function run() { await runStlExport(); }

// page side: every blob the page hands saveAs is kept (the download itself still goes to the real saveAs)
const CATCH = `(()=>{ if (!window.__stlCatch) { window.__stlCatch = []; const real = window.saveAs;
  window.saveAs = (blob, name) => { window.__stlCatch.push({ blob, name }); try { if (real) real(blob, name); } catch (_) {} }; }
  window.__stlCatch.length = 0; return 1; })()`;
// page side: the last caught STL, parsed + its edges counted + the 3D view's height range (mm)
const READ = `(async()=>{ const c = window.__stlCatch && window.__stlCatch[window.__stlCatch.length - 1]; if (!c) return JSON.stringify(null);
  const { parseBinaryStl, signedVolume } = await import('./core/stl-writer.js'); const { P } = await import('./core/state.js');
  const buf = await c.blob.arrayBuffer(); let stl; try { stl = parseBinaryStl(buf); } catch (e) { return JSON.stringify({ name: c.name, size: buf.byteLength, parseError: String(e.message) }); }
  const ids = new Map(), pos = [], index = []; const T = stl.triangles;
  for (let t = 0; t < stl.count; t++) for (let k = 0; k < 3; k++) { const key = T[t*9+k*3] + ',' + T[t*9+k*3+1] + ',' + T[t*9+k*3+2];
    if (!ids.has(key)) { ids.set(key, ids.size); pos.push(T[t*9+k*3], T[t*9+k*3+1], T[t*9+k*3+2]); } index.push(ids.get(key)); }
  const dir = new Map(); for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) { const k = index[t+e] + '>' + index[t+(e+1)%3]; dir.set(k, (dir.get(k) || 0) + 1); }
  let unpaired = 0; for (const [k, n] of dir) { const [a, b] = k.split('>'); if (n !== 1 || (dir.get(b + '>' + a) || 0) !== 1) unpaired++; }
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { lo[i%3] = Math.min(lo[i%3], pos[i]); hi[i%3] = Math.max(hi[i%3], pos[i]); }
  // the 3D view's DRAWN board: the panel's triangles as trimmed + the rim + its edge walls (never the frame bars)
  const { AppState } = await import('./main/app-state.js'); const pv = AppState.preview; let zl = Infinity, zh = -Infinity;
  const take = (m) => { const p = m.geometry.attributes.position.array, ix = m.geometry.index ? m.geometry.index.array : null;
    if (ix) { for (const v of ix) { const z = p[v*3+2]; if (z < zl) zl = z; if (z > zh) zh = z; } } else for (let k = 2; k < p.length; k += 3) { if (p[k] < zl) zl = p[k]; if (p[k] > zh) zh = p[k]; } };
  take(pv._mesh); for (const m of pv._frameMeshes || []) if (/^frame-(panel-rim|panel-wall|window-wall)$/.test(m.name)) take(m);
  return JSON.stringify({ name: c.name, size: buf.byteLength, count: stl.count, sizeOk: buf.byteLength === 84 + 50 * stl.count, unpaired,
    volume: signedVolume(pos, index), span: [hi[0]-lo[0], hi[1]-lo[1], hi[2]-lo[2]], modelZ: (zh - zl), units: P.stlUnits, orientation: P.exportOrientation }); })()`;
// page side: the last caught file as text (the SVG row)
const READ_TEXT = `(async()=>{ const c = (window.__stlCatch || []).slice(-1)[0]; if (!c) return JSON.stringify(null); const t = await c.blob.text();
  return JSON.stringify({ name: c.name, size: t.length, svg: t.includes('<svg') && t.includes('</svg>') }); })()`;

async function touchTap(x, y) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function waitCaught(n, ms = 60000) {
  for (let t = 0; t < ms; t += 500) { if ((await js('(window.__stlCatch || []).length')) >= n) return true; await sleep(500); }
  return false;
}
const good = (r, unitsPerIn) => !!r && !r.parseError && r.size > 84 && r.sizeOk && /\.stl$/.test(r.name) && r.unpaired === 0 && r.volume > 0
  && Math.abs(r.span[2] / unitsPerIn - r.modelZ) <= STL_EXPORT_ROWS.tolIn;
const said = (r) => (r ? `${r.name} ${r.size} B, ${r.count} tris, parse ${r.parseError || (r.sizeOk ? 'ok' : 'SIZE MISMATCH')}, unpaired edges ${r.unpaired}, volume ${r.volume?.toFixed?.(1)}, z span ${r.span?.[2]?.toFixed?.(3)} vs the 3D view's ${(r.modelZ ?? 0).toFixed(4)} in (${r.units}, ${r.orientation})` : 'nothing saved');
// the open menu: its entries (ids, sizes, on screen)
const MENU = (S) => `JSON.stringify((()=>{ const m=document.getElementById(${JSON.stringify(S.menu)}); return { open: !!m && !m.hidden,
  items: m ? [...m.querySelectorAll('button')].map((b)=>{ const r=b.getBoundingClientRect(); return { id: b.id, w: Math.round(r.width), h: Math.round(r.height),
    inView: r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; }) : [] }; })())`;

async function runStlExport() {
  const S = STL_EXPORT_ROWS;
  const names = [
    'Download ▾ (real tap, desktop): one menu STEP / All files / Choose STEP files / STL / SVG; STEP saves one .step, Choose opens the export dialog, SVG saves the drawing',
    'Download ▾ > STL (real taps, desktop): a .stl that parses, watertight, outward, the 3D view’s height in mm',
    'Download ▾ > STL with STL Units = inches: the same solid / 25.4',
    `Download ▾ on the phone (${S.phone.width} px, real touch): every entry on screen, >= ${S.minPx} px; STL saves the .stl`,
  ];
  if (!(await exists(S.header))) { for (const n of names) checkRow('stl-export', n, false, '', S.introducedBy); return; }
  if (await editorOpen()) await apply();
  await send('Emulation.setDeviceMetricsOverride', { ...S.desktop, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  await sleep(800);
  if (!(await exists(S.button))) { for (const n of names) checkRow('stl-export', n, false, '', S.introducedBy); return; }
  // 0. the menu, STEP, SVG
  await js(CATCH);
  const t0 = await realTap(S.header); await sleep(500);
  const m0 = await jsJSON(MENU(S));
  await js(CATCH);
  const tstep = await realTap(S.step); await waitCaught(1, 60000); await sleep(1500);
  const stepFiles = await jsJSON(`JSON.stringify((window.__stlCatch || []).map((c) => c.name))`);
  await js(CATCH);
  const t0c = await realTap(S.header); await sleep(400);
  const ts = await realTap(S.stepPick); await sleep(800);
  const wiz = await js(`(()=>{ const w=document.getElementById(${JSON.stringify(S.wizard)}); return !!w && w.style.display === 'flex' && !!document.getElementById(${JSON.stringify(S.wizardExport)})?.offsetParent; })()`);
  await realTap(S.wizardCancel); await sleep(300);
  const t0b = await realTap(S.header); await sleep(400);
  const tv = await realTap(S.svg);
  await waitCaught(1, 20000);
  const svg = await jsJSON(READ_TEXT);
  const ok0 = t0 === 'ok' && m0.open && JSON.stringify(m0.items.map((i) => i.id)) === JSON.stringify(S.formats.map((f) => `downloadFormat_${f}`))
    && tstep === 'ok' && t0c === 'ok' && stepFiles.length === 1 && /\.step$/.test(stepFiles[0]) && ts === 'ok' && wiz === true && t0b === 'ok' && tv === 'ok' && !!svg && /\.svg$/.test(svg.name) && svg.svg && svg.size > 0;
  checkRow('stl-export', names[0], ok0, `taps ${t0}/${ts}/${t0b}/${tv}; menu ${m0.open ? 'open' : 'CLOSED'} [${m0.items.map((i) => i.id).join(', ')}]; STEP saved ${stepFiles.length} file(s) ${stepFiles.join(' | ')}; export dialog ${wiz ? 'open' : 'NOT OPEN'}; svg ${svg ? `${svg.name} ${svg.size} chars${svg.svg ? '' : ' NOT SVG'}` : 'nothing saved'}`);
  // 1. desktop, mm
  await js(CATCH);
  await setValue(S.units, 'mm', 'change');
  const t1 = await realTap(S.header); await sleep(500);
  const t2 = await realTap(S.button);
  await waitCaught(1);
  const mm = await jsJSON(READ);
  checkRow('stl-export', names[1], t1 === 'ok' && t2 === 'ok' && mm && mm.units === 'mm' && good(mm, 25.4), `taps ${t1}/${t2}; ${said(mm)}`);
  // 2. inches
  await setValue(S.units, 'in', 'change'); await sleep(300);
  const t3 = await realTap(S.header); await sleep(500);
  const t4 = await realTap(S.button);
  await waitCaught(2);
  const inch = await jsJSON(READ);
  const ratio = mm && inch ? mm.span.map((v, k) => v / inch.span[k]) : null;
  const ok2 = t3 === 'ok' && t4 === 'ok' && inch && inch.units === 'in' && good(inch, 1) && inch.count === mm.count && ratio.every((q) => Math.abs(q - 25.4) < 1e-3);
  checkRow('stl-export', names[2], ok2, `taps ${t3}/${t4}; ${said(inch)}; mm/in span ratio ${ratio ? ratio.map((q) => q.toFixed(4)).join(', ') : '-'}`);
  await setValue(S.units, 'mm', 'change');
  // 3. phone: touch
  await send('Emulation.setDeviceMetricsOverride', { ...S.phone, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.reload', {}); await waitApp();
  await js(CATCH);
  const t5 = await realTap(S.header, touchTap); await sleep(700);
  const m3 = await jsJSON(MENU(S));
  const t6 = await realTap(S.button, touchTap);
  await waitCaught(1);
  const ph = await jsJSON(READ);
  const fits = m3.open && m3.items.length === S.formats.length && m3.items.every((i) => i.inView && i.h >= S.minPx && i.w >= S.minPx);
  const ok3 = t5 === 'ok' && t6 === 'ok' && fits && good(ph, 25.4);
  checkRow('stl-export', names[3], ok3, `taps ${t5}/${t6}; menu ${m3.items.map((i) => `${i.id.replace('downloadFormat_', '')} ${i.w}x${i.h}${i.inView ? '' : ' OFF SCREEN'}`).join(', ')}; ${said(ph)}`);
  // leave the page as found: desktop, no touch
  await send('Emulation.setDeviceMetricsOverride', { ...S.desktop, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
}
