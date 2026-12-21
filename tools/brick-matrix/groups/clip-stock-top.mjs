// Brick matrix group 'clip-stock-top': STOCK DIMENSIONS > Flatten above the stock top (Fred 2026-11-30, core/clip-stock-top.js)
// in the real app. Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
//   1. Fred's 0.25 in plate with the texture Raised at strength 4 (Carve Depth + Surface height CLIP_STOCK_TOP_ROW.plateIn, Flat
//      (no hills) on): the 3D rises above the stock top (the mesh's highest point, the board's over-the-stock report). A REAL tap
//      on the checkbox (CDP mouse) -> P.clipToStockTop, the 3D mesh's highest point AND the heights it was built from drop to
//      the Carve Depth, no point above it, the stock report clean;
//   2. the main screen's Undo (a real tap) -> off again: the heights bit-identical to the plate before, the checkbox clear.
export const CLIP_STOCK_TOP_ROW = {
  plateIn: 0.25, strength: 4, tolIn: 1e-6, // 0.25 is a float32 value: the cut sits on it exactly
  checkbox: 'clipToStockTop', undo: 'btnGlobalUndo', tab: 'sidebarTab_board',
  introducedBy: 'clip-stock-top',
};
export const rows = [];

let js, jsJSON, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, realTap;
export function bind(ctx) { ({ js, jsJSON, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, realTap } = ctx); }
export async function run() { await runClipStockTop(); }

// the 3D mesh's highest point (its position attribute, z) + the heights the preview was handed + the stock report + a digest
const READ = `(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); const { AppState } = await import('./main/app-state.js');
  const { getHeightStockReport } = await import('./core/stock.js');
  if (!r || !r.heights) return JSON.stringify(null);
  let hi = -Infinity, over = 0; for (const v of r.heights) { if (v > hi) hi = v; if (v > P.carveZ) over++; }
  const pv = AppState.preview, m = pv && pv._mesh, pos = m && m.geometry && m.geometry.attributes.position;
  let meshHi = -Infinity; if (pos) for (let i = 2; i < pos.array.length; i += 3) if (pos.array[i] > meshHi) meshHi = pos.array[i];
  let lastHi = -Infinity; if (pv && pv._lastHeights) for (const v of pv._lastHeights) if (v > lastHi) lastHi = v;
  const u = new Uint8Array(r.heights.buffer, r.heights.byteOffset, r.heights.byteLength); let h = 0x811c9dc5;
  for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  const b = (getHeightStockReport() || {}).board || null;
  return JSON.stringify({ hi, over, meshHi, lastHi, digest: h.toString(16), on: P.clipToStockTop, carveZ: P.carveZ,
    checked: document.getElementById('clipToStockTop')?.checked, boardOver: b ? b.count : null, boardMaxOver: b ? b.maxOver : null }); })()`;

async function runClipStockTop() {
  const T = CLIP_STOCK_TOP_ROW;
  const name1 = `Flatten above the stock top (real tap), ${T.plateIn} in plate raised x${T.strength}: the 3D top drops to ${T.plateIn}`;
  const name2 = 'Flatten above the stock top: Undo -> off, heights bit-identical to before';
  if (!(await exists(T.checkbox))) { for (const n of [name1, name2]) checkRow('clip-stock-top', n, false, '', T.introducedBy); return; }
  if (await editorOpen()) await apply();
  // the plate: Flat (no hills) on, surface + carve depth 0.25, Raised, strength 4 (the Surface tab's controls, set by value)
  await setValue('carveZ', T.plateIn, 'input'); await setValue('carveZ', T.plateIn, 'change');
  await js(`(()=>{ const c=document.getElementById('shapeFlat'); if (!c.checked) c.click(); const k=document.getElementById('clipToStockTop'); if (k.checked) k.click(); })()`);
  await setValue('surfaceHeightIn', T.plateIn, 'input'); await setValue('surfaceHeightIn', T.plateIn, 'change');
  await setValue('textureStrength', T.strength, 'input'); await setValue('textureStrength', T.strength, 'change');
  await js(`(()=>{ const b=document.getElementById('textureReliefBtn_raised'); if (b && !b.classList.contains('active')) b.click(); })()`);
  const z0 = await heightsSettled(null, 30000, 20000);
  const before = await jsJSON(READ);
  // the Board tab up, STOCK DIMENSIONS open: the checkbox on screen for a real tap
  await js(`(async()=>{ { const e=document.getElementById(${JSON.stringify(T.tab)}), b=e&&e.closest('.sidebar-branch'); if (e && !(b && b.classList.contains('open'))) e.click(); } // a title tap TOGGLES: open only when closed
    await new Promise((r) => setTimeout(r, 400));
    const h = document.querySelector('.panel-stock > .panel-header'); if (h && h.classList.contains('collapsed')) h.click();
    await new Promise((r) => setTimeout(r, 300));
    document.getElementById(${JSON.stringify(T.checkbox)})?.scrollIntoView({ block: 'center' }); // the label tap no longer scrolls an open branch: bring the box out from under the sticky actions
    await new Promise((r) => setTimeout(r, 300)); return 1; })()`);
  await sleep(600); // the last setting's undo step (core/history.js UNDO_COALESCE_MS) lands before the tap's own
  const tap = await realTap(T.checkbox);
  const z1 = await heightsSettled(z0, 30000, 20000);
  const after = await jsJSON(READ);
  const top = T.plateIn;
  const ok1 = tap === 'ok' && !!before && !!after && before.on === false && before.meshHi > top + 0.01 && before.boardOver > 0
    && after.on === true && after.checked === true && Math.abs(after.meshHi - top) <= T.tolIn && after.hi === top && after.lastHi === top
    && after.over === 0 && after.boardOver === 0 && after.boardMaxOver === 0 && z1 !== z0;
  const f = (v) => (typeof v === 'number' ? v.toFixed(4) : String(v));
  checkRow('clip-stock-top', name1, ok1, `tap ${tap}; 3D top ${f(before && before.meshHi)} -> ${f(after && after.meshHi)} (heights ${f(after && after.hi)}, handed ${f(after && after.lastHi)}), over ${before && before.over} -> ${after && after.over}, stock report ${before && before.boardOver} -> ${after && after.boardOver} pts, 3D ${z1 !== z0 ? 'changed' : 'UNCHANGED'}`);
  // Undo (a real tap on the main screen's button)
  await sleep(600);
  const u = await realTap(T.undo);
  await heightsSettled(z1, 30000, 20000);
  const back = await jsJSON(READ);
  const ok2 = u === 'ok' && !!back && back.on === false && back.checked === false && back.digest === before.digest;
  checkRow('clip-stock-top', name2, ok2, `undo ${u}; on ${back && back.on}, checked ${back && back.checked}, digest ${back && back.digest} vs before ${before && before.digest}`);
  // leave the board as found: off, Flat (no hills) off, strength 1
  await js(`(()=>{ const k=document.getElementById('clipToStockTop'); if (k.checked) k.click(); const c=document.getElementById('shapeFlat'); if (c.checked) c.click(); })()`);
  await setValue('textureStrength', 1, 'input'); await setValue('textureStrength', 1, 'change');
}
