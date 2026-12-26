// Brick matrix group 'texture-relief': TERRAIN TEXTURE > Relief, Raised | Carved (Fred 2026-11-30, core/texture-relief.js) in
// the real app. Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
//   1. Fred's 0.25 in plate (carve depth + surface height TEXTURE_RELIEF_ROW.plateIn, Flat (no hills) on, strength 1):
//      Raised sits on the surface (lowest point >= it); a REAL tap on Carved (CDP mouse) -> P.textureRelief 'carved', the
//      board's highest point IS the surface height (Carved = surface - (gz - gzMin)), the cut spans what the raised grain
//      spans, the 3D changed -- read on the terrain stage (lastResult.baseHeights);
//   2. the main screen's Undo (a real tap) -> Raised again: the heights bit-identical to the raised board, its button marked;
//   3. Flat (no hills) off: the Relief row greys with its note, and Carved changes nothing on the hills (heights identical).
// The PLANT panel (Fred 2026-12-26, main/plant-ui.js, core/noise/leaf-veins.js: a leaf laid on the texture, after the body):
//   4. the herb PLANT section is in the Surface branch right after ANATOMY;
//   5. Style Maple changes the heights; None gives back the plain board's heights bit for bit;
//   6. with a plant, a REAL tap on the Follow Hills checkbox ticks it (P.plantFollowHills, its Amount row shows) and the box
//      sits on its text's line (centres within PLANT_ROW.lineTolPx, the text to its right) -- the global label column
//      layout once stacked it over its text.
export const TEXTURE_RELIEF_ROW = {
  plateIn: 0.25, tolIn: 1e-4, // the heights are Float32
  carved: 'textureReliefBtn_carved', raised: 'textureReliefBtn_raised', undo: 'btnGlobalUndo',
  note: 'Applies with Flat (no hills) on',
  introducedBy: 'texture-relief',
};
export const PLANT_ROW = { select: 'plant', maple: 'leaf-maple', follow: 'plantFollowHills', amountRow: 'plantFollowHillsAmount', lineTolPx: 4, herb: '\u{1F33F}' };
export const rows = [];

let js, jsJSON, click, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, realTap;
export function bind(ctx) { ({ js, jsJSON, click, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, realTap } = ctx); }
export async function run() { await runTextureRelief(); await runPlantPanel(); }

// the terrain stage's range + a digest of every byte of the final heights
const RANGE = `(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); if (!r || !r.heights) return JSON.stringify(null);
  const b = r.baseHeights || r.heights; let lo = Infinity, hi = -Infinity; for (const v of b) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const u = new Uint8Array(r.heights.buffer, r.heights.byteOffset, r.heights.byteLength); let h = 0x811c9dc5;
  for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  const btn = (v) => document.querySelector('#textureReliefGroup > button[data-value="' + v + '"]');
  return JSON.stringify({ lo, hi, digest: h.toString(16), relief: P.textureRelief, flat: P.shapeFlat, s: P.surfaceHeightIn,
    active: [...document.querySelectorAll('#textureReliefGroup > button.active')].map((e) => e.dataset.value),
    greyed: !!document.querySelector('[data-shape-flat-row="textureRelief"]')?.classList.contains('shape-flat-greyed'),
    note: (() => { const n = document.querySelector('[data-shape-flat-note="textureRelief"]'); return n && !n.hidden ? n.textContent : null; })() }); })()`;
// the Texture + Shape branches up and its panels open (the Relief buttons on screen for a real tap)
const OPEN_SURFACE = `(async()=>{ for (const id of ['sidebarTab_surface', 'sidebarTab_shape']) { const e=document.getElementById(id), b=e&&e.closest('.sidebar-branch'); if (e && !(b && b.classList.contains('open'))) e.click(); } // Texture + Shape (Terrain Shape sits in Shape since 2026-12-26); a title tap TOGGLES: open only when closed
  await new Promise((r) => setTimeout(r, 400));
  const h = document.querySelector('.panel-filter > .panel-header'); if (h && h.classList.contains('collapsed')) h.click();
  const s = document.querySelector('.panel-skeleton > .panel-header'); if (s && s.classList.contains('collapsed')) s.click();
  await new Promise((r) => setTimeout(r, 300)); return 1; })()`;

