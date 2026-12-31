// The 4 x 6 boards. Each recipe drives the app's own UI / exported functions (see build.mjs).
//   79-94: the 2026-12-25 one-idea round (Fred likes these; kept as the quality bar and as written then). Several name a
//          filter Fred removed on 2026-12-26 (carved, ripples, silk, cracked, chest, basalt: a load migrates them to the next
//          filter) or Edit Filter rows the 2026-12-28 rework renamed (faceted, dunes, mycelium), so they no longer rebuild
//          as they looked; 85 and 88 insert SMK meshes (BOARDS_STL_CACHE).
//   96-104: the 2026-12-31 round, remaking the filter-test boards 96-104 with this generator, on the filters of af068bf4.
import { writeFileSync, readFileSync } from 'node:fs';
import * as A from './art.mjs';
import { tap, STL_CACHE } from './lib.mjs';
import * as PL from './plants.mjs';
import { frameShape } from './shape.mjs';

const W = 4, H = 6;

/** Pixel: a height patch (the layer stack's + Pixel, else the panel's own newHeightPatch) and strokes through the app's
 *  paintHeightStroke / stampHeight (the same path as the pointer). Points: board inches, origin centre, +Y up. */
export async function pixel(ctx, strokes, { patch = true, ground = null } = {}) {
  const { b } = ctx;
  if (patch) {
    const r = await ctx.addFeature(b, 'height');
    const has = await b.js(`import('./main/height-panel.js').then((H)=>!!H.activeHeightLayer())`);
    if (!has) await b.js(`import('./main/height-panel.js').then(async (H)=>{ await H.newHeightPatch(); return 1; })`);
    ctx.log('pixel patch', r);
  }
  // long stroke lists go in chunks (one page call each stays well inside the CDP evaluate timeout)
  const CH = 250;
  for (let i = 0; i + CH < strokes.length; i += CH) {
    await b.js(`window.__strokes = ${JSON.stringify(strokes.slice(i, i + CH))}; 1`);
    await b.js(`(async()=>{ const H = await import('./main/height-panel.js');
      for (const s of window.__strokes) { if (s.stamp) await H.stampHeight(s.stamp, s.over || {}, s.brush || {}); else await H.paintHeightStroke(s.pts, s.brush || {}, s.tool || 'brush'); }
      await H.whenHeightIdle(); return 1; })()`);
    ctx.log('pixel strokes', Math.min(i + CH, strokes.length), '/', strokes.length);
  }
  const last = strokes.slice(Math.max(0, Math.floor((strokes.length - 1) / CH) * CH));
  await b.js(`window.__strokes = ${JSON.stringify(last)}; window.__strokesTotal = ${strokes.length}; 1`);
  const out = await b.js(`(async()=>{ const H = await import('./main/height-panel.js'); let n=window.__strokesTotal - window.__strokes.length;
    for (const s of window.__strokes) {
      if (s.stamp) await H.stampHeight(s.stamp, s.over || {}, s.brush || {});
      else await H.paintHeightStroke(s.pts, s.brush || {}, s.tool || 'brush');
      n++;
    }
    await H.whenHeightIdle(); const rec = H.activeHeightLayer();
    ${ground != null ? `H.setHeightStampField(rec.id, 'suppression', ${ground});` : ''}
    return JSON.stringify({ n, id: rec && rec.id, name: rec && rec.name, ground: H.activeHeightLayer()?.suppression ?? null }); })()`);
  await ctx.settle(b);
  return JSON.parse(out);
}
/** A patch field (Relief raised/carved, Blend add/max, Z offset): the panel's own setHeightField. */
export const pixelField = (ctx, id, v) => ctx.b.js(`import('./main/height-panel.js').then((H)=>H.setHeightField(${JSON.stringify(id)}, ${JSON.stringify(v)}))`);

/** Sampled stroke points along a function t -> [X, Y]. */
export const along = (fn, n = 40) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));

/** Vector: + Vector feature, the SVG through Browse, the layer's depth / profile through the stamp panel fields. */
export async function vector(ctx, svgBody, { depth = 0.12, profile = 'vbit', name = null, relief = null, ground = null, layerDepth = null } = {}) {
  const { b, WD, num } = ctx;
  const r = await ctx.addFeature(b, 'draw');
  const file = `${WD}/art-${num}-${Date.now().toString(36)}.svg`;
  writeFileSync(file, A.svgDoc(W, H, svgBody));
  const up = await ctx.uploadSvg(b, file);
  await ctx.sleep(1500);
  await ctx.setValue(b, 'stampDepth', depth); await ctx.sleep(600);
  if (profile) { await ctx.setValue(b, 'stampProfile', profile, 'change'); await ctx.sleep(600); }
  if (relief) { await ctx.click(b, relief === 'raised' ? 'stampBtnReliefRaised' : 'stampBtnReliefCarved', 800); }
  if (name) await b.js(`(async()=>{ const L = await import('./editor/layers.js'); const ed = window.svgEditor; L.renameLayer(ed, ed._activeLayer, ${JSON.stringify(name)}); return 1; })()`);
  if (ground != null) await b.js(`(async()=>{ const L = await import('./editor/layers.js'); const ed = window.svgEditor; return L.setLayerStampField(ed, ed._activeLayer, 'suppression', ${ground}); })()`);
  if (layerDepth != null) { await b.js(`(async()=>{ const L = await import('./editor/layers.js'); const ed = window.svgEditor; return L.setLayerStampField(ed, ed._activeLayer, 'depth', ${layerDepth}); })()`); await ctx.settle(b); }
  await ctx.settle(b);
  const info = await b.js(`(()=>{ const ed=window.svgEditor; const id=String(ed._activeLayer); const L=(ed._layers||[]).find(l=>String(l.id)===id); const n=[...ed._sketchLayer.node.children].filter(c=>c.getAttribute('data-layer')===id).length; return JSON.stringify({ add: ${JSON.stringify(r)}, upload: ${JSON.stringify('')}, layer: L && { id: L.id, name: L.name, depth: L.depth, profile: L.profile, carve: L.carve, relief: L.relief, suppression: L.suppression }, elements: n }); })()`);
  const o = JSON.parse(info); o.upload = up; return o;
}

/** Mesh: the library Insert (main/stl-panel.js addStlFromLibrary, SMK, with the crop box as fractions of the model's own
 *  box), then its fields through setStlField / setStlCropEdge. `box` {w, h}: the scale is set so the placed footprint fits
 *  inside w x h inches (measured with the app's own placeMesh); `at` [x, y] = the centre in editor inches (top-left, y down). */
