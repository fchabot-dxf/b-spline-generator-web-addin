// Weekly boards: the headless app harness -- the repro probes' pattern (tools/repro/*_probe.mjs: tools/brick-matrix/serve.py
// from bspline-frame-builder/, headless Chrome via raw CDP, fresh storage, Math.random seeded), made reusable: one server
// and one Chrome for a whole batch, a fresh page load per board.
//
// A board is built through the app's OWN code only: the New board (cloud-project-manager.js newProject) or a saved project
// through the Load path (snapshot-manager.js applySnapshot), the sidebar's appliers (ui-bindings.js PARAM_APPLIERS, else
// param-manager.js applyParam), the Frame panel's edit (frame-panel.js editFrameNow), '+ Brick' (layer-stack.js
// FEATURE_TYPES.brick.add) and the Brick tab's setters (brick-panel.js). Each step waits for the app to be idle (no loading
// stage, no rebuild scheduled, the rebuild idle, the build count steady). The project is the app's own Save serializer
// (cloud-project-manager.js buildSnapshot), so a weekly board loads exactly like one Fred saved.
//
// Kills only the PIDs it started (taskkill /PID <pid> /T), deletes its own Chrome profile.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { portBusy } from '../brick-matrix/ports.mjs';
import { QUALITIES, recipeProblems, DEFAULT_RULES, normalizeRules, builtRuleViolations, CONTENT, CONTENT_PICK, CONTENT_TUNE, tuneRecipe, boardScore, bestState, placedContent } from './recipes.js';
import { MESH_PICK, cachedGet, meshFulfil } from './mesh-pick.js';

/** content id -> its page applier (recipes.js CONTENT apply), handed to the page's plan. */
const APPLY_OF = Object.fromEntries(CONTENT.map((c) => [c.id, c.apply]));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const H = '/b-spline-gen/html/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The two render views: an oblique 3/4 view from the front-left (Z up; Euler ZXY = [tilt about X, 0, turn about Z],
 *  the orbit controller's convention) and straight down (the 2D preview). */
export const VIEWS = Object.freeze({
  oblique: Object.freeze({ phi: 0.88, theta: -0.42 }),
  top: Object.freeze({ phi: 0, theta: 0 }),
});

async function freePort(from) {
  for (let p = from; p < from + 200; p++) if (!(await portBusy(p))) return p;
  throw new Error(`no free port from ${from}`);
}
function killTree(pid) {
  if (!pid) return;
  try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* already gone */ }
}