async function runTextureRelief() {
  const T = TEXTURE_RELIEF_ROW;
  const name1 = `Relief Carved (real tap), ${T.plateIn} in plate: the top drops to the surface height`;
  const name2 = 'Relief: Undo after Carved -> Raised, heights bit-identical';
  const name3 = 'Relief with Flat (no hills) off: greyed + note, Carved changes nothing';
  if (!(await exists(T.carved))) { for (const n of [name1, name2, name3]) checkRow('texture-relief', n, false, '', T.introducedBy); return; }
  if (await editorOpen()) await apply();
  await js(OPEN_SURFACE);
  // the plate: carve depth + surface height, Flat (no hills) on, strength 1, Raised
  await setValue('carveZ', T.plateIn, 'input'); await setValue('carveZ', T.plateIn, 'change');
  await js(`(()=>{ const c=document.getElementById('shapeFlat'); if (!c.checked) c.click(); })()`);
  await setValue('surfaceHeightIn', T.plateIn, 'input'); await setValue('surfaceHeightIn', T.plateIn, 'change');
  await setValue('textureStrength', 1, 'input'); await setValue('textureStrength', 1, 'change');
  await js(`(()=>{ const b=document.getElementById(${JSON.stringify(T.raised)}); if (b && !b.classList.contains('active')) b.click(); })()`);
  const z0 = await heightsSettled(null, 30000, 20000);
  const raised = await jsJSON(RANGE);
  await sleep(600); // the last setting's undo step (core/history.js UNDO_COALESCE_MS) lands before the tap's own
  const tap = await realTap(T.carved);
  const z1 = await heightsSettled(z0, 30000, 20000);
  const carved = await jsJSON(RANGE);
  const s = T.plateIn;
  // Carved = surface - (gz - gzMin): its top IS the surface, and its depth range is the raised grain's own span
  const spanErr = raised && carved ? Math.abs((raised.hi - raised.lo) - (carved.hi - carved.lo)) : Infinity;
  const ok1 = tap === 'ok' && !!raised && !!carved && raised.flat === true && carved.relief === 'carved' && raised.lo >= s - T.tolIn
    && Math.abs(carved.hi - s) <= T.tolIn && carved.lo < s - 0.01 && spanErr <= T.tolIn && z1 !== z0 && carved.active.join() === 'carved';
  checkRow('texture-relief', name1, ok1, `tap ${tap}; Raised ${raised && raised.lo.toFixed(4)}..${raised && raised.hi.toFixed(4)} -> Carved ${carved && carved.lo.toFixed(4)}..${carved && carved.hi.toFixed(4)} (surface ${s}), span err ${spanErr.toExponential(2)}, 3D ${z1 !== z0 ? 'changed' : 'UNCHANGED'}, active ${carved && carved.active}`);
  // Undo (a real tap on the main screen's button)
  await sleep(600);
  const u = await realTap(T.undo);
  await heightsSettled(z1, 30000, 20000);
  const back = await jsJSON(RANGE);
  const ok2 = u === 'ok' && !!back && back.relief === 'raised' && back.digest === raised.digest && back.active.join() === 'raised';
  checkRow('texture-relief', name2, ok2, `undo ${u}; relief ${back && back.relief}, digest ${back && back.digest} vs raised ${raised && raised.digest}, active ${back && back.active}`);
  // Flat (no hills) off: greyed, the note, Carved inert on the hills
  await js(`(()=>{ const c=document.getElementById('shapeFlat'); if (c.checked) c.click(); })()`);
  const z2 = await heightsSettled(null, 30000, 20000);
  const hills = await jsJSON(RANGE);
  await sleep(600);
  const tap3 = await realTap(T.carved);
  await sleep(1500);
  await heightsSettled(z2, 20000, 6000);
  const hillsCarved = await jsJSON(RANGE);
  const ok3 = tap3 === 'ok' && !!hills && hills.greyed && hills.note === T.note && hillsCarved.relief === 'carved' && hillsCarved.digest === hills.digest;
  checkRow('texture-relief', name3, ok3, `greyed ${hills && hills.greyed}, note ${JSON.stringify(hills && hills.note)}; tap ${tap3}, relief ${hillsCarved && hillsCarved.relief}, digest ${hills && hills.digest} -> ${hillsCarved && hillsCarved.digest}`);
  // leave the board as found: Raised, Flat off
  await js(`(()=>{ const b=document.getElementById(${JSON.stringify(T.raised)}); if (b && !b.classList.contains('active')) b.click(); })()`);
}

// ---------------------------------------------------------------- the PLANT panel
const PLANT_ORDER = `JSON.stringify((()=>{ const b=document.querySelector('.panel-plant'); if (!b) return { missing: true };
  let a=b.previousElementSibling; while (a && !a.classList.contains('panel')) a=a.previousElementSibling;
  const h=b.querySelector(':scope > .panel-header'), herb=${JSON.stringify(PLANT_ROW.herb)};
  const hasHerb=!!h && (h.textContent.includes(herb) || !!h.querySelector('img[data-emoji="' + herb + '"]'));
  const tab=document.getElementById('sidebarTab_surface'), branch=tab && tab.closest('.sidebar-branch');
  return { prev: a ? [...a.classList].find((c) => c.startsWith('panel-')) : null, header: h ? h.textContent.trim() : null, hasHerb,
    inSurface: !!branch && branch.contains(b) }; })())`;