export async function mesh(ctx, { id, crop, box, at = [2, 3], rot = null, rotZ = null, zScale = null, fit = true, fitFactor = 1, surface = null, falloff, edges = null, compress = null, softness = null, blend = null, ground = null }) {
  const { b } = ctx;
  if (!STL_CACHE) throw new Error('mesh recipes need BOARDS_STL_CACHE (a folder with index.json + the SMK *.stl files)');
  const idx = JSON.parse(readFileSync(`${STL_CACHE}/index.json`, 'utf8'))[id];
  const tile = { id, title: idx.title, format: 'stl', stlUrl: idx.uri };
  const out = await b.js(`(async()=>{ const S = await import('./main/stl-panel.js'); const { SMK_SOURCE } = await import('./core/stl/smk.js');
    const M = await import('./core/stl/mesh.js'); const R = await import('./core/stl/raster.js'); const L = await import('./core/stl/layer.js');
    const rec = await S.addStlFromLibrary(${JSON.stringify(tile)}, SMK_SOURCE, { crop: ${JSON.stringify(crop)} });
    if (!rec) return JSON.stringify({ error: document.getElementById('stlStatus')?.textContent || 'no record' });
    const set = (k, v) => S.setStlField(k, v);
    ${rot ? `set('rotX', ${rot[0]}); set('rotY', ${rot[1]}); set('rotZ', ${rot[2]});` : ''}
    ${rotZ != null ? `set('rotZ', ${rotZ});` : ''}
    const cur = S.activeStlLayer();
    const pl = R.placeMesh(M.decodeMesh(cur.mesh), { ...L.normaliseStlLayer(cur), scale: 1, position: { x: 0, y: 0, z: 0 } });
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity; for (let i=0;i<pl.xyz.length;i+=3){ const X=pl.xyz[i],Y=pl.xyz[i+1]; if(X<x0)x0=X; if(X>x1)x1=X; if(Y<y0)y0=Y; if(Y>y1)y1=Y; }
    const fw = x1-x0, fh = y1-y0; const sc = Math.min(${box.w}/fw, ${box.h}/fh);
    set('scale', +sc.toFixed(4));
    set('posX', ${at[0] - W / 2}); set('posY', ${H / 2 - at[1]}); set('posZ', 0);
    ${blend ? `set('blend', ${JSON.stringify(blend)});` : ''}
    ${surface ? `set('surface', ${JSON.stringify(surface)});` : ''}
    ${compress != null ? `set('compress', ${compress});` : ''}
    ${softness != null ? `set('softness', ${softness});` : ''}
    ${falloff ? `set('cropFalloffWidth', ${falloff.widthIn}); set('cropFalloffProfile', ${JSON.stringify(falloff.profile)});` : ''}
    ${edges ? Object.entries(edges).map(([k, v]) => `S.setStlCropEdge(${JSON.stringify(k)}, ${v});`).join(' ') : ''}
    ${zScale != null ? `set('zScale', ${zScale});` : ''}
    return JSON.stringify({ id: cur.id, name: cur.name, footprintAtScale1: [+fw.toFixed(3), +fh.toFixed(3)], scale: +sc.toFixed(4), rotation: cur.rotation }); })()`);
  await ctx.settle(b, 150000);
  if (fit) {
    await b.js(`import('./main/stl-panel.js').then((S)=>S.fitStlToCarveDepth())`); await ctx.settle(b, 150000);
    if (fitFactor !== 1) { await b.js(`import('./main/stl-panel.js').then((S)=>{ const r=S.activeStlLayer(); return S.setStlField('zScale', +(r.zScale*${fitFactor}).toFixed(4)); })`); await ctx.settle(b, 150000); }
  }
  if (ground != null) { await b.js(`import('./main/stl-panel.js').then((S)=>S.setStlStampField(S.activeStlLayer().id, 'suppression', ${ground}))`); await ctx.settle(b, 150000); }
  const rec = await b.js(`(async()=>{ const S = await import('./main/stl-panel.js'); const r = S.activeStlLayer(); return JSON.stringify(r && { suppression: r.suppression, name: r.name, source: r.source, crop: r.crop && { box: r.crop.box }, cropFalloff: r.cropFalloff, scale: r.scale, zScale: r.zScale, position: r.position, rotation: r.rotation, storedTris: r.storedTris, blend: r.blend, placement: r.placement, surface: r.surface }); })()`);
  return { insert: JSON.parse(out), record: JSON.parse(rec) };
}

/** Bricks: + Bricks, then the Wall (pattern, size, optional painted areas: editor-inch strokes) and / or a brick Frame
 *  (a declared FRAME_PRESETS id), each laid by the tab's own Generate. */
export async function bricks(ctx, { wall = null, frame = null }) {
  const { b, sleep } = ctx;
  const out = { add: await ctx.addFeature(b, 'brick') };
  const tapOr = async (id) => { let r = await tap(b, `#${id}`); if (r !== 'ok') r = await ctx.click(b, id, 600); await sleep(900); return r; };
  if (wall) {
    out.wallTool = await tapOr('brickTool_wall');
    if (wall.size) out.size = await b.js(`import('./main/brick-panel.js').then((m)=>{ m.setBrickSize(${wall.size}, 'generate', 'wall'); return 'ok'; })`);
    out.pattern = await tapOr(`brickPattern_${wall.pattern}`);
    if (out.pattern !== 'ok') out.pattern = await b.js(`import('./main/brick-panel.js').then((m)=>{ m.setWallPattern(${JSON.stringify(wall.pattern)}); return 'api'; })`);
    if (wall.areas) {
      for (const a of wall.areas) {
        out.areas = (out.areas || []).concat(await b.js(`import('./main/brick-panel.js').then((m)=>{ m.setWallAreaWidth(${a.width}); return m.paintWallArea(${JSON.stringify(a.pts.map(([x, y]) => ({ x, y })))}); })`));
        await sleep(1500);
      }
    }
    out.wallGen = await tapOr('brickGenerate'); await sleep(2500); await ctx.settle(b, 150000);
    if (wall.top) { out.top = await tapOr(wall.top === 'flat' ? 'brickBtnTopFlat' : 'brickBtnTopOrganic'); await sleep(1500); await ctx.settle(b, 150000); out.topMode = await b.js(`import('./core/state.js').then((s)=>s.P.brickSettings && s.P.brickSettings.brickTopMode)`); }
    if (wall.ground != null) { out.ground = await b.js(`(async()=>{ const L = await import('./editor/layers.js'); const ed = window.svgEditor; const ids = (ed._layers||[]).filter(l=>l._brickMask || /brick/i.test(String(l.kind||l.type||'')) || ['Wall','Frame'].includes(l.name)).map(l=>l.id); const ok = ids.length ? L.setLayerStampField(ed, ids, 'suppression', ${wall.ground}) : false; ${wall.smoothing ? `if (ids.length) L.setLayerStampField(ed, ids, 'smoothing', ${wall.smoothing});` : ''} return JSON.stringify({ ids, ok, names: (ed._layers||[]).map(l=>[l.id,l.name,l.kind||l.type||'', !!l._brickMask, l.suppression, l.smoothing]) }); })()`); await sleep(1500); await ctx.settle(b, 150000); }
  }
  if (frame) {
    out.frameTool = await tapOr('brickTool_frame');
    if (frame.size) await b.js(`import('./main/brick-panel.js').then((m)=>{ m.setBrickSize(${frame.size}, 'generate', 'frame'); return 'ok'; })`);
    out.preset = await tapOr(`brickFramePreset_${frame.preset}`);
    if (out.preset !== 'ok') out.preset = await b.js(`import('./main/brick-panel.js').then((m)=>{ m.setFrameBandPreset(${JSON.stringify(frame.preset)}); return 'api'; })`);
    out.frameGen = await tapOr('brickGenerate'); await sleep(2500); await ctx.settle(b, 150000);
  }
  out.state = JSON.parse(await b.js(`(async()=>{ const s=await import('./core/state.js'); const bs=s.P.brickSettings||{}; const n=document.querySelectorAll('[data-brick-gen="1"]').length; return JSON.stringify({ pattern: bs.pattern, frameBandPreset: bs.frameBandPreset, size: bs.brickSizeIn ?? bs.size, pieces: n, toast: [...document.querySelectorAll('.toast')].map(t=>t.textContent).slice(-3) }); })()`));
  return out;
}

