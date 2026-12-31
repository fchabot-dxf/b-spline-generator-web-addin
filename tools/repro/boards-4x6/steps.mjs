// The board steps, each through the app's own UI or exported functions.
import { click, setValue, settle, sleep, tap } from './lib.mjs';
import { writeFileSync } from 'node:fs';

export async function newBoard(b, { carveZ = 1.25 } = {}) {
  const ok = await b.js(`(async()=>{ const m = await import('./main/cloud-project-manager.js'); return await m.newProject(); })()`);
  if (!ok) throw new Error('newProject refused');
  await settle(b);
  // the stock size by value (the sidebar fields): a NEW board, 4 in wide x 6 in tall
  await setValue(b, 'widthIn', 4); await sleep(600);
  await setValue(b, 'heightIn', 6); await sleep(600);
  await setValue(b, 'carveZ', carveZ); await sleep(600);
  await settle(b);
}

/** A sidebar checkbox to `on` with a real tap (its own input / change events). */
export async function setCheck(b, id, on) {
  const cur = await b.js(`document.getElementById(${JSON.stringify(id)})?.checked`);
  if (cur === on) return 'same';
  await b.js(`(()=>{ const e=document.getElementById(${JSON.stringify(id)}); const p=e.closest('.panel'); const h=p&&p.querySelector('.panel-header.collapsed'); if(h) h.click(); return 1; })()`);
  await sleep(300);
  let r = await tap(b, `#${id}`);
  if (r !== 'ok') { r = await b.js(`(()=>{ const e=document.getElementById(${JSON.stringify(id)}); e.click(); return 'click'; })()`); }
  await sleep(500);
  const now = await b.js(`document.getElementById(${JSON.stringify(id)})?.checked`);
  if (now !== on) throw new Error(`checkbox ${id} stayed ${now} (${r})`);
  return r;
}

/** The wood frame template (#frameTemplate select) + Bars Off (shape only) through its segmented switch (#frameBarsSwitch). */
export async function frameShapeOnly(b, templateId) {
  const r = await setValue(b, 'frameTemplate', templateId, 'change');
  if (r !== 'ok') throw new Error('frameTemplate ' + r);
  await sleep(2500); await settle(b);
  const got = await b.js(`(async()=>{ const s=await import('./core/state.js'); return s.P.frame && s.P.frame.templateId; })()`);
  if (got !== templateId) throw new Error(`template is ${got}, wanted ${templateId}`);
  const btn = await b.js(`(()=>{ const host=document.getElementById('frameBarsSwitch'); const bs=[...host.querySelectorAll('button')]; const off=bs.find(x=>/Off/.test(x.textContent)); if(!off) return 'no Off button: '+bs.map(x=>x.textContent).join('|'); off.setAttribute('data-board-off','1'); return 'ok'; })()`);
  if (btn !== 'ok') throw new Error(btn);
  let t = await tap(b, '#frameBarsSwitch [data-board-off]');
  if (t !== 'ok') { await b.js(`(()=>{ const p=document.getElementById('frameBarsSwitch').closest('.panel'); const h=p&&p.querySelector('.panel-header.collapsed'); if(h) h.click(); return 1; })()`); await sleep(400); t = await tap(b, '#frameBarsSwitch [data-board-off]'); }
  if (t !== 'ok') t = await b.js(`(()=>{ document.querySelector('#frameBarsSwitch [data-board-off]').click(); return 'click'; })()`);
  await sleep(2500); await settle(b);
  const bars = await b.js(`(async()=>{ const s=await import('./core/state.js'); return JSON.stringify(s.P.frame && s.P.frame.bars); })()`);
  if (bars !== 'false') throw new Error('bars still ' + bars + ' (' + t + ')');
  return { templateId, bars: false, via: t };
}

/** Terrain: Flat (no hills) #shapeFlat, Flat (no texture) #isolateSkeleton, Surface height (in) #surfaceHeightIn = 1. */
export async function terrain(b, { shapeFlat, textureFlat, surfaceIn = 1 }) {
  await setCheck(b, 'shapeFlat', !!shapeFlat);
  await setCheck(b, 'isolateSkeleton', !!textureFlat);
  const r = await setValue(b, 'surfaceHeightIn', surfaceIn);
  if (r !== 'ok') throw new Error('surfaceHeightIn ' + r);
  await sleep(800); await settle(b);
  const got = await b.js(`(async()=>{ const s=await import('./core/state.js'); return JSON.stringify([s.P.shapeFlat, s.P.isolateSkeleton, s.P.surfaceHeightIn]); })()`);
  return JSON.parse(got);
}

/** Thicken: Enable Thickness #thickenEnabled on, Offset (Thickness, in) #thickenOffset. */
export async function thickness(b, t) {
  await setCheck(b, 'thickenEnabled', true);
  const r = await setValue(b, 'thickenOffset', t);
  if (r !== 'ok') throw new Error('thickenOffset ' + r);
  await sleep(800); await settle(b);
  return Number(await b.js(`(async()=>{ const s=await import('./core/state.js'); return s.P.thickness; })()`));
}

export async function openEditor(b) {
  if (!(await b.js(`getComputedStyle(document.getElementById('svgEditorModal')).display !== 'none'`))) await click(b, 'viewMode_2d', 3500);
  for (let i = 0; i < 30 && !(await b.js('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
}
export async function closeEditor(b) {
  if (await b.js(`getComputedStyle(document.getElementById('svgEditorModal')).display !== 'none'`)) await click(b, 'editorApply', 3000);
  await settle(b);
}

/** The editor layer stack's '+' -> a feature kind (draw | lattice | brick | height), real taps. */
export async function addFeature(b, kind) {
  await openEditor(b);
  if (await b.js(`!!document.getElementById('editorLayerStack')?.classList.contains('is-folded')`)) { await tap(b, '#editorLayerStackPathToggle'); await sleep(400); }
  let a = await tap(b, '#editorLayerStackAddBtn'); await sleep(600);
  let c = await tap(b, `#editorLayerStackAdd_${kind}`); await sleep(2000);
  if (a !== 'ok' || c !== 'ok') {
    a = await click(b, 'editorLayerStackAddBtn', 600); c = await click(b, `editorLayerStackAdd_${kind}`, 2000);
  }
  return `${a}/${c}`;
}

/** Upload an SVG through the sidebar's Browse (#stampUpload) into the editor's ACTIVE layer. */
export async function uploadSvg(b, file) {
  const doc = await b.send('DOM.getDocument', { depth: -1 });
  const q = await b.send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#stampUpload' });
  if (!q.result || !q.result.nodeId) throw new Error('no #stampUpload');
  await b.send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [file.replace(/\//g, '\\')] });
  await sleep(2500);
  return b.js(`document.getElementById('stampFileName')?.textContent || ''`);
}

export async function dumpState(b, file) {
  const s = await b.js(`(async()=>{ const s=await import('./core/state.js'); const p=s.persistableP(); const o={}; for (const [k,v] of Object.entries(p)) o[k]=(typeof v==='object'&&v&&JSON.stringify(v).length>300)?('<'+JSON.stringify(v).length+'>'):v; return JSON.stringify(o,null,1); })()`);
  writeFileSync(file, s);
}