const HEIGHTS = `(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); if (!r || !r.heights) return JSON.stringify(null);
  const u = new Uint8Array(r.heights.buffer, r.heights.byteOffset, r.heights.byteLength); let h = 0x811c9dc5;
  for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return JSON.stringify({ digest: h.toString(16), plant: P.plant ?? null, follow: P.plantFollowHills ?? null }); })()`;
const OPEN_PLANT = `(async()=>{ { const e=document.getElementById('sidebarTab_surface'), b=e&&e.closest('.sidebar-branch'); if (e && !(b && b.classList.contains('open'))) e.click(); }
  await new Promise((r) => setTimeout(r, 400));
  const h = document.querySelector('.panel-plant > .panel-header'); if (h && h.classList.contains('collapsed')) h.click();
  const f = document.querySelector('[data-plant-group="follow"] > .panel-header'); if (f && f.classList.contains('collapsed')) f.click();
  await new Promise((r) => setTimeout(r, 300)); return 1; })()`;
// the checkbox and its text: one line? (the text node's own box, via a Range)
const FOLLOW_LINE = `JSON.stringify((()=>{ const box=document.getElementById(${JSON.stringify(PLANT_ROW.follow)}); if (!box) return { missing: true };
  const lab=box.closest('label'); const t=lab && [...lab.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
  if (!t) return { noText: true };
  const rg=document.createRange(); rg.selectNodeContents(t); const tr=rg.getBoundingClientRect(), br=box.getBoundingClientRect();
  const amount=document.querySelector('[data-plant-control="${PLANT_ROW.amountRow}"]');
  return { boxMid: br.top + br.height / 2, textMid: tr.top + tr.height / 2, boxRight: br.right, textLeft: tr.left, checked: box.checked,
    amountShown: !!amount && !amount.hidden && amount.getBoundingClientRect().height > 0 }; })())`;

async function runPlantPanel() {
  const T = PLANT_ROW;
  const name4 = 'Plant panel: the herb PLANT section right after ANATOMY (Surface)';
  const name5 = 'Plant Maple changes the heights; None gives them back bit for bit';
  const name6 = 'Plant: a real tap ticks Follow Hills; the box sits on its text\'s line';
  if (await editorOpen()) await apply();
  const ord = await jsJSON(PLANT_ORDER);
  checkRow('texture-relief', name4, !ord.missing && ord.prev === 'panel-anatomy' && ord.hasHerb && ord.inSurface && /PLANT/.test(ord.header || ''),
    ord.missing ? 'no .panel-plant' : `after ${ord.prev}, header ${JSON.stringify(ord.header)}, herb ${ord.hasHerb}, in Surface ${ord.inSurface}`);
  if (!(await exists(T.select))) {
    checkRow('texture-relief', name5, false, `no #${T.select}`);
    checkRow('texture-relief', name6, false, `no #${T.select}`);
    return;
  }
  await js(OPEN_PLANT);
  await setValue(T.select, 'none', 'change');
  const z0 = await heightsSettled(null, 30000, 20000);
  const plain = await jsJSON(HEIGHTS);
  await setValue(T.select, T.maple, 'change');
  const z1 = await heightsSettled(z0, 30000, 20000);
  const maple = await jsJSON(HEIGHTS);
  await setValue(T.select, 'none', 'change');
  await heightsSettled(z1, 30000, 20000);
  const back = await jsJSON(HEIGHTS);
  const ok5 = !!plain && !!maple && !!back && maple.plant === T.maple && maple.digest !== plain.digest && back.plant === 'none' && back.digest === plain.digest;
  checkRow('texture-relief', name5, ok5, `None ${plain && plain.digest} -> Maple ${maple && maple.digest} -> None ${back && back.digest}`);
  // Follow Hills: a real tap on the box with a plant picked
  await setValue(T.select, T.maple, 'change');
  await heightsSettled(null, 30000, 6000);
  await js(OPEN_PLANT);
  const tap = await realTap(T.follow);
  await sleep(800);
  const line = await jsJSON(FOLLOW_LINE);
  const after = await jsJSON(HEIGHTS);
  const ok6 = tap === 'ok' && !line.missing && !line.noText && line.checked && after && after.follow === true && line.amountShown
    && Math.abs(line.boxMid - line.textMid) <= T.lineTolPx && line.textLeft >= line.boxRight - 1;
  checkRow('texture-relief', name6, ok6, line.missing || line.noText ? `tap ${tap}; ${JSON.stringify(line)}`
    : `tap ${tap}; checked ${line.checked}, P ${after && after.follow}, Amount row ${line.amountShown}; box mid ${line.boxMid.toFixed(1)} vs text mid ${line.textMid.toFixed(1)}, text left ${line.textLeft.toFixed(1)} vs box right ${line.boxRight.toFixed(1)}`);
  // leave the board as found
  if (line.checked) await realTap(T.follow);
  await setValue(T.select, 'none', 'change');
  await heightsSettled(null, 30000, 6000);
}