/** Lattice: + Lattice, the panel's fields by value, the panel's own Generate. */
export async function lattice(ctx, f) {
  const { b, sleep } = ctx;
  const out = { add: await ctx.addFeature(b, 'lattice') };
  await sleep(1200);
  if (f.orient) out.orient = await ctx.click(b, f.orient === 'vertical' ? 'latticeOrientVertical' : 'latticeOrientHorizontal', 600);
  if (f.tiesMode) out.tiesMode = await ctx.click(b, f.tiesMode === 'density' ? 'latticeTiesModeDensity' : 'latticeTiesModeCount', 600);
  if (f.linked === false) out.link = await ctx.click(b, 'latticeWidthLinkToggle', 600);
  for (const [k, v] of Object.entries(f.fields || {})) {
    const isCheck = await b.js(`document.getElementById(${JSON.stringify(k)})?.type === 'checkbox'`);
    if (isCheck) out[k] = await b.js(`(()=>{ const e=document.getElementById(${JSON.stringify(k)}); if (e.checked !== ${!!v}) e.click(); return String(e.checked); })()`);
    else out[k] = await ctx.setValue(b, k, v, 'change');
    await sleep(250);
  }
  out.generate = await ctx.click(b, 'latticeGenerate', 4000);
  await ctx.settle(b, 150000);
  // a new lattice's layers start unstamped ("Not stamped (its Stamp box is off)"): its Stamp on, through the editor's own
  // setLayerCarve (the layer card's Stamp box calls it), so the bars are carved
  out.stamp = await b.js(`(async()=>{ const L = await import('./editor/layers.js'); const ed = window.svgEditor; const on = [];
    for (const l of ed._layers || []) if (['Rails', 'Ties', 'Nodes'].includes(l.name) && !l.carve) { L.setLayerCarve(ed, l.id, true); on.push(l.name); }
    return on.join(','); })()`);
  await sleep(1500); await ctx.settle(b, 150000);
  if (f.ground != null || f.showColor === false) {
    out.ground = await b.js(`(async()=>{ const L = await import('./editor/layers.js'); const ed = window.svgEditor; const ids = (ed._layers||[]).filter(l=>['Rails','Ties','Nodes'].includes(l.name)).map(l=>l.id);
      ${f.ground != null ? `L.setLayerStampField(ed, ids, 'suppression', ${f.ground});` : ''}
      ${f.showColor === false ? `for (const id of ids) L.setLayerShowColor(ed, id, false);` : ''}
      return JSON.stringify((ed._layers||[]).filter(l=>ids.includes(l.id)).map(l=>[l.name, l.suppression, l.showColor])); })()`);
    await sleep(1500); await ctx.settle(b, 150000);
  }
  out.warn = await b.js(`[...document.querySelectorAll('.toast, #editorLatticeWarning, [data-lattice-warning]')].map(t=>t.textContent.trim()).filter(Boolean).slice(-2)`);
  return out;
}

/** Editor inches (top-left, y down) -> Pixel board inches (centre, +Y up). */
const pt = (x, y) => [x - W / 2, H / 2 - y];
const ptsOf = (arr) => arr.map(([x, y]) => pt(x, y));
const B = (o) => ({ tip: 'round', opacity: 1, flow: 1, spacing: 0.1, hardness: 0.5, ...o });