// ── page-side code (evaluated in the app page; only the app's own modules) ──────────────────────────────────────────────
const PAGE_LIB = String.raw`(() => {
  const H = ${JSON.stringify(H)};
  const imp = (p) => import(H + p);
  const W = {};
  W.toasts = [];
  W.idle = async () => {
    const [ls, sch, st] = await Promise.all([imp('core/loading-signal.js'), imp('core/engine/scheduler.js'), imp('core/state.js')]);
    return { stage: (ls.currentLoadingStage() || {}).id || null, scheduled: sch.isRebuildScheduled(), held: sch.isRebuildHeld(),
      gen: st.lastResultGeneration, booted: st.bootRestore.complete && !!(window.__preview && window.__preview._mesh) };
  };
  W.whenIdle = async () => { const e = await imp('core/engine/index.js'); await e.whenRebuildIdle(); return true; };
  // the toasts the app shows (warnings it reports while building)
  new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) {
    if (n.nodeType === 1 && n.parentElement && n.parentElement.id === 'cpmToastHost') W.toasts.push({ text: n.textContent, colour: n.style.background });
  } }).observe(document.documentElement, { childList: true, subtree: true });

  // ── CONTENT (recipes.js CONTENT: one applier per row's apply, each through the app's own code) ───────────────────────────
  // An item's at = [X, Y] board inches from the centre, +Y up (the Pixel feature's frame); the editor's frame is inches from
  // the top-left, y down (editor-emoji-burn.js boxPlacement), so ed(X, Y) converts. Each applier returns the stack item it
  // made ({ type, key }), for the card rows (W.setRow).
  const edPt = async ([X, Y]) => { const st = await imp('core/state.js'); return { x: X + st.P.widthIn / 2, y: st.P.heightIn / 2 - Y }; };
  const newVector = async () => {
    const ls = await imp('main/layer-stack.js');
    const key = await ls.FEATURE_TYPES.draw.add();
    if (!key) throw new Error('+ Vector made nothing');
    return { type: 'draw', key, layerId: key.replace(/^layer:/, '') };
  };
  const svgNum = (v) => +v.toFixed(4);
  W.CONTENT_APPLIERS = {
    // the icon library's pick: the Noto picture -> a Pixel image layer (a new Pixel feature: no Pixel is selected yet)
    pixelIcon: async (it) => {
      const [hp, noto] = await Promise.all([imp('main/height-panel.js'), imp('core/noto-emoji.js')]);
      const url = noto.notoEmojiSrc(it.emoji);
      const r = await hp.placeHeightIcon({ url, name: it.name || it.emoji, source: { library: 'noto', id: it.emoji, url, name: it.name || it.emoji } },
        { at: { x: it.at[0], y: it.at[1] }, sizeIn: it.sizeIn });
      if (!r || !r.ok) throw new Error('placeHeightIcon: ' + (r && r.reason));
      return { type: 'height', key: 'height:' + r.patch.id };
    },
    // '+ Pixel' then ONE stamp of a declared shape (the Stamp tool's own dab); 'brush' = this stamp's brush (height, hardness)
    pixelStamp: async (it) => {
      const [ls, hp] = await Promise.all([imp('main/layer-stack.js'), imp('main/height-panel.js')]);
      const key = await ls.FEATURE_TYPES.height.add();
      if (!key) throw new Error('+ Pixel made nothing');
      await hp.stampHeight(it.at, { shape: it.shape, sizeIn: it.sizeIn, rotation: it.rotation || 0 }, it.brush || {});
      await hp.whenHeightIdle();
      return { type: 'height', key };
    },
    // the Pixel Text tool's bake: the words in this device's font, a new Pixel feature
    pixelText: async (it) => {
      const hp = await imp('main/height-panel.js');
      const r = await hp.placeHeightText(it.text, it.at, { sizeIn: it.sizeIn, rotation: it.rotation || 0 });
      if (!r || !r.ok) throw new Error('placeHeightText: ' + (r && r.reason));
      return { type: 'height', key: 'height:' + r.patch.id };
    },
    // '+ Vector' then the SVG import of the stamp shape's declared outline (BRUSH_TIPS rings: circumradius 1, v up)
    vectorShape: async (it) => {
      const [brush, svgSrc] = await Promise.all([imp('core/height/brush.js'), imp('main/stamp/svg-source.js')]);
      const tip = brush.BRUSH_TIPS[it.shape];
      if (!tip || !tip.rings) throw new Error('no outline for shape ' + it.shape);
      const made = await newVector(), c = await edPt(it.at), s = it.sizeIn / 2 / (tip.circumR || 1);
      const d = tip.rings.map((ring) => 'M' + ring.map(([u, v]) => svgNum(c.x + u * s) + ' ' + svgNum(c.y - v * s)).join('L') + 'Z').join('');
      const ok = svgSrc.importSvgIntoLayer(window.svgEditor, '<svg xmlns="http://www.w3.org/2000/svg"><path d="' + d + '" fill="#000000" fill-rule="evenodd"/></svg>');
      if (!ok) throw new Error('importSvgIntoLayer refused the shape');
      return made;
    },
    // '+ Vector', an emoji text (the Text tool's element: editor-text-session.js startTextAt), then 'Burn in as Vector' (Noto)
    vectorEmoji: async (it) => {
      const burn = await imp('editor/editor-emoji-burn.js');
      const made = await newVector(), c = await edPt(it.at), ed = window.svgEditor, F = it.sizeIn;
      // the Noto cell is F square, its top EMOJI_FIT.ascentEm x F above the baseline: the cell's centre lands on the point
      const el = ed._sketchLayer.text(it.emoji).font({ family: 'Arial', size: F, anchor: 'middle' }).fill('#000000')
        .attr({ 'data-layer': made.layerId, x: c.x, y: c.y + (burn.EMOJI_FIT.ascentEm - burn.EMOJI_FIT.sizeEm / 2) * F });
      const r = await burn.burnEmojiText(ed, el, { target: 'vector', look: 'noto' });
      if (!r || !r.ok) throw new Error('burnEmojiText: ' + (r && r.reason));
      return made;
    },
    // the library sheet's Insert (main/stl-panel.js addStlFromLibrary) with the tile the app's own library code listed (Node
    // picked it: mesh-pick.js; its downloads are served from Node by the harness's request interception), then the Mesh's own
    // place / size fields (setStlField: the insert fits the model's longest side to half the board's short side) and its
    // 'Fit to carve depth' (the board's thickness rule)
    // the icon library's Openverse photo, placed as the sheet places a picked card (iconPlacement, resolved in Node: photo-pick.js);
    // its picture is served from Node by the request interception
    pixelPhoto: async (it) => {
      const hp = await imp('main/height-panel.js');
      if (!it.photo || !it.photo.placement) throw new Error('the photo is not resolved (generate.mjs resolvePhotos picks it)');
      const r = await hp.placeHeightIcon(it.photo.placement, { at: { x: it.at[0], y: it.at[1] }, sizeIn: it.sizeIn });
      if (!r || !r.ok) throw new Error('placeHeightIcon: ' + (r && r.reason));
      return { type: 'height', key: 'height:' + r.patch.id };
    },
    meshLibrary: async (it) => {
      const [sp, libs] = await Promise.all([imp('main/stl-panel.js'), imp('core/stl/libraries.js')]);
      if (!it.model) throw new Error('the Mesh model is not resolved (generate.mjs resolveMeshModels picks it)');
      const lib = libs.libraryById(it.model.source);
      if (!lib) throw new Error('unknown Mesh library ' + (it.model && it.model.source));
      const rec = await sp.addStlFromLibrary(it.model.tile, lib);
      if (!rec) throw new Error('addStlFromLibrary made nothing: ' + ((W.toasts[W.toasts.length - 1] || {}).text || (document.getElementById('stlStatus') || {}).textContent || 'no reason shown'));
      const P = W.st.P, half = 0.5 * Math.min(P.widthIn, P.heightIn);
      sp.setStlField('posX', it.at[0], rec.id);
      sp.setStlField('posY', it.at[1], rec.id);
      sp.setStlField('scale', +(it.sizeIn / half).toFixed(3), rec.id);
      return { type: 'stl', key: 'stl:' + rec.id, id: rec.id }; // 'Fit to carve depth' is its own step, once this is built

    },
    // '+ Vector' then the SVG import of a <text> in one of the editor's fonts (centred: about 0.35 em under the middle)
    vectorText: async (it) => {
      const svgSrc = await imp('main/stamp/svg-source.js');
      const made = await newVector(), c = await edPt(it.at), F = it.sizeIn;
      const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
      const ok = svgSrc.importSvgIntoLayer(window.svgEditor, '<svg xmlns="http://www.w3.org/2000/svg"><text x="' + svgNum(c.x) + '" y="' + svgNum(c.y + 0.35 * F)
        + '" font-family="' + esc(it.font || 'Georgia') + '" font-size="' + svgNum(F) + '" text-anchor="middle" fill="#000000">' + esc(it.text) + '</text></svg>');
      if (!ok) throw new Error('importSvgIntoLayer refused the text');
      return made;
    },
  };
  /** A card row of the stack item 'made' (main/layer-stack.js FEATURE_CARD_ROWS: 'seat', 'relief', 'soften'...) through its
   *  type's own setter -- what a tap on the open card does. */
  W.setRow = async (made, rowId, value) => {
    const ls = await imp('main/layer-stack.js');
    const item = ls.stackItems().find((i) => i.key === made.key || (made.layerId && i.type === made.type && (i.layers || []).some((l) => String(l.id) === String(made.layerId))));
    if (!item) throw new Error('no stack item for ' + made.key);
    const spec = ls.FEATURE_TYPES[item.type].rows[rowId];
    if (!spec || !spec.set) throw new Error(item.type + ' has no card row ' + rowId);
    await spec.set(item, value);
    return spec.get ? String(spec.get(ls.stackItems().find((i) => i.key === item.key) || item)) : null; // read back: what the row now shows
  };
  /** Soften edges (the card's row) on the item: every layer of a Vector (its row edits the selected one only), else the row. */
  W.setSoften = async (made, inches) => {
    if (made.type === 'draw') {
      const [ls, lay] = await Promise.all([imp('main/layer-stack.js'), imp('editor/layers.js')]);
      const item = ls.stackItems().find((i) => i.key === made.key);
      const recs = item ? (Array.isArray(item.layers) && item.layers.length ? item.layers : [item.ref]) : [];
      lay.setLayerStampField(window.svgEditor, recs.map((l) => l.id), 'edgeFilletRadius', inches);
      return String(inches);
    }
    return W.setRow(made, 'soften', inches);
  };
  /** The SHAPE of a set of cells (grid indices k, board inches, one cell added to each side): its axis box (wIn x hIn), its
   *  extent across its own main axis and the one along it (orientedIn: [long, short], the principal axes of the cell cloud --
   *  a diagonal sliver is thin here even when its axis box is fair, Ally 2026-12-30 Branta), and its area. */
  W.cellShape = (cells, nx, nz) => {
    const P = W.st.P, cw = P.widthIn / (nx - 1), ch = P.heightIn / (nz - 1), n = cells.length;
    if (!n) return null;
    const xs = cells.map((k) => -P.widthIn / 2 + (k % nx) * cw), ys = cells.map((k) => -P.heightIn / 2 + Math.floor(k / nx) * ch);
    let mx = 0, my = 0; for (let j = 0; j < n; j++) { mx += xs[j]; my += ys[j]; } mx /= n; my /= n;
    let cxx = 0, cyy = 0, cxy = 0; for (let j = 0; j < n; j++) { const dx = xs[j] - mx, dy = ys[j] - my; cxx += dx * dx; cyy += dy * dy; cxy += dx * dy; }
    const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy), ux = Math.cos(th), uy = Math.sin(th);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let j = 0; j < n; j++) {
      const a = xs[j] * ux + ys[j] * uy, b = -xs[j] * uy + ys[j] * ux;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
      x0 = Math.min(x0, xs[j]); x1 = Math.max(x1, xs[j]); y0 = Math.min(y0, ys[j]); y1 = Math.max(y1, ys[j]);
    }
    const cell = Math.abs(cw * ux) + Math.abs(ch * uy), cellB = Math.abs(cw * uy) + Math.abs(ch * ux); // one cell, projected on each axis
    const da = a1 - a0 + cell, db = b1 - b0 + cellB, wIn = x1 - x0 + cw, hIn = y1 - y0 + ch, r3 = (v) => +v.toFixed(3);
    return { wIn: r3(wIn), hIn: r3(hIn), longIn: r3(Math.max(wIn, hIn)), shortIn: r3(Math.min(wIn, hIn)),
      orientedIn: [r3(Math.max(da, db)), r3(Math.min(da, db))], areaIn2: +(n * cw * ch).toFixed(4), cells: n };
  };
  /** The shape of the cells the pending item changed (|delta| > 0.01 in) so far (W.cellShape), or null. */
  W.footprintOf = (p) => {
    const r = W.st.lastResult;
    if (!p || !p.before || !r || !r.heights || r.heights.length !== p.before.length) return null;
    const cells = [];
    for (let k = 0; k < r.heights.length; k++) if (Math.abs(r.heights[k] - p.before[k]) > 0.01) cells.push(k);
    return W.cellShape(cells, r.nx, r.nz);
  };
  // the MEASURE (design question: does the noise swamp the content?): the heights just before an item and once the app has
  // settled after it; the cells it changed (|delta| > 0.01 in) are its real footprint, wherever it landed
  W.measures = [];
  let _pending = null;
  W.startMeasure = (i, it) => { W.finishMeasure(); const r = W.st && W.st.lastResult; _pending = r && r.heights ? { i, it, before: Float32Array.from(r.heights), nx: r.nx, nz: r.nz, gen: W.st.lastResultGeneration } : { i, it, before: null }; };
  W.finishMeasure = () => {
    if (!_pending) return;
    const p = _pending; _pending = null;
    W._lastBefore = p.before; // the heights before the item (a re-seat measures again from them)
    const r = W.st.lastResult, P = W.st.P;
    if (!p.before || !r || !r.heights || r.heights.length !== p.before.length) { W.measures.push({ i: p.i, content: p.it.content, error: 'no comparable heights', diag: p.diag || null }); return; }
    const nx = r.nx, nz = r.nz, cells = [];
    for (let k = 0; k < r.heights.length; k++) { const d = r.heights[k] - p.before[k]; if (Math.abs(d) > 0.01) cells.push(k); }
    const q = (arr, f) => { if (!arr.length) return null; const a = Float64Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.floor(f * (a.length - 1)))]; };
    const r4 = (v) => (v == null || !Number.isFinite(v) ? null : +v.toFixed(4));
    const out = { i: p.i, content: p.it.content, what: (p.it.query ? p.it.query + ' photo' : null) || p.it.emoji || p.it.shape || p.it.text || (p.it.model && p.it.model.title) || null, seat: p.it.seat || null,
      seatRead: p.seatRead ?? null, at: p.it.at, sizeIn: p.it.sizeIn, gridCells: cells.length, cellIn: r4(P.widthIn / (nx - 1)),
      ...(p.reseated ? { reseated: p.reseated } : {}), ...(p.footprint ? { footprint: p.footprint } : {}), ...(p.turn ? { turn: p.turn } : {}),
      ...(p.softenRead != null ? { softenRead: p.softenRead } : {}) };
    // an item that changed nothing: what the app says about it (its pass errors, its record, the editor's state), for the review
    if (!cells.length) { out.signalIn = 0; out.diag = p.diag || null; W.measures.push(out); return; }
    const xOf = (k) => -P.widthIn / 2 + (k % nx) * P.widthIn / (nx - 1), yOf = (k) => -P.heightIn / 2 + Math.floor(k / nx) * P.heightIn / (nz - 1);
    // the best plane through z over the cells: its tilt and what is left round it (the grain)
    const plane = (z) => {
      let sx = 0, sy = 0, sz = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0; const n = cells.length;
      for (const k of cells) { const x = xOf(k), y = yOf(k), v = z[k]; sx += x; sy += y; sz += v; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * v; syz += y * v; }
      const mx = sx / n, my = sy / n, mz = sz / n, cxx = sxx / n - mx * mx, cyy = syy / n - my * my, cxy = sxy / n - mx * my, cxz = sxz / n - mx * mz, cyz = syz / n - my * mz;
      const det = cxx * cyy - cxy * cxy, b = Math.abs(det) > 1e-12 ? (cxz * cyy - cyz * cxy) / det : 0, c = Math.abs(det) > 1e-12 ? (cyz * cxx - cxz * cxy) / det : 0;
      const resid = cells.map((k) => z[k] - (mz + b * (xOf(k) - mx) + c * (yOf(k) - my)));
      return { tilt: Math.hypot(b, c), grain: q(resid, 0.95) - q(resid, 0.05) };
    };
    const delta = cells.map((k) => Math.abs(r.heights[k] - p.before[k])), before = cells.map((k) => p.before[k]);
    const pb = plane(p.before), pa = plane(r.heights), n = cells.length;
    Object.assign(out, {
      centroid: [r4(cells.reduce((s, k) => s + xOf(k), 0) / n), r4(cells.reduce((s, k) => s + yOf(k), 0) / n)],
      areaIn2: r4(n * (P.widthIn / (nx - 1)) * (P.heightIn / (nz - 1))),
      // its footprint's box on the board (inches, one cell added): what a viewer sees of its size
      extentIn: [r4(Math.max(...cells.map(xOf)) - Math.min(...cells.map(xOf)) + P.widthIn / (nx - 1)), r4(Math.max(...cells.map(yOf)) - Math.min(...cells.map(yOf)) + P.heightIn / (nz - 1))],
      // its extent along / across its own main axis (recipes.js smallOf: the size rule reads the short one)
      orientedIn: W.cellShape(cells, nx, nz).orientedIn,
      signalIn: r4(q(delta, 0.95)), signalMedianIn: r4(q(delta, 0.5)),
      // the hills under it, as they were: their range, the grain left after the best plane, their tilt
      hillsRangeIn: r4(q(before, 0.95) - q(before, 0.05)), grainRangeIn: r4(pb.grain), tiltInPerIn: r4(pb.tilt),
      // the same plane fit AFTER: a Flat emboss levels it (tilt -> 0); Smooth / Textured keep the hills' tilt
      afterTiltInPerIn: r4(pa.tilt), afterGrainRangeIn: r4(pa.grain),
    });
    out.signalOverHills = out.hillsRangeIn > 0 ? r4(out.signalIn / out.hillsRangeIn) : null;
    out.signalOverGrain = out.grainRangeIn > 0 ? r4(out.signalIn / out.grainRangeIn) : null;
    W.measures.push(out);
  };
  /** What the app says about the item just made (stored with its measure; read when it changed nothing): its pass errors, its
   *  record, whether the editor is open, the stack order. */
  W.diagOf = async (made) => {
    const [ls, hl, sl] = await Promise.all([imp('main/layer-stack.js'), imp('core/height/layer.js'), imp('core/stl/layer.js').catch(() => null)]);
    const P = W.st.P, hist = await imp('core/history.js');
    const rec = made && made.type === 'height' ? (P.heightLayers || []).find((x) => x && 'height:' + x.id === made.key)
      : made && made.type === 'stl' ? (P.stlLayers || []).find((x) => x && 'stl:' + x.id === made.key) : null;
    const brief = rec ? { enabled: rec.enabled, visible: rec.visible, blend: rec.blend, raise: rec.raise, position: rec.position, sizeIn: rec.sizeIn, scale: rec.scale,
      layers: Array.isArray(rec.layers) ? rec.layers.map((l) => ({ kind: l.kind, visible: l.visible, opacity: l.opacity })) : null } : null;
    return { made, record: brief, heightErrors: hl.getHeightErrors ? hl.getHeightErrors() : null, stlErrors: sl && sl.getStlErrors ? sl.getStlErrors() : null,
      editorOpen: !!hist.isEditorOpen(), stack: ls.stackItems().map((i) => i.key), layerOrder: P.layerOrder || null,
      toasts: W.toasts.slice(-3) };
  };
  imp('core/state.js').then((st) => { W.st = st; });
  /** The applier names by content id (recipes.js CONTENT), set by the plan. */
  W.applyOf = {};

  /** The recipe as a list of steps, each one app action (the harness waits for idle between them). */
  W.plan = (recipe, quality, baseSnap, applyOf = {}, opts = {}) => {
    W.applyOf = applyOf;
    const readOverHills = Number(opts.readOverHills) || 0;
    const minSizeIn = Number(opts.minSizeIn) || 0, rooms = Array.isArray(opts.rooms) ? opts.rooms : []; // each item's room (placement.js at scale 1)
    const steps = [];
    steps.push(['base', async () => {
      const [cpm, dirty] = await Promise.all([imp('main/cloud-project-manager.js'), imp('core/dirty.js')]);
      dirty.markClean(); // a fresh page: nothing to lose (newProject asks only when dirty)
      if (baseSnap) {
        const sm = await imp('main/snapshot-manager.js');
        await sm.applySnapshot(cpm.unpackPoints(JSON.parse(JSON.stringify(baseSnap))), window.__preview, { source: 'load', historyLabel: 'Weekly base' });
      } else {
        await cpm.newProject();
      }
    }]);
    const applyKey = async (k, v) => {
      const [st, ui, pm] = await Promise.all([imp('core/state.js'), imp('main/ui-bindings.js'), imp('main/param-manager.js')]);
      if (!(k in st.DEFAULT)) throw new Error('unknown board key ' + k);
      return (ui.PARAM_APPLIERS[k] || pm.applyParam)(k, v);
    };
    if (recipe.board) {
      steps.push(['board width', () => applyKey('widthIn', recipe.board.widthIn)]);
      steps.push(['board height', () => applyKey('heightIn', recipe.board.heightIn)]);
    }
    // every weekly board has frame bars (Fred): the template, its bars on (frame-bars.js: absent / true = built)
    steps.push(['frame', async () => (await imp('main/frame-panel.js')).editFrameNow({ templateId: recipe.frame, params: {}, bars: true }, 'Weekly frame')]);
    // the filter first: a filter pick carries its own shared sliders (scale, strength...: tweaks-ui.js switchFilterShared), which
    // the recipe's own values then override, whatever order the JSON lists them in
    const params = Object.entries(recipe.params || {}).sort((a, b) => (b[0] === 'noiseType') - (a[0] === 'noiseType'));
    for (const [k, v] of params) steps.push(['param ' + k, () => applyKey(k, v)]);
    if (quality.spacing) steps.push(['preview resolution', () => applyKey('spacing', String(quality.spacing))]);
    const b = recipe.bricks;
    if (b) {
      steps.push(['+ Brick', async () => (await imp('main/layer-stack.js')).FEATURE_TYPES.brick.add()]);
      const bp = () => imp('main/brick-panel.js');
      if (b.seed != null) steps.push(['brick seed', async () => (await bp()).setSeed(b.seed)]);
      if (b.wall) steps.push(['wall ' + b.wall, async () => (await bp()).setWallPattern(b.wall)]);
      if (b.framePreset) steps.push(['brick frame ' + b.framePreset, async () => {
        const m = await bp();
        if (b.framePreset !== 'none') m.requestLay('frame'); // the preset chip's own pick (renderFramePresetList): a pick lays the frame
        m.setFrameBandPreset(b.framePreset);
      }]);
      for (const [kind, id] of Object.entries(b.set || {})) steps.push(['brick type ' + kind, async () => (await bp()).selectSet(id, 'generate', [kind])]);
      for (const [kind, len] of Object.entries(b.size || {})) steps.push(['brick size ' + kind, async () => (await bp()).setBrickSize(len, 'generate', kind)]);
      if (b.finish) steps.push(['finish ' + b.finish, async () => (await bp()).setFinish(b.finish)]);
      if ('corners' in b) steps.push(['corners', async () => (await bp()).setFrameQuoin(b.corners || null)]);
    }
    // the extra feature types ('+ Lattice'...: the type's own add, its own defaults), then the content items (recipes.js
    // CONTENT, one applier each), each one settled and measured (W.measureContent: what it changed in the heights)
    // '+ Lattice' opens the 2D editor on its row (layer-stack.js openEditorTab); Fred then taps Apply to come back: the same here
    // (editor-text-session.js endEditorSession commit), so what follows is built on the main board, not inside an open session
    for (const f of recipe.features || []) steps.push(['+ ' + f.type, async () => {
      W.finishMeasure();
      await (await imp('main/layer-stack.js')).FEATURE_TYPES[f.type].add();
      if ((await imp('core/history.js')).isEditorOpen() && window.svgEditor) await (await imp('editor/editor-text-session.js')).endEditorSession(window.svgEditor, { commit: true });
    }]);
    for (const [i, it] of (recipe.content || []).entries()) {
      steps.push(['content ' + (i + 1) + ' ' + it.content, async () => {
        const run = W.CONTENT_APPLIERS[W.applyOf[it.content]];
        if (!run) throw new Error('no applier for content ' + it.content);
        W.startMeasure(i, it);
        const made = await run(it);
        if (it.seat) _pending.seatRead = await W.setRow(made, 'seat', it.seat);
        // the tuning's one lever on an item (recipes.js tuneRecipe): Soften edges, only to cure a through spot (a hole) in it
        if (Number(it.softenIn) > 0) _pending.softenRead = await W.setSoften(made, Number(it.softenIn));
        _pending.diag = await W.diagOf(made);
        W._made = made;
      }]);
      // a Mesh: the app's 'Fit to carve depth' (main/stl-panel.js fitStlToCarveDepth reads the BUILT surface under it, so it runs
      // once the insert has settled): its top at the stock top, never over the board's thickness
      // a Mesh is sized by its FOOTPRINT on the board (what it changed in the heights), not its longest 3D side: the insert fits
      // the model's longest side, so a standing model came out a few cells wide (Ally 2026-12-30: goats of 11 / 16 cells).
      // Its BEST orientation first (Ally rerun 2026-12-30: a goat 1.20 x 0.09 in, standing): the library's pose as inserted or
      // the app's Lay flat (main/stl-panel.js layFlatRotationOf, Edit base model's own rule), whichever footprint is the less
      // slender (its short side across its own axis over its box's long side); then its scale so the box's long side is the
      // item's sizeIn, and, when its short side (oriented) or its area (a minSizeIn square's) is still short, larger up to its
      // room (placement.js at scale 1); a model that cannot reach it is marked small (the tuning swaps it for another)
      const isMesh = W.applyOf[it.content] === 'meshLibrary';
      const stlRec = () => (W.st.P.stlLayers || []).find((x) => x && W._made && x.id === W._made.id);
      if (isMesh) steps.push(['content ' + (i + 1) + ' lay flat', async () => {
        const p = _pending, fp = W.footprintOf(p), rec = stlRec();
        if (!p || !fp || !rec) return;
        const sp = await imp('main/stl-panel.js');
        const from = { x: 0, y: 0, z: 0, ...(rec.rotation || {}) };
        let to;
        try { to = sp.layFlatRotationOf(rec); } catch (e) { p.pose = { inserted: fp, layFlatError: String(e && e.message || e) }; return; }
        p.pose = { inserted: fp, from, layFlat: to };
        if (['x', 'y', 'z'].every((a) => Math.abs((to[a] || 0) - (from[a] || 0)) < 0.05)) { p.pose.same = true; return; }
        sp.setStlField('rotX', to.x, rec.id); sp.setStlField('rotY', to.y, rec.id); sp.setStlField('rotZ', to.z, rec.id);
      }]);
      if (isMesh) steps.push(['content ' + (i + 1) + ' pose', async () => {
        const p = _pending, rec = stlRec();
        if (!p || !p.pose || !p.pose.layFlat || p.pose.same || !rec) { if (p && p.pose) p.pose.kept = 'inserted'; return; }
        const flat = W.footprintOf(p), ins = p.pose.inserted, slender = (f) => (f ? f.orientedIn[1] / f.longIn : -1);
        p.pose.laidFlat = flat;
        if (slender(flat) >= slender(ins)) { p.pose.kept = 'layFlat'; return; }
        p.pose.kept = 'inserted';
        const sp = await imp('main/stl-panel.js'), f = p.pose.from;
        sp.setStlField('rotX', f.x, rec.id); sp.setStlField('rotY', f.y, rec.id); sp.setStlField('rotZ', f.z, rec.id);
      }]);
      // an idea's turn (ideas.js turnDeg): about the BOARD's normal, after the pose -- the record's rotation is R = Rz * Ry * Rx
      // (core/stl/orient.js), so adding to Around Z (turn) turns the laid model in the board's plane
      if (isMesh && Number(it.turnDeg)) steps.push(['content ' + (i + 1) + ' turn', async () => {
        const rec = stlRec();
        if (!rec) return;
        const z = (((Number((rec.rotation || {}).z) || 0) + Number(it.turnDeg) + 180) % 360 + 360) % 360 - 180;
        (await imp('main/stl-panel.js')).setStlField('rotZ', z, rec.id);
        if (_pending) _pending.turn = { deg: Number(it.turnDeg), rotZ: z };
      }]);
      if (isMesh) steps.push(['content ' + (i + 1) + ' size', async () => {
        const p = _pending, rec = stlRec(), fp = W.footprintOf(p);
        if (!p || !fp || !rec) return;
        const room = Number(rooms[i]) > 0 ? Math.max(Number(rooms[i]), it.sizeIn) : it.sizeIn;
        let factor = it.sizeIn / fp.longIn, small = false;
        const need = minSizeIn > 0 ? Math.max(minSizeIn / fp.orientedIn[1], Math.sqrt(minSizeIn * minSizeIn / fp.areaIn2)) : 0;
        if (factor < need) { factor = Math.min(need, room / fp.longIn); small = factor < need - 1e-6; }
        const cur = Number(rec.scale) || 1;
        p.footprint = { longIn: fp.longIn, shortIn: fp.shortIn, orientedIn: fp.orientedIn, areaIn2: fp.areaIn2, cells: fp.cells, factor: +factor.toFixed(3), scaleFrom: cur,
          roomIn: +room.toFixed(3), pose: p.pose ? p.pose.kept || null : null, ...(small ? { small: true } : {}) };
        if (Math.abs(factor - 1) < 0.05) return;
        (await imp('main/stl-panel.js')).setStlField('scale', +(cur * factor).toFixed(4), rec.id);
      }]);
      // a Pixel / Vector item that does not read over the hills under it (signal < readOverHills x their range: CONTENT_PICK) is
      // seated Flat emboss (one level plane: the clearest seat) and measured again; the board's recipe records the seat
      if (W.applyOf[it.content] !== 'meshLibrary' && readOverHills > 0) steps.push(['content ' + (i + 1) + ' reads', async () => {
        W.finishMeasure();
        const m = W.measures[W.measures.length - 1];
        if (!m || m.i !== i || !(m.gridCells > 0) || m.signalOverHills == null || m.signalOverHills >= readOverHills || it.seat === 'flat' || !W._made) return;
        const seatRead = await W.setRow(W._made, 'seat', 'flat');
        W.measures.pop();
        _pending = { i, it: { ...it, seat: 'flat' }, before: W._lastBefore, seatRead, reseated: { from: it.seat || null, overHills: m.signalOverHills },
          softenRead: m.softenRead ?? null };
      }]);
      if (W.applyOf[it.content] === 'meshLibrary' && it.fitDepth !== false) steps.push(['content ' + (i + 1) + ' fit depth', async () => {
        const ok = (await imp('main/stl-panel.js')).fitStlToCarveDepth(W._made && W._made.id);
        if (_pending) _pending.fitDepth = ok;
      }]);
    }
    // the board / frame / param writes go in one go (each is a plain applier call; the app coalesces their rebuild), the app
    // settles once after the last of them; '+ Brick', every brick setter (each one commits a re-lay), every extra feature and
    // every content item settle one by one
    const firstBrick = steps.findIndex((s) => s[0] === '+ Brick' || /^(content |\+ )/.test(s[0]));
    const lastPlain = (firstBrick < 0 ? steps.length : firstBrick) - 1;
    W.steps = steps;
    W.applyKey = applyKey;
    return steps.map((s, i) => ({ name: s[0], wait: i === 0 || i >= lastPlain }));
  };
  W.runStep = async (i) => { await W.steps[i][1](); return true; };
  /** One board key through the same applier as the plan's own steps (the thickness fit lowers carveZ with it). */
  W.setParam = async (k, v) => { await W.applyKey(k, v); return true; };

  /** The app's own Save serializer. */
  W.project = async () => JSON.stringify(await (await imp('main/cloud-project-manager.js')).buildSnapshot());
  /** Load a saved project through the Load path (the round trip). */
  W.load = async (snap) => {
    const [cpm, sm, dirty] = await Promise.all([imp('main/cloud-project-manager.js'), imp('main/snapshot-manager.js'), imp('core/dirty.js')]);
    dirty.markClean();
    await sm.applySnapshot(cpm.unpackPoints(snap), window.__preview, { source: 'load', historyLabel: 'Weekly round trip' });
    return true;
  };
  const fnv = (arr, scale) => { let h = 2166136261; for (let i = 0; i < arr.length; i++) { h ^= Math.round(arr[i] * scale) | 0; h = Math.imul(h, 16777619) >>> 0; } return arr.length + ':' + h.toString(16); };
  /** The build's fingerprint: the carved heights and the drawn 3D mesh. */
  W.hash = async () => {
    const st = await imp('core/state.js');
    const r = st.lastResult, m = window.__preview && window.__preview._mesh;
    return { heights: r && r.heights ? fnv(r.heights, 1e4) : null, mesh: m ? fnv(m.geometry.attributes.position.array, 1e3) : null };
  };
  /** What the review needs to know: the settings, the carve range, the app's own warnings and thin spots. */
  W.facts = async () => {
    const [st, bp, fr, ls] = await Promise.all([imp('core/state.js'), imp('main/brick-panel.js'), imp('core/frame-record.js'), imp('main/layer-stack.js')]);
    W.finishMeasure(); // the last content item's measure (the app has settled since)
    // the board's features by type (the layer stack's own items): what Fred's content rule is checked on
    const features = {};
    for (const it of ls.stackItems()) features[it.type] = (features[it.type] || 0) + 1;
    const P = st.P, r = st.lastResult;
    let lo = Infinity, hi = -Infinity;
    if (r && r.heights) for (const v of r.heights) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const spots = window.__preview && window.__preview._visibleWorstPts ? window.__preview._visibleWorstPts() : [];
    const bs = P.brickSettings || {};
    const ed = window.svgEditor;
    const brickLayers = ed && ed._layers ? ed._layers.filter((l) => l && l.brickKind).map((l) => ({ kind: l.brickKind, name: l.name })) : [];
    const textOf = (w) => { if (typeof w.text === 'string') return w.text; try { return w.text({ bandsReduced: bp.lastBandsReduced(), blocksSkipped: [] }); } catch (_) { return null; } };
    const warnings = (bp.currentLayWarnings ? bp.currentLayWarnings() : []).map((w) => ({ id: w.id, text: textOf(w) }));
    const finish = bp.finishOf ? bp.finishOf(bs) : null;
    return {
      settings: {
        widthIn: P.widthIn, heightIn: P.heightIn, carveZ: P.carveZ, spacing: P.spacing, seed: P.seed, noiseType: P.noiseType,
        symmetry: P.symmetry, scale: P.scale, peakShape: P.peakShape, density: P.density, clustering: P.clustering, mapZoom: P.mapZoom,
        anatomy: P.anatomy, plant: P.plant, backMode: P.backMode, frameTemplate: P.frame ? P.frame.templateId : null, frameBars: !!(P.frame && P.frame.templateId) && fr.frameBarsOn(P.frame),
        bricks: brickLayers.length ? { layers: brickLayers, wall: bs.pattern, framePreset: bs.frameBandPreset, setIds: bs.setIds || null,
          sizes: bs.brickSizes || null, finish: finish ? finish.id : 'custom', corners: bs.frameQuoin || null, seed: bs.seed, reliefIn: bs.reliefIn } : null,
      },
      carve: { minIn: Number.isFinite(lo) ? +lo.toFixed(4) : null, maxIn: Number.isFinite(hi) ? +hi.toFixed(4) : null, carveZ: P.carveZ },
      thickness: W.thickness(P),
      thinSpots: { total: spots.length, through: spots.filter((p) => p && p.kind === 'through').length, thin: spots.filter((p) => !p || p.kind !== 'through').length,
        // where each through spot is (board inches, +Y up: the measure's frame) and how far past the back: the tuning finds its item
        throughAt: spots.filter((p) => p && p.kind === 'through').map((p) => ({ x: +p.x.toFixed(3), y: +p.y.toFixed(3), pastIn: +Number(p.actual).toFixed(4) })) },
      features, contentMeasures: W.measures.slice(),
      warnings, bandsReduced: bp.lastBandsReduced ? bp.lastBandsReduced() : null,
      toasts: W.toasts.slice(),
    };
  };
  /** The board's thickness as BUILT (Fred's rule: never over thicknessIn.max): the stock's carve depth, or the built panel's
   *  highest point when it reaches higher (the carved body + the panel's rim / wall meshes), down to the stock bottom (0) or the
   *  flat base's drop under it (Back = Flat / Rim, flatBaseDropIn). MEASURED 2026-12-29: the wood frame bars ('frame-bars')
   *  are their own pieces (z -1 .. 0.8 on T1), not the board, so they are reported apart; the shell back dips ~0.05 in
   *  under z 0 (build-thicken-data.js: kept as is), inside the stock, so the bottom is the stock's, not that dip. */
  /** The preview's selection / placement overlays, the list the app's own snapshot hides (core/preview/index.js getSnapshot: the
   *  Mesh placement ghost, its meet line, the gizmo, the selection outline): never part of the board, never in a render. MEASURED
   *  2026-12-30 (Ally): the ghost and gizmo of a just-inserted Mesh stood 2.6 in over the board, read as its thickness. */
  W.overlays = () => { const p = window.__preview; return [...(p._stlGhosts || []), ...(p._stlMeetLines || []), ...((p._stlGizmo && p._stlGizmo.sceneObjects()) || []), ...(p._selOutlineMeshes || [])].filter((o) => o && o.visible); };
  W.withoutOverlays = (fn) => { const hidden = W.overlays(); for (const o of hidden) o.visible = false; try { return fn(); } finally { for (const o of hidden) o.visible = true; } };
  W.thickness = (P) => W.withoutOverlays(() => {
    const p = window.__preview, T = p._THREE, panel = new T.Box3(), bars = new T.Box3();
    const grid = p._groundGrid && p._groundGrid._group;
    const isUnder = (o, g) => { for (let x = o; x; x = x.parent) if (x === g) return true; return false; };
    p._scene.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry || (grid && isUnder(o, grid))) return;
      (o.name === 'frame-bars' ? bars : panel).expandByObject(o);
    });
    const carveZ = Number(P.carveZ);
    const drop = P.backMode === 'flat' || P.backMode === 'rim' ? Math.max(0, Number(P.flatBaseDropIn) || 0) : 0;
    const top = Math.max(carveZ, panel.max.z);
    const r4 = (v) => (Number.isFinite(v) ? +v.toFixed(4) : null);
    return { carveZ, panelTopZ: r4(panel.max.z), panelBottomZ: r4(panel.min.z), baseDropIn: drop, measuredIn: r4(top + drop),
      frameBarsZ: bars.isEmpty() ? null : [r4(bars.min.z), r4(bars.max.z)] };
  });
  /** A render of the live scene from a view, fitted to the board's box, at w x h (PNG data URL); the camera is put back. */
  W.render = (w, h, view) => W.withoutOverlays(() => W.renderAll(w, h, view));
  W.renderAll = (w, h, view) => {
    const p = window.__preview, T = p._THREE, cam = p._camera, ren = p._renderer;
    const box = new T.Box3();
    if (p._mesh) box.expandByObject(p._mesh);
    for (const m of p._frameMeshes || []) box.expandByObject(m);
    const c = box.getCenter(new T.Vector3()), half = box.getSize(new T.Vector3()).multiplyScalar(0.5);
    const q = new T.Quaternion().setFromEuler(new T.Euler(view.phi, 0, view.theta, 'ZXY'));
    const right = new T.Vector3(1, 0, 0).applyQuaternion(q), up = new T.Vector3(0, 1, 0).applyQuaternion(q);
    const reach = (a) => Math.abs(a.x) * half.x + Math.abs(a.y) * half.y + Math.abs(a.z) * half.z;
    const aspect = w / h, hh = Math.max(reach(up), reach(right) / aspect) * 1.05;
    const saved = { pos: cam.position.clone(), q: cam.quaternion.clone(), l: cam.left, r: cam.right, t: cam.top, b: cam.bottom, cw: p._canvas.width, ch: p._canvas.height };
    const grid = p._groundGrid && p._groundGrid._group, gridVis = grid ? grid.visible : null;
    if (grid) grid.visible = false;
    cam.quaternion.copy(q);
    cam.position.copy(c).add(new T.Vector3(0, 0, 200).applyQuaternion(q));
    cam.left = -hh * aspect; cam.right = hh * aspect; cam.top = hh; cam.bottom = -hh;
    cam.updateProjectionMatrix();
    ren.setSize(w, h, false);
    ren.render(p._scene, cam);
    const url = ren.domElement.toDataURL('image/png');
    ren.setSize(saved.cw, saved.ch, false);
    cam.position.copy(saved.pos); cam.quaternion.copy(saved.q);
    cam.left = saved.l; cam.right = saved.r; cam.top = saved.t; cam.bottom = saved.b; cam.updateProjectionMatrix();
    if (grid) grid.visible = gridVis;
    p._needsRender = true;
    return url;
  };
  window.__weekly = W;
  return true;
})()`;

