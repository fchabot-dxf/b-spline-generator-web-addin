// Brick matrix group 'texture-relief': TERRAIN TEXTURE > Relief, Raised | Carved (Fred 2026-11-30, core/texture-relief.js) in
// the real app. Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
//   1. Fred's 0.25 in plate (carve depth + surface height TEXTURE_RELIEF_ROW.plateIn, Flat (no hills) on, strength 1):
//      Raised sits on the surface (lowest point >= it); a REAL tap on Carved (CDP mouse) -> P.textureRelief 'carved', the
//      board's highest point IS the surface height (Carved = surface - (gz - gzMin)), the cut spans what the raised grain
//      spans, the 3D changed -- read on the terrain stage (lastResult.baseHeights);
//   2. the main screen's Undo (a real tap) -> Raised again: the heights bit-identical to the raised board, its button marked;
//   3. Flat (no hills) off: the Relief row greys with its note, and Carved changes nothing on the hills (heights identical).
export const TEXTURE_RELIEF_ROW = {
  plateIn: 0.25, tolIn: 1e-4, // the heights are Float32
  carved: 'textureReliefBtn_carved', raised: 'textureReliefBtn_raised', undo: 'btnGlobalUndo',
  note: 'Applies with Flat (no hills) on',
  introducedBy: 'texture-relief',
};
export const rows = [];

let js, jsJSON, click, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, realTap;
export function bind(ctx) { ({ js, jsJSON, click, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, realTap } = ctx); }
export async function run() { await runTextureRelief(); }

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
// the Surface tab up and its panels open (the Relief buttons on screen for a real tap)
const OPEN_SURFACE = `(async()=>{ { const e=document.getElementById('sidebarTab_surface'), b=e&&e.closest('.sidebar-branch'); if (e && !(b && b.classList.contains('open'))) e.click(); } // a title tap TOGGLES: open only when closed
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