// NOISE REDO (Fred 2026-12-25 "use the noise"): every board's TERRAIN TEXTURE is on at a real strength, a different Noise
// Type each, tuned with its Edit Filter tweaks and the other texture controls; the features give it a subject.
const SEED = 4242;
export const RECIPES = {
  79: {
    title: 'fern', theme: 'a fern frond carved on a soft swell, over a warped flowing forest-floor texture (Smooth Hills with strong warp), in the Tulip-foot shape', template: 'template_15', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'simplex', strength: 1.4, scale: 2.5, symmetry: 'none', tweaks: { warpFreq: 1.1, warpStrength: 0.45 } },
    async build(ctx) {
      const swell = await pixel(ctx, [
        { pts: ptsOf(along((t) => [2, 1.0 + 3.0 * t], 30)), brush: B({ mode: 'raise', amountIn: 0.06, falloff: 'dome', sizeIn: 1.3, hardness: 0.3, buildUp: false }) },
      ]);
      const art = await vector(ctx, A.fern(W, H, { x0: 2.0, y0: 5.35, top: 0.75, lean: 0.12, w: 0.05 }), { depth: 0.14, profile: 'vbit', name: 'Fern' });
      return { pixel: swell, vector: art };
    },
  },
  80: {
    title: 'sunrise', theme: 'a sun rising over wind-blown dunes: Wind Dunes texture with sharp crests, a smooth domed sun (its ground smoothed) with a carved ring and rays, in the Arched Hourglass shape', template: 'template_10', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'dunes', strength: 1.25, symmetry: 'none', mapZoom: 0.8, tweaks: { crestSharpness: 2.6, windCurve: 1.0, rippleStrength: 0.12 } },
    async build(ctx) {
      const cx = 2, cy = 1.7;
      const px = await pixel(ctx, [
        { pts: [pt(cx, cy), pt(cx, cy + 0.001)], brush: B({ mode: 'raise', amountIn: 0.14, falloff: 'dome', sizeIn: 1.4, hardness: 0.4, buildUp: false }) },
      ], { ground: 1 });
      const rays = [];
      for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * Math.PI - Math.PI / 2; const r1 = i % 2 ? 1.2 : 1.5; rays.push([[cx + 0.85 * Math.cos(a), cy + 0.85 * Math.sin(a)], [cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)]]); }
      const art = await vector(ctx, A.circle(cx, cy, 0.5, 0.05) + A.lines(rays, 0.055), { depth: 0.08, profile: 'vbit', name: 'Sun', relief: 'carved', ground: 0.6 });
      return { pixel: px, vector: art };
    },
  },
  81: {
    title: 'brick tower', theme: 'one brick tower two thirds of the board tall: three plain merlons on a straight stretcher-brick shaft (its ground smoothed, flat brick tops), an arched door and two window slits, standing on ridged rock strata (Ridged Armor texture) with open rock sky in the Tab Top', template: 'template_6', carveZ: 1.75, shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'sculptural', strength: 1.3, scale: 3, symmetry: 'none', tweaks: { freqMul: 0.8, sharpness: 3.0 } },
    async build(ctx) {
      const br = await bricks(ctx, {
        wall: { pattern: 'stretcher', size: 0.25, top: 'flat', ground: 1, smoothing: 60, areas: [
          { width: 1, pts: [[1.65, 2.15], [1.65, 5.15]] }, { width: 1, pts: [[2.35, 2.15], [2.35, 5.15]] },
        ] },
      });
      // the tower stands proud of the rock: a low plateau under the shaft (y 1.6..5.6 = 4 in, two thirds of 6) and three
      // merlons standing above its top edge (the gaps between them are the crenels: nothing is cut)
      const rows = [];
      const flat = (y, xa, xb) => rows.push({ pts: ptsOf([[xa, y], [xb, y]]), brush: B({ mode: 'set', targetIn: 0.12, falloff: 'plateau', sizeIn: 0.2, hardness: 0.5, buildUp: false }) });
      for (let y = 1.62; y <= 5.6; y += 0.12) flat(y, 1.27, 2.73);
      for (let y = 1.26; y < 1.62; y += 0.12) { flat(y, 1.3, 1.62); flat(y, 1.88, 2.12); flat(y, 2.38, 2.7); }
      const block = await pixel(ctx, rows, { ground: 0.6 });
      const soft = (a, sz) => B({ mode: 'lower', amountIn: a, falloff: 'smooth', sizeIn: sz, hardness: 0.65, buildUp: false });
      const cuts = await pixel(ctx, [
        { pts: ptsOf([[2, 5.62], [2, 5.1]]), brush: soft(0.24, 0.6) },
        { pts: [pt(2, 5.1), pt(2, 5.101)], brush: soft(0.24, 0.6) },
        { pts: ptsOf([[2, 2.4], [2, 2.95]]), brush: soft(0.2, 0.24) },
        { pts: ptsOf([[2, 3.6], [2, 4.15]]), brush: soft(0.2, 0.24) },
      ]);
      return { bricks: br, block, pixel: cuts };
    },
  },
  82: {
    title: 'stained glass', theme: 'an arched church window in the Arched Head shape: twelve glass panes (gently faceted, Faceted Stone at a low strength) separated by raised lead came, a heavier arched frame and a sill', template: 'template_18', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'faceted', strength: 0.5, scale: 5, symmetry: 'x', tweaks: { facetSize: 0.6, facetHeight: 0.3, seamSoftness: 0.25 } },
    async build(ctx) {
      const x0 = 1.25, x1 = 2.75, cx = 2, ys = 1.6, yb = 4.3, R = 0.75;
      const arc = (r, a0 = Math.PI, a1 = 2 * Math.PI, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(a), ys + r * Math.sin(a)]; });
      const frame = [[x0, yb], [x0, ys], ...arc(R).slice(1, -1), [x1, ys], [x1, yb]];
      const yArc = (x) => ys - Math.sqrt(Math.max(0, R * R - (x - cx) ** 2));
      const came = [
        [[1.75, yb], [1.75, yArc(1.75)]], [[2.25, yb], [2.25, yArc(2.25)]],
        [[x0, 2.55], [x1, 2.55]], [[x0, 3.45], [x1, 3.45]], [[x0, ys], [x1, ys]],
      ];
      // the glass field: a low plateau over the window, its ground mostly smoothed (the panes keep a faint facet)
      const rows = [];
      for (let y = 0.95; y <= 4.2; y += 0.12) {
        const hw = y >= ys ? 0.68 : Math.sqrt(Math.max(0, 0.68 * 0.68 - (ys - y) ** 2));
        if (hw < 0.12) continue;
        rows.push({ pts: ptsOf([[cx - hw + 0.08, y], [cx + hw - 0.08, y]]), brush: B({ mode: 'set', targetIn: 0.05, falloff: 'plateau', sizeIn: 0.2, hardness: 0.9, buildUp: false }) });
      }
      const glass = await pixel(ctx, rows, { ground: 0.7 });
      const lead = await vector(ctx, A.lines(came, 0.07), { depth: 0.07, profile: 'ballnose', name: 'Came', layerDepth: 0.07 });
      const outer = await vector(ctx, A.polyline(frame, 0.14, true) + A.lines([[[1.0, 4.48], [3.0, 4.48]]], 0.14), { depth: 0.1, profile: 'ballnose', name: 'Frame', layerDepth: 0.1 });
      return { glass, came: lead, frame: outer };
    },
  },
  83: {
    title: 'owl', theme: 'a perched owl in soft relief on hand-gouged bark (Hand-Carved texture), ear tufts in the Dipped Top shape, on a carved branch', template: 'template_5', carveZ: 1.75, shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'carved', strength: 0.9, symmetry: 'x', tweaks: { gougeSize: 0.7, gougeDepth: 0.14, grainTurn: 0.6 } },
    async build(ctx) {
      const px = await pixel(ctx, [
        { pts: [pt(2, 3.45), pt(2, 3.451)], brush: B({ mode: 'raise', amountIn: 0.28, falloff: 'dome', sizeIn: 1.75, hardness: 0.25, buildUp: false }) },
        { pts: [pt(2, 2.0), pt(2, 2.001)], brush: B({ mode: 'raise', amountIn: 0.28, falloff: 'dome', sizeIn: 1.45, hardness: 0.25, buildUp: false }) },
        { stamp: pt(1.5, 1.3), over: { shape: 'triangle', sizeIn: 0.45, rotation: 15 }, brush: B({ mode: 'raise', amountIn: 0.14, falloff: 'smooth', hardness: 0.5 }) },
        { stamp: pt(2.5, 1.3), over: { shape: 'triangle', sizeIn: 0.45, rotation: -15 }, brush: B({ mode: 'raise', amountIn: 0.14, falloff: 'smooth', hardness: 0.5 }) },
        ...[1.66, 2.34].map((x) => ({ pts: [pt(x, 1.95), pt(x, 1.951)], brush: B({ mode: 'lower', amountIn: 0.09, falloff: 'plateau', sizeIn: 0.52, hardness: 0.75, buildUp: false }) })),
        ...[1.66, 2.34].map((x) => ({ pts: [pt(x, 1.95), pt(x, 1.951)], brush: B({ mode: 'raise', amountIn: 0.07, falloff: 'dome', sizeIn: 0.2, hardness: 0.3, buildUp: false }) })),
        { stamp: pt(2, 2.32), over: { shape: 'triangle', sizeIn: 0.26, rotation: 180 }, brush: B({ mode: 'raise', amountIn: 0.08, falloff: 'spike', hardness: 0.4 }) },
        ...[-1, 1].map((sd) => ({ pts: ptsOf(along((t) => [2 + sd * (0.55 + 0.2 * Math.sin(t * Math.PI)), 2.85 + 1.2 * t], 20)), brush: B({ mode: 'raise', amountIn: 0.07, falloff: 'spike', sizeIn: 0.22, hardness: 0.3, buildUp: false }) })),
      ], { ground: 0.6 });
      const art = await vector(ctx, A.branch(0.45, 4.55, 3.55, 4.4, { w: 0.07, leaves: 6, sag: 0.18 }), { depth: 0.12, profile: 'ballnose', name: 'Branch' });
      return { pixel: px, vector: art };
    },
  },
  84: {
    title: 'gaunt relic', theme: 'a gaunt ribbed torso shaped into weathered ancient stone (Artifact texture + the Gaunt anatomy style), low hills relief, in the Narrow Neck shape', template: 'template_2', carveZ: 0.8, shapeFlat: false, textureFlat: false,
    noise: { seed: SEED, type: 'artifact', strength: 1.0, symmetry: 'x', tweaks: { plateauPow: 0.5, canyonDepth: 0.12, craterDepth: 0.08 }, anatomy: { style: 'gaunt', amount: 1.5, rows: { anatomyRibs: 1.5 } } },
    async build() { return { note: 'noise + anatomy only' }; },
  },
  85: {
    title: 'sleeping boy', needsStl: true, theme: 'the SMK sleeping boy lying on draped silk sheets (Draped Silk texture, smoothed under him), under a crescent moon, in the Narrow Neck Tapered shape', template: 'template_13', carveZ: 1.75, shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'silk', strength: 1.0, scale: 4.5, symmetry: 'none', tweaks: { foldSpacing: 0.9, foldDepth: 0.55, foldSweep: 2.0 } },
    async build(ctx) {
      const m = await mesh(ctx, { id: 'KAS1688', crop: { x: [0.02, 0.98], y: [0.01, 0.54], z: [0.03, 0.97] }, rot: [-89.8, -1.1, 0], box: { w: 1.75, h: 4.9 }, at: [2, 3.2], falloff: { widthIn: 0.25, profile: 'dome' }, ground: 1 });
      const sky = await pixel(ctx, [
        { stamp: pt(3.3, 2.45), over: { shape: 'crescent', sizeIn: 0.7, rotation: 20 }, brush: B({ mode: 'raise', amountIn: 0.1, falloff: 'dome', hardness: 0.5 }) },
      ]);
      return { mesh: m, pixel: sky };
    },
  },
  86: {
    title: 'medallion', theme: 'a domed rosette medallion and pendant dropped into pond ripples (Pond Ripples texture), in the Arched Funnel shape', template: 'template_16', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'ripples', strength: 1.6, symmetry: 'x', tweaks: { ringSpacing: 0.8, ringDepth: 0.14, dropCount: 0.6 } },
    async build(ctx) {
      const px = await pixel(ctx, [
        { stamp: pt(2, 1.42), over: { shape: 'round', sizeIn: 1.85 }, brush: B({ mode: 'raise', amountIn: 0.12, falloff: 'dome', hardness: 0.15 }) },
        { stamp: pt(2, 4.55), over: { shape: 'round', sizeIn: 1.5 }, brush: B({ mode: 'raise', amountIn: 0.1, falloff: 'dome', hardness: 0.15 }) },
      ]);
      const art = await vector(ctx, A.rosette(2, 1.42, 0.78, { petals: 12, w: 0.04 }) + A.rosette(2, 4.55, 0.6, { petals: 8, w: 0.035 }), { depth: 0.09, profile: 'vbit', name: 'Rosettes' });
      return { pixel: px, vector: art };
    },
  },
  87: {
    title: 'garden tiles', theme: 'a patch of flat-topped hexagon tiles (painted brick region) set in cracked dry earth (Cracked Earth texture), a carved flower on a plate in the cap, in the Tulip shape', template: 'template_17', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'cracked', strength: 1.5, scale: 2, symmetry: 'none', tweaks: { crackSharpness: 0.3, plateauStrength: 0.6 } },
    async build(ctx) {
      const br = await bricks(ctx, { wall: { pattern: 'hexagon', size: 0.5, top: 'flat', areas: [{ width: 2, pts: [[2, 3.5], [2, 5.1]] }] } });
      const px = await pixel(ctx, [
        { stamp: pt(2, 1.25), over: { shape: 'round', sizeIn: 1.7 }, brush: B({ mode: 'raise', amountIn: 0.08, falloff: 'plateau', hardness: 0.75 }) },
      ]);
      const art = await vector(ctx, A.flower(2, 1.25, 0.62, 0.045), { depth: 0.08, profile: 'vbit', name: 'Flower' });
      return { bricks: br, pixel: px, vector: art };
    },
  },
  88: {
    title: 'caged lion', needsStl: true, theme: 'the whole SMK lion (on smoothed ground) before a dressed stone-block wall (Stone texture with deep joints) behind six even cage bars, in the Trapezoid shape', template: 'template_20', carveZ: 1.75, shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'stone', strength: 0.9, scale: 2.5, symmetry: 'none', tweaks: { plateauPow: 0.75, hCanyonDepth: 0.4, vCanyonDepth: 0.4, pitDepth: 0.1 } },
    async build(ctx) {
      const m = await mesh(ctx, { id: 'KAS1996', crop: { x: [0.02, 0.41], y: [0.12, 0.64], z: [0.88, 1] }, rot: [0, 0, 0], box: { w: 3.2, h: 2.4 }, at: [2, 3.2], fitFactor: 0.6, falloff: { widthIn: 0.25, profile: 'dome' }, ground: 1 });
      const lat = await lattice(ctx, { orient: 'vertical', tiesMode: 'count', showColor: false, fields: {
        latticeSizeWidth: 2.8, latticeSizeHeight: 4.2, latticeRailsSpacing: 0.45, latticeRailsSpacingCount: 6, latticeTiesCountMin: 2, latticeTiesCountMax: 2,
        latticeTiesOneEnded: 0, latticeTiesMinSpacing: 1.5, latticeWidthLinked: 0.13 } });
      return { mesh: m, lattice: lat };
    },
  },
  89: {
    title: 'old torso', theme: 'an old, bony torso: the Anatomical texture (its own ribs and breastbone) shaped further by the Old female anatomy style (clavicles, neck cords, thin skin), low hills relief, in the Sand Timer shape', template: 'template_14', carveZ: 0.8, shapeFlat: false, textureFlat: false,
    noise: { seed: SEED, type: 'chest', strength: 1.0, scale: 3.7, symmetry: 'x', anatomy: { style: 'elder', amount: 1.4, rows: { anatomySkinDetail: 1.3 } } },
    async build() { return { note: 'noise + anatomy only' }; },
  },
  90: {
    title: 'spine', theme: 'a bent back and its spine weathered into gullied rock: the Back anatomy style (Spine up, ribs) in Eroded hills, in the Hourglass Roof shape', template: 'template_11', carveZ: 0.8, shapeFlat: false, textureFlat: false,
    noise: { seed: SEED, type: 'eroded', strength: 1.0, scale: 3.5, symmetry: 'x', tweaks: { gullyDepth: 0.11, gullyDensity: 4, slopeBias: 0.7 }, anatomy: { style: 'back', amount: 1.5, rows: { anatomySpine: 2.5, anatomyRibs: 1.3 } } },
    async build() { return { note: 'noise + anatomy only' }; },
  },
  91: {
    title: 'daisy meadow', theme: 'daisies covering the board edge to edge, no stems: big, medium and small blooms packed and overlapping (the small ones tucked under the big ones), long squashed petals round domed eyes, fine layered sandstone (Sandstone texture) only in the slivers between and as a faint grain, in the Arched Head Tapered shape', template: 'template_19', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'sandstone', strength: 0.9, scale: 3, symmetry: 'none', tweaks: { layerCount: 14, layerDepth: 0.08, hillSoftness: 1.5 } },
    async build(ctx) {
      const R = PL.rng(9111);
      const fl = PL.packed(R, [[0.3, 0.46, 0.72, 60], [0.19, 0.3, 0.66, 90], [0.11, 0.19, 0.6, 140]]);
      const s = [];
      for (const f of [...fl].sort((a, b) => a.r - b.r)) s.push(...PL.daisy(f, { n: f.r > 0.25 ? 13 + Math.floor(R() * 3) : 10 + Math.floor(R() * 3), base: 0.07 + 0.1 * (f.r - 0.11) / 0.35, R }));
      const px = await pixel(ctx, s, { ground: 0.6 });
      return { flowers: fl.length, strokes: s.length, pixel: px };
    },
  },
  92: {
    title: 'blossoms', theme: 'five-petal blossoms covering the board edge to edge, no stems: big, medium and small blooms crowded and overlapping (the small ones tucked under), each petal a cushion split from its neighbours, notched at the tip, a domed eye, over volcanic plains (Venus texture) only in the slivers between and as a faint grain, in the I Shape', template: 'template_9', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'venus', strength: 0.8, scale: 2.5, symmetry: 'none', tweaks: { plainsHeight: 0.4, crackDepth: 0.2, canaliDepth: 0.35, coronaeAmount: 0.3 } },
    async build(ctx) {
      const R = PL.rng(9222);
      const fl = PL.packed(R, [[0.4, 0.55, 0.88, 40], [0.25, 0.38, 0.82, 60], [0.14, 0.24, 0.76, 100]]);
      const heads = [];
      for (const f of [...fl].sort((a, b) => a.r - b.r)) heads.push(...PL.blossom(f, { base: 0.08 + 0.09 * (f.r - 0.14) / 0.41, R, split: true }));
      const px = await pixel(ctx, heads, { ground: 0.8 });
      return { blossoms: fl.length, strokes: heads.length, pixel: px };
    },
  },
  93: {
    title: 'willow leaves', theme: 'a deep drift of long willow leaves at every angle and size, overlapping in layers, each with a carved midrib and side veins, on fine mycelium threads (Mycelium texture), in the Tapered Hourglass shape', template: 'template_3', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'mycelium', strength: 1.3, scale: 2.5, symmetry: 'none', tweaks: { tendrilStrength: 0.8, branchStrength: 0.4, nodeStrength: 0.2 } },
    async build(ctx) {
      const R = PL.rng(9303);
      const pts = PL.scatter(R, 58, { x0: 0.3, x1: 3.7, y0: 0.35, y1: 5.65, gap: 0.62, rFn: (r) => 0.22 + 0.2 * r() });
      const s = [];
      pts.forEach((p, i) => { const len = p.r * 3.0, a = R() * Math.PI * 2; s.push(...PL.leaf(p.x, p.y, len, a, { base: 0.07 + 0.11 * (i / pts.length), round: 0.33, pairs: len > 0.9 ? 4 : 3, vein: 0.036, veinW: 0.065 })); });
      const px = await pixel(ctx, s, { ground: 0.75 });
      return { leaves: pts.length, strokes: s.length, pixel: px };
    },
  },
  94: {
    title: 'linden vine', theme: 'two climbing vines dense with heart-shaped linden leaves of many sizes, turned every way, overlapping, palmate veins carved, on terraced basalt (Terraced Basalt texture), in the Hourglass Tapered shape', template: 'template_12', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'basalt', strength: 0.9, scale: 3, symmetry: 'none', tweaks: { steps: 9, smoothing: 0.8 } },
    async build(ctx) {
      const R = PL.rng(9404);
      const vine = (x0, ph, amp) => Array.from({ length: 61 }, (_, i) => { const t = i / 60; return [x0 + amp * Math.sin(ph + t * 2.6 * Math.PI), 5.95 - 5.7 * t]; });
      const vines = [vine(1.35, 0, 0.55), vine(2.65, 2.2, 0.6)];
      const s = vines.map((v) => PL.stem(v, { target: 0.07, w: 0.1 }));
      const lv = [];
      vines.forEach((v, vi) => { for (let i = 2 + vi * 2, k = 0; i < v.length - 1; i += 3, k++) {
        const [x, y] = v[i], [x2, y2] = v[i + 1], ta = Math.atan2(y2 - y, x2 - x), sd = k % 2 ? 1 : -1, a = ta + sd * (0.9 + 0.5 * R()), size = 0.5 + 0.4 * R(), pl = 0.12 + 0.08 * R();
        const nx = x + Math.cos(a) * pl, ny = y + Math.sin(a) * pl;
        s.push(PL.stem([[x, y], [nx, ny]], { target: 0.07, w: 0.05 }));
        lv.push({ x: nx + Math.cos(a) * size * 0.3, y: ny + Math.sin(a) * size * 0.3, size, a });
      } });
      lv.sort(() => R() - 0.5).forEach((l, i) => s.push(...PL.heartLeaf(l.x, l.y, l.size, l.a, { base: 0.08 + 0.1 * (i / lv.length), vein: 0.032, veinW: 0.06 })));
      const px = await pixel(ctx, s, { ground: 0.55 });
      return { leaves: lv.length, strokes: s.length, pixel: px };
    },
  },
  // ── 2026-12-31: claude 96-104, one idea each. Fred's rules: calm terrain (filter strength <= 0.55, its ground smoothed
  //    under the subject), larger features and not dense, a 4x6 carves shallow (surface 1 in, relief ~0.3-0.4 in over it),
  //    never resize (New board, 4 x 6 by value), no plot features. Every filter / tweak below is on af068bf4.
  96: {
    title: 'shoal', theme: 'a shoal of thirteen fish all swimming up toward the wave: the Dipped Top + Left-Only Wave shape is the water\'s edge they head for; each fish a smooth domed body with a fan tail, gill groove and eye, larger fish over smaller; plankton specks (Microscopic, low, large organisms) only as a faint water grain, smoothed under the fish', template: 'template_8', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'microscopic', strength: 0.45, scale: 3, symmetry: 'none', tweaks: { size: 1.6, density: 0.45, backgroundDetail: 0.25, surfaceNet: 0.4 } },
    async build(ctx) {
      const R = PL.rng(9606), F = frameShape('template_8');
      const heading = -2.1; // editor radians (y down): up and a little left
      const pts = PL.scatter(R, 13, { x0: 0.5, x1: 3.5, y0: 0.7, y1: 5.4, gap: 1.1, rFn: (r) => 0.36 + 0.16 * r(), inside: (x, y) => F.inside(x, y, 0.42) });
      const s = [];
      [...pts].sort((a, b) => a.r - b.r).forEach((p) => s.push(...PL.fish(p.x, p.y, p.r * 2.3, heading + (R() - 0.5) * 0.35, { base: 0.09 + (0.07 * (p.r - 0.36)) / 0.16 })));
      const px = await pixel(ctx, s, { ground: 0.7 });
      return { fish: pts.length, strokes: s.length, pixel: px };
    },
  },
  97: {
    title: 'scallop shells', theme: 'nine big ribbed scallop shells washed up together, fans opening upward at easy angles, small ones tucked under large: the Goblet\'s round-topped bowl narrowing to its stem is a scallop\'s own fan-and-hinge outline; a low coral bed (Coral Reef, few colonies) shows only between the shells', template: 'template_23', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'reef', strength: 0.4, scale: 3, symmetry: 'none', tweaks: { colonyThreshold: 0.55, brainStrength: 0.08, tubeStrength: 0.35 } },
    async build(ctx) {
      const R = PL.rng(9707), F = frameShape('template_23');
      const pts = PL.scatter(R, 9, { x0: 0.5, x1: 3.5, y0: 0.6, y1: 5.5, gap: 0.82, rFn: (r) => 0.5 + 0.22 * r(), inside: (x, y) => F.inside(x, y, 0.36) });
      const s = [];
      [...pts].sort((a, b) => a.r - b.r).forEach((p) => {
        const Rr = p.r * 1.2, ang = -Math.PI / 2 + (R() - 0.5) * 1.4;
        s.push(...PL.scallop(p.x - Math.cos(ang) * Rr * 0.55, p.y - Math.sin(ang) * Rr * 0.55, Rr, ang, { base: 0.09 + (0.06 * (p.r - 0.5)) / 0.22, ribs: Rr > 0.75 ? 13 : 11 }));
      });
      const px = await pixel(ctx, s, { ground: 0.75 });
      return { shells: pts.length, strokes: s.length, pixel: px };
    },
  },
  98: {
    title: 'herringbone path', theme: 'a herringbone brick garden path winding up the whole board in one easy S: the Offset Hourglass\'s two bites, one each side, are the bends it steps around; flat-topped bricks on smoothed ground through big cracked flagstones (Cracked Rock, large blocks, low)', template: 'template_4', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'crackedRock', strength: 0.55, scale: 2.5, symmetry: 'none', tweaks: { blockSize: 1.9, cracks: 0.4, fineCracks: 0.1, roughness: 0.3, chips: 0.4, ledges: 0.4 } },
    async build(ctx) {
      const pts = along((t) => { const y = 5.95 - 5.9 * t; return [2 - 0.45 * Math.sin(Math.PI * (y - 3)), y]; }, 48);
      const br = await bricks(ctx, { wall: { pattern: 'herringbone', size: 0.45, top: 'flat', ground: 1, smoothing: 60, areas: [{ width: 1.3, pts }] } });
      return { bricks: br };
    },
  },
  99: {
    title: 'sundial court', theme: 'a sundial on a low pedestal in the middle of a square basketweave brick court: the Narrow Neck is the gate path walking in, the court fills the wide body below; the dial a raised plate standing just above the bricks, carved hour marks and a raised gnomon; rough garden stone (Honeycomb Rock, big soft hollows, low) round the court', template: 'template_2', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'honeycombRock', strength: 0.5, scale: 3, symmetry: 'none', tweaks: { pitSize: 1.7, bigHollows: 0.4, nestedPits: 0.15, poreGrain: 0.15, beddingLines: 0.3, ridgeFins: 0.3 } },
    async build(ctx) {
      const cx = 2, cy = 3.75;
      // a square court of whole basketweave units (0.45 in each at brick size 0.45): 6 x 6 units round a 3 x 3 opening for the
      // dial (a round court laid in whole units came out a stepped diamond: smoke build 2026-12-31), + the gate path, 2 wide
      const o = 1.35, h = 0.675, b = (o + h) / 2, wd = o - h;
      const band = (pts) => ({ width: wd, pts });
      const br = await bricks(ctx, { wall: { pattern: 'basketweave', size: 0.45, top: 'flat', ground: 1, smoothing: 60, areas: [
        band([[cx - b, cy - b], [cx + b, cy - b]]), band([[cx + b, cy - b], [cx + b, cy + b]]), band([[cx + b, cy + b], [cx - b, cy + b]]), band([[cx - b, cy + b], [cx - b, cy - b]]),
        { width: 0.9, pts: [[2, cy - o + 0.1], [2, 0.05]] },
      ] } });
      const plate = await pixel(ctx, [
        { stamp: pt(cx, cy), over: { shape: 'round', sizeIn: 1.25 }, brush: B({ mode: 'raise', amountIn: 0.24, falloff: 'plateau', hardness: 0.8 }) },
        { stamp: pt(cx, cy - 0.2), over: { shape: 'triangle', sizeIn: 0.5, rotation: 0 }, brush: B({ mode: 'raise', amountIn: 0.1, falloff: 'smooth', hardness: 0.5 }) },
      ], { ground: 1 });
      const ticks = [];
      for (let h = 0; h < 12; h++) { const a = (h / 12) * 2 * Math.PI - Math.PI / 2, r0 = h % 3 ? 0.46 : 0.4; ticks.push([[cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)], [cx + 0.56 * Math.cos(a), cy + 0.56 * Math.sin(a)]]); }
      const dial = await vector(ctx, A.lines(ticks, 0.045) + A.circle(cx, cy, 0.6, 0.04), { depth: 0.05, profile: 'vbit', name: 'Dial', relief: 'carved' });
      return { bricks: br, plate, dial };
    },
  },
  100: {
    title: 'snowflake', theme: 'one large six-armed snowflake on a low hexagon of ice, three small flakes drifting below it: the Diamond shape is an ice crystal\'s facet, its wide upper lozenge holding the flake (arms to its points), its foot the falling snow; clear Glacier Ice (low, glassy, few cracks) as the ground', template: 'template_22', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'glacier', strength: 0.5, scale: 3, symmetry: 'none', tweaks: { crackDepth: 0.15, glassPow: 1.6, crackAniso: 0.3 } },
    async build(ctx) {
      const plate = await pixel(ctx, [
        { stamp: pt(2, 2.4), over: { shape: 'hexagon', sizeIn: 2.5, rotation: 0 }, brush: B({ mode: 'raise', amountIn: 0.06, falloff: 'dome', hardness: 0.35 }) },
      ], { ground: 0.8 });
      const svg = A.snowflake(2, 2.4, 1.1, { rot: 0, w: 0.07, branches: 3 })
        + A.snowflake(1.62, 4.45, 0.33, { rot: 0.3, w: 0.05, branches: 2 })
        + A.snowflake(2.45, 4.95, 0.3, { rot: 0.1, w: 0.05, branches: 2 })
        + A.snowflake(1.75, 5.42, 0.22, { rot: 0.5, w: 0.045, branches: 1 });
      const flake = await vector(ctx, svg, { depth: 0.08, profile: 'vbit', name: 'Snowflakes', ground: 0.8 });
      return { plate, vector: flake };
    },
  },
  101: {
    title: 'pine cone', theme: 'one big pine cone standing point up on a short stalk, fallen pine needles crossing at its foot: the Spade shape is the cone\'s own outline (the point its tip, the flared foot the needle litter it stands in); round overlapping scales, each a dome with a boss, on soft mountain ridges (Mountain Ridges, low, wide spacing, its own terrain turned down)', template: 'template_21', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'ridges', strength: 0.45, scale: 2.5, symmetry: 'none', tweaks: { ridgeSpacing: 1.8, crestSharpness: 1.2, channelDetail: 0.25, valleyFlatness: 0.4, filterTerrain: 0.35 } },
    async build(ctx) {
      const s = PL.pinecone(2, 1.0, 4.35, 1.4, { base: 0.1, crown: 0.09, scale: 0.46, rowStep: 0.3 });
      s.push(PL.stem([[2, 4.3], [2, 4.75]], { target: 0.1, w: 0.16 }));
      // fallen needles: straight, long, lying every which way in the flared foot (kept inside the shape, off the stalk)
      const R = PL.rng(10101), F = frameShape('template_21');
      for (let k = 0, tries = 0; k < 16 && tries < 4000; tries++) {
        const cx = 0.6 + R() * 2.8, cy = 4.75 + R() * 0.85, a = (R() - 0.5) * 2.2, L = 0.75 + 0.3 * R();
        const p0 = [cx - Math.cos(a) * L / 2, cy - Math.sin(a) * L / 2], p1 = [cx + Math.cos(a) * L / 2, cy + Math.sin(a) * L / 2];
        if (!F.inside(...p0, 0.12) || !F.inside(...p1, 0.12) || Math.abs(cx - 2) < 0.25 && cy < 5.0) continue;
        s.push(PL.needle(p0, [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 + 0.03], p1, { amount: 0.045, w: 0.07 })); k++;
      }
      const px = await pixel(ctx, s, { ground: 0.75 });
      return { strokes: s.length, pixel: px };
    },
  },
  102: {
    title: 'celtic plait', theme: 'a three-strand Celtic plait running the length of the board, over-and-under at every crossing, narrow under the diamond knob and swelling down the bell: the Diamond-top Hourglass reads as a bell and its rope, the plait follows its width; raised round ribbons on sea-worn rock (Worn Rock, low, big soft masses)', template: 'template_7', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'wornRock', strength: 0.5, scale: 3, symmetry: 'none', tweaks: { wear: 0.85, relief: 0.5, massSize: 1.8, pitting: 0.2, layering: 0.5, undercuts: 0.2 } },
    async build(ctx) {
      const F = frameShape('template_7');
      const amp = (y) => { const sp = F.span(y); return sp ? Math.max(0.12, ((sp[1] - sp[0]) / 2) * 0.52 - 0.1) : 0.12; };
      const P = A.plait(2, 0.8, 5.5, amp, { period: 1.7, w: 0.18, gap: 0.11 });
      ctx.log('plait', JSON.stringify({ crossings: P.crossings, conflicts: P.conflicts }));
      const art = await vector(ctx, P.svg, { depth: 0.1, profile: 'ballnose', name: 'Plait', ground: 0.75 });
      return { crossings: P.crossings, conflicts: P.conflicts, vector: art };
    },
  },
  103: {
    title: 'dragonfly', theme: 'one large dragonfly seen from above, wings spread across the top, its segmented tail running down the board: the Tapered Hourglass is wide where the four veined wings spread and pinches where the tail begins; calm air over still water (Smooth Hills, low, slow warp)', template: 'template_12', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'simplex', strength: 0.4, scale: 2, symmetry: 'none', tweaks: { warpFreq: 0.4, warpStrength: 0.2 } },
    async build(ctx) {
      const s = [];
      for (const sd of [-1, 1]) {
        for (const [ay, tilt, len] of [[1.4, -0.12, 1.45], [1.7, 0.32, 1.38]]) {
          const a = sd > 0 ? tilt : Math.PI - tilt, ox = 2 + sd * 0.08;
          s.push(...PL.leaf(ox + Math.cos(a) * len * 0.5, ay + Math.sin(a) * len * 0.5, len, a, { base: 0.07, round: 0.26, pairs: 6, vein: 0.025, veinW: 0.05 }));
        }
      }
      const D = (x, y, o) => PL.dab(x, y, PL.B({ mode: 'set', falloff: 'dome', hardness: 0.3, ...o }));
      for (let i = 0; i < 10; i++) { const y = 1.95 + i * 0.36, sz = 0.3 - 0.012 * i; s.push(D(2, y, { targetIn: 0.16 - 0.004 * i, sizeIn: sz * 1.25, roundness: 0.8, angle: 90 })); }
      for (let i = 0; i < 9; i++) { const y = 2.13 + i * 0.36, hw = (0.3 - 0.012 * i) * 0.45; s.push(PL.line([[2 - hw, y], [2 + hw, y]], PL.B({ mode: 'lower', amountIn: 0.02, falloff: 'smooth', sizeIn: 0.045, hardness: 0.4 }))); }
      s.push(D(2, 1.5, { targetIn: 0.18, sizeIn: 0.62, roundness: 0.6, angle: 90 }));
      s.push(D(2, 0.98, { targetIn: 0.17, sizeIn: 0.34 }));
      s.push(D(1.86, 0.92, { targetIn: 0.2, sizeIn: 0.22 }), D(2.14, 0.92, { targetIn: 0.2, sizeIn: 0.22 }));
      const px = await pixel(ctx, s, { ground: 0.75 });
      return { strokes: s.length, pixel: px };
    },
  },
  104: {
    title: 'wheat sheaf', theme: 'a sheaf of seven wheat stalks bound with a band at the waist, the ears fanning out at the top and the cut stalks splaying at the foot: the Hourglass is exactly a sheaf\'s outline, pinched where it is tied; raised stalks (Vector), plump kernels and awns (Pixel), a gently rolling field (Wind Dunes, low, broad, its own terrain turned down)', template: 'template_1', shapeFlat: true, textureFlat: false,
    noise: { seed: SEED, type: 'dunes', strength: 0.45, scale: 3, symmetry: 'none', tweaks: { duneSize: 1.8, crestSharp: 0.35, rippleAmount: 0.15, smallDunes: 0.2, filterTerrain: 0.35 } },
    async build(ctx) {
      const N = 7, stalks = [], ears = [];
      for (let i = 0; i < N; i++) {
        const u = -1 + (2 * i) / (N - 1), w = [2 + u * 0.3, 3.0];
        const c1 = [2 + u * 0.45, 2.3], foot = [2 + u * 1.05, 1.75 - 0.25 * (1 - u * u)];
        const c2 = [2 + u * 0.5, 3.8], cut = [2 + u * 1.15, 5.55 + 0.1 * (1 - u * u)];
        stalks.push(A.polyline(A.quad(w, c1, foot, 16), 0.07), A.polyline(A.quad(w, c2, cut, 16), 0.07));
        ears.push({ foot, ang: Math.atan2(foot[1] - c1[1], foot[0] - c1[0]) });
      }
      const stems = await vector(ctx, stalks.join(''), { depth: 0.06, profile: 'ballnose', name: 'Stalks', ground: 0.75 });
      const s = [];
      ears.forEach((e) => s.push(...PL.wheatEar(e.foot[0], e.foot[1], 0.9, e.ang, { base: 0.12, pairs: 7 })));
      s.push(PL.line([[1.45, 3.0], [2.55, 3.0]], PL.B({ mode: 'raise', amountIn: 0.1, falloff: 'dome', sizeIn: 0.24, hardness: 0.4 })));
      s.push(PL.dab(2.0, 3.0, PL.B({ mode: 'raise', amountIn: 0.05, falloff: 'dome', sizeIn: 0.3, hardness: 0.3 })));
      const px = await pixel(ctx, s, { ground: 0.75 });
      return { vector: stems, strokes: s.length, pixel: px };
    },
  },
};