/** The keys two saved projects differ on (P's keys as "P.<key>", the thumbnail ignored): [] = the same project. */
export function projectDiff(a, b) {
  const out = [];
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    if (k === 'thumbnail') continue;
    if (k === 'P') { for (const pk of new Set([...Object.keys(a.P || {}), ...Object.keys(b.P || {})])) if (!same(a.P[pk], b.P[pk])) out.push(`P.${pk}`); }
    else if (!same(a[k], b[k])) out.push(k);
  }
  return out;
}

/** Start the server + Chrome; returns the harness. `log` gets one line per event. */
export async function openHarness({ log = () => {}, httpPort = 8990, cdpPort = 9590, cacheDir = null } = {}) {
  const hp = await freePort(httpPort), cp = await freePort(cdpPort);
  const profile = mkdtempSync(path.join(os.tmpdir(), 'weekly-boards-chrome-'));
  const serverLog = openSync(path.join(profile, '..', `weekly-boards-serve-${hp}.log`), 'a');
  const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), String(hp)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: ['ignore', serverLog, serverLog], windowsHide: true });
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${cp}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  log(`server pid ${server.pid} :${hp}, chrome pid ${chrome.pid} :${cp}`);
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    try { ws && ws.close(); } catch { /* */ }
    killTree(chrome.pid); killTree(server.pid);
    for (let i = 0; i < 5; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch { execFileSync('cmd', ['/c', 'ping -n 2 127.0.0.1 >nul'], { windowsHide: true }); } }
  };
  process.on('exit', close);
  const url = `http://127.0.0.1:${hp}${H}bspline_gen_palette.html`;

  let wsUrl;
  for (let i = 0; i < 80 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${cp}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* */ } if (!wsUrl) await sleep(250); }
  if (!wsUrl) { close(); throw new Error('no Chrome DevTools endpoint'); }
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0; const pend = new Map(); const pageErrors = [];
  // the Mesh libraries' requests (every STL_LIBRARIES host: mesh-pick.js MESH_PICK.hosts) are served from NODE: downloaded once
  // with the tool's own user agent, cached under the run's out folder, handed to the page as the answer (the Smithsonian
  // probes' fixture pattern) -- the app's own Mesh import runs unchanged. `served` = this board's downloads (its facts).
  const meshDir = cacheDir || path.join(profile, 'mesh-cache');
  const served = [];
  const servePaused = async (params) => {
    try {
      const f = await meshFulfil(params.requestId, params.request, (url) => cachedGet(url, meshDir));
      if (f.served) { served.push(f.served); log(`  served ${f.served.status} ${f.served.cached ? 'cache' : 'download'} ${(f.served.bytes / 1e6).toFixed(2)} MB ${f.served.url}`); }
      ws.send(JSON.stringify({ id: ++id, method: 'Fetch.fulfillRequest', params: f.params }));
    } catch (e) {
      served.push({ url: params.request.url, error: (e && e.message) || String(e) });
      log(`  serve FAILED ${params.request.url}: ${(e && e.message) || e}`);
      ws.send(JSON.stringify({ id: ++id, method: 'Fetch.failRequest', params: { requestId: params.requestId, errorReason: 'Failed' } }));
    }
  };
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
    if (m.method === 'Fetch.requestPaused') { servePaused(m.params); return; }
    if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
    else if (m.method === 'Runtime.exceptionThrown') pageErrors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').split('\n')[0]);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error((r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text || 'page error').split('\n')[0]);
    return r.result?.result?.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  // served from Node: every Mesh library host, plus (per build) the exact pictures a recipe's Pixel photos load (photo-pick.js)
  const intercept = (recipe) => send('Fetch.enable', { patterns: [...MESH_PICK.hosts.map((h) => `https://${h}/*`),
    ...((recipe && recipe.content) || []).filter((it) => it && it.content === 'pixel-photo' && it.photo && it.photo.url).map((it) => it.photo.url)]
    .map((urlPattern) => ({ urlPattern, requestStage: 'Request' })) });
  await intercept(null);
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  /** Wait until the app is idle: no loading stage, no rebuild scheduled or held, the build count steady twice. */
  async function settle({ timeoutMs = 180000 } = {}) {
    const t0 = Date.now(); let last = null, steady = 0;
    while (Date.now() - t0 < timeoutMs) {
      await ev('window.__weekly.whenIdle()');
      const s = await ev('window.__weekly.idle()');
      const quiet = !s.stage && !s.scheduled && !s.held;
      if (quiet && last && s.gen === last.gen) { if (++steady >= 2) return s; } else steady = 0;
      last = s; await sleep(400);
    }
    throw new Error('the app never went idle');
  }

  let seedScript = null;
  /** A fresh page: storage cleared, Math.random seeded with `seed`, the app booted and idle, the page helpers in. */
  async function freshPage(seed) {
    await send('Page.navigate', { url: 'about:blank' }); await sleep(300);
    await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${hp}`, storageTypes: 'all' });
    if (seedScript) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: seedScript });
    const s = (Number(seed) >>> 0) % 2147483646 + 1;
    seedScript = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=${s};Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` })).result.identifier;
    pageErrors.length = 0;
    served.length = 0;
    await send('Page.navigate', { url });
    for (let i = 0; i < 240; i++) {
      await sleep(250);
      try { if (await ev(`(async()=>{ const st = await import('${H}core/state.js'); return st.bootRestore.complete && !!(window.__preview && window.__preview._mesh); })()`)) break; } catch { /* modules still loading */ }
      if (i === 239) throw new Error(`the app never booted (${pageErrors.slice(0, 2).join('; ') || 'no error'})`);
    }
    await ev(PAGE_LIB);
    await settle();
  }

  const png = (dataUrl) => Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');

  /** Build one recipe; writes <out>/<file>.{project.json,preview3d.png,preview2d.png,facts.json}. Returns the facts. */
  /** `resolve(recipe)`: a recipe whose swapped Mesh / photo item is unresolved -> the same resolved (generate.mjs: the week's
   *  titles avoided), or null (none found: the board keeps what it built). */
  async function buildBoard(recipe, { out, quality = 'full', verify = quality === 'full', file = null, rules = DEFAULT_RULES, rulesFile = null, resolve = null } = {}) {
    const Q = QUALITIES[quality];
    if (!Q) throw new Error(`unknown quality ${quality}`);
    const problems = recipeProblems(recipe, rules);
    if (problems.length) throw new Error(`recipe "${recipe.name}": ${problems.join('; ')}`);
    const stem = file || recipe.name.replace(/[^A-Za-z0-9._-]+/g, '_');
    mkdirSync(out, { recursive: true });
    const t = { start: Date.now() };
    const baseSnap = recipe.base && recipe.base.project ? JSON.parse(readFileSync(path.resolve(recipe.base.project), 'utf8')) : null;
    // the board is built, its content checked (recipes.js tuneRecipe: grown to its room, then swapped -- each swap at its own
    // room, kept only when it measures better; Soften edges only to cure a hole) and built again from the tuned recipe, at most
    // CONTENT_TUNE.rounds times. Every round starts from the recipe's OWN carve depth (a fit lowered for a step that is then
    // abandoned is never carried over: Ally 2026-12-30 #9 stuck at 1.13), and the board kept is the best-measured state seen
    // (boardScore), rebuilt when it was not the last (Ally: #5's last swap brought 2 holes, #8's ended weaker)
    const tuning = [], states = [];
    const carveZ0 = recipe.params && Number.isFinite(Number(recipe.params.carveZ)) ? Number(recipe.params.carveZ) : null;
    const atCarve0 = (r) => (carveZ0 == null ? r : { ...r, params: { ...r.params, carveZ: carveZ0 } });
    let built = null;
    for (let round = 0; ; round++) {
      built = await buildOnce(atCarve0(recipe), round);
      if (round === 0) t.booted = built.booted;
      recipe = built.recipe;
      states.push({ round, recipe, score: boardScore(recipe, built.facts, { rules, carveZ: carveZ0 }) });
      if (round >= CONTENT_TUNE.rounds || recipe.tune === false) break; // an idea is built as composed (ideas.js): no grow, no swap
      const tune = tuneRecipe(recipe, built.facts);
      if (!tune.recipe) break;
      let next = tune.recipe;
      // a swapped Mesh / photo: its new model / picture (mesh-pick.js / photo-pick.js, through the caller: the week's titles)
      if (next.content.some((it) => (it.content === 'mesh-library' && !it.model) || (it.content === 'pixel-photo' && !it.photo))) next = resolve ? await resolve(next) : null;
      if (!next) { log(`  tune: the swap found no other model / photo; kept as built`); tuning.push({ round: round + 1, actions: tune.actions, stopped: 'no other model / photo' }); break; }
      const bad = recipeProblems(next, rules);
      if (bad.length) { log(`  tune: the tuned recipe is not buildable (${bad.join('; ')}); kept as built`); tuning.push({ round: round + 1, actions: tune.actions, stopped: bad }); break; }
      for (const a of tune.actions) log(`  tune ${round + 1}: ${a}`);
      tuning.push({ round: round + 1, actions: tune.actions });
      recipe = next;
    }
    const best = bestState(states);
    const last = states[states.length - 1];
    if (best !== last) {
      log(`  tune: keeping round ${best.round} (score ${+best.score.toFixed(3)} > the last's ${+last.score.toFixed(3)}): built again`);
      built = await buildOnce(atCarve0(best.recipe), best.round);
      recipe = built.recipe;
      tuning.push({ round: 'best', kept: best.round, scores: states.map((x) => +x.score.toFixed(3)) });
    } else if (states.length > 1) tuning.push({ round: 'best', kept: last.round, scores: states.map((x) => +x.score.toFixed(3)) });
    const { facts, thicknessFit, stepMs } = built;
    // what is still wrong after the tuning (only that is reported: a weak item is a review note, a through spot / sliver a rule)
    const left = tuneRecipe(recipe, facts);
    // an idea (tune false) reports what the checks find, as safety notes; a tuned week what the tuning left
    const contentReport = recipe.tune === false ? left.unresolved.concat(left.recipe ? left.actions.map((a) => `safety: ${a} (an idea is built as composed)`) : [])
      : [...left.unresolved, ...(left.recipe ? left.actions.map((a) => `not done (the tuning stopped): ${a}`) : [])];
    for (const u of contentReport) log(`  REPORT: ${u}`);
    t.built = Date.now();
    return finish(recipe, facts, { thicknessFit, stepMs, tuning, contentReport });

    async function buildOnce(recipe, round) {
    await intercept(recipe);
    await freshPage(recipe.seed ?? 1); // every round as the first: the same seeded page, so the saved recipe rebuilds this board
    const booted = Date.now();
    const rooms = (recipe.content || []).map((it) => { try { const p = placedContent(recipe, { ...it, scale: 1 }); return p ? p.sizeIn : null; } catch { return null; } });
    const names = await ev(`window.__weekly.plan(${JSON.stringify(recipe)}, ${JSON.stringify(Q)}, ${JSON.stringify(baseSnap)}, ${JSON.stringify(APPLY_OF)}, ${JSON.stringify({ readOverHills: CONTENT_PICK.readOverHills, minSizeIn: CONTENT_PICK.minSizeIn, rooms })})`);
    const stepMs = {};
    let s0 = Date.now(), group = [];
    for (let i = 0; i < names.length; i++) {
      await ev(`window.__weekly.runStep(${i})`);
      group.push(names[i].name);
      if (!names[i].wait) continue;
      await settle();
      const label = group.length > 1 ? `${group[0]} .. ${group[group.length - 1]}` : group[0];
      stepMs[label] = Date.now() - s0;
      log(`  ${label} ${stepMs[label]} ms`);
      s0 = Date.now(); group = [];
    }
    let facts = await ev('window.__weekly.facts()');
    // Fred's thickness rule on the BUILT board: raised brick accents (band-motif.js reliefLevelOffset) can stand above the
    // carve depth, so a board over thicknessIn.max is fitted -- its carve depth lowered by the overshoot (never less than
    // proportional: 2M - m <= M^2/m) and rebuilt in place -- at most 3 times; still over = a rule violation (save skips it)
    const thicknessFit = [];
    const maxT = rules.thicknessIn && rules.thicknessIn.max;
    while (Number.isFinite(maxT) && facts.thickness && facts.thickness.measuredIn > maxT + 1e-4 && thicknessFit.length < 3) {
      const z0 = Number(facts.thickness.carveZ), over = facts.thickness.measuredIn - maxT;
      const z1 = Math.floor((z0 - over) * 100 + 1e-6) / 100;
      if (!(z1 > 0) || !(z1 < z0)) break;
      thicknessFit.push({ carveZ: z0, measuredIn: facts.thickness.measuredIn, to: z1 });
      log(`  thickness ${facts.thickness.measuredIn} in > ${maxT}: carve depth ${z0} -> ${z1}`);
      await ev(`window.__weekly.setParam('carveZ', ${z1})`);
      await settle();
      facts = await ev('window.__weekly.facts()');
    }
    if (thicknessFit.length) recipe = { ...recipe, params: { ...recipe.params, carveZ: Number(facts.thickness.carveZ) } }; // the recipe that builds THIS board
    // an item re-seated Flat emboss by the read rule: the recipe says so (the build repeats it anyway; the review reads the seat)
    const reseated = (facts.contentMeasures || []).filter((m) => m && m.reseated);
    if (reseated.length) recipe = { ...recipe, content: recipe.content.map((it, i) => (reseated.some((m) => m.i === i) ? { ...it, seat: 'flat' } : it)) };
    return { recipe, facts, thicknessFit, stepMs, booted };
    }

    async function finish(recipe, facts, { thicknessFit, stepMs, tuning, contentReport }) {
    const downloads = served.slice(); // this build's Mesh downloads (a round trip's fresh page starts its own list)
    const hash = await ev('window.__weekly.hash()');
    const project = await ev('window.__weekly.project()');
    const files = {};
    if (Q.writeProject) { files.project = `${stem}.project.json`; writeFileSync(path.join(out, files.project), project); }
    files.preview3d = `${stem}.preview3d.png`; writeFileSync(path.join(out, files.preview3d), png(await ev(`window.__weekly.render(${Q.shot3d[0]}, ${Q.shot3d[1]}, ${JSON.stringify(VIEWS.oblique)})`)));
    const r2 = await ev('(async()=>{ const st = await import(' + JSON.stringify(H + 'core/state.js') + '); return st.P.heightIn / st.P.widthIn; })()');
    files.preview2d = `${stem}.preview2d.png`; writeFileSync(path.join(out, files.preview2d), png(await ev(`window.__weekly.render(${Q.shot2d}, ${Math.round(Q.shot2d * r2)}, ${JSON.stringify(VIEWS.top)})`)));
    t.rendered = Date.now();
    let roundTrip = null;
    if (verify) {
      // the saved project in a FRESH page through the Load path: the same build (heights + mesh) and the same project back
      await freshPage((recipe.seed ?? 1) + 7);
      await ev(`window.__weekly.load(${project})`);
      await settle();
      const again = await ev('window.__weekly.hash()');
      const strip = (s) => { const o = JSON.parse(s); delete o.thumbnail; return JSON.stringify(o); };
      const reSaved = await ev('window.__weekly.project()');
      roundTrip = { hash, reloaded: again, sameBuild: again.heights === hash.heights && again.mesh === hash.mesh, sameProject: strip(reSaved) === strip(project),
        projectDiff: projectDiff(JSON.parse(project), JSON.parse(reSaved)) };
      // MEASURED (2026-12-29): a load re-opens the editor, whose re-serialised drawing gains UI attributes (data-editor-active-layer,
      // xmlns on each <g>, style="cursor: pointer;") -- the app's own load -> save, not a change of the board; the build is the proof
      roundTrip.ok = roundTrip.sameBuild && roundTrip.projectDiff.every((k) => k === 'P.editorSvg');
      if (!roundTrip.sameProject) writeFileSync(path.join(out, `${stem}.reloaded.project.json`), reSaved); // what came back, for a diff
      t.verified = Date.now();
    }
    const timings = { bootMs: t.booted - t.start, buildMs: t.built - t.booted, renderMs: t.rendered - t.built, verifyMs: t.verified ? t.verified - t.rendered : null, totalMs: Date.now() - t.start, stepMs };
    const out_ = { name: recipe.name, description: recipe.description || '', quality, recipe, rules: { file: rulesFile, ...normalizeRules(rules) }, files, ...facts,
      ruleViolations: builtRuleViolations(facts, rules, recipe), thicknessFit, tuning, contentReport, hash, roundTrip, pageErrors: pageErrors.slice(0, 10), downloads, timings };
    files.facts = `${stem}.facts.json`;
    writeFileSync(path.join(out, files.facts), JSON.stringify(out_, null, 1));
    return out_;
    }
  }

  return { buildBoard, close, url, evaluate: ev }; // evaluate: a page expression (after a build, the board is still on the page)
}
