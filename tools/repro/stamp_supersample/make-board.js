// window.__probeBoard = 'flat' | 'ballfillet' | 'text' (set by a prior eval). A fresh default board, Flat (no hills),
// no texture, one new Vector layer drawn through the editor with the probe's own tooling; Apply; the 3D built.
(async () => {
  const W = (ms) => new Promise((r) => setTimeout(r, ms));
  const kind = window.__probeBoard;
  for (let i = 0; i < 80 && !document.getElementById('shapeFlat'); i++) await W(250);
  const f = document.getElementById('shapeFlat'); if (f && !f.checked) f.click();
  const t = document.getElementById('textureStrength'); if (t) { t.value = '0'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('change')); }
  await W(3000);
  const shown = () => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; };
  for (const id of ['viewMode_2d', 'btnMainLayersOpenEditor']) { if (shown()) break; document.getElementById(id)?.click(); for (let i = 0; i < 60 && !shown(); i++) await W(250); }
  for (let i = 0; i < 60 && !(window.svgEditor && window.svgEditor._sketchLayer); i++) await W(250); await W(800);
  if (!shown()) return 'editor not open';
  const ed = window.svgEditor;
  const L = await import('./editor/layers.js');
  // the default board's own carved layers stay as they are; only the probe layer is new
  const lay = L.addLayer(ed, { name: 'probe ' + kind }); L.setActiveLayer(ed, lay.id);
  const id = String(lay.id);
  const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
  if (kind === 'flat') {
    const pts = [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]].map(([x, y]) => [3.5 + x * c - y * s, 4.5 + x * s + y * c]);
    ed._sketchLayer.polygon(pts.map((p) => p.join(',')).join(' ')).attr({ fill: '#000000', stroke: 'none', 'data-layer': id });
    Object.assign(lay, { profile: 'flat', depth: 0.25, edgeFilletRadius: 0, blur: 0 });
  } else if (kind === 'ballfillet') {
    ed._sketchLayer.ellipse(2.8, 2.0).center(3.5, 4.5).attr({ fill: '#000000', stroke: 'none', 'data-layer': id });
    Object.assign(lay, { profile: 'ballnose', depth: 0.35, edgeFilletRadius: 0.12, blur: 0 });
  } else if (kind === 'text') {
    ed._sketchLayer.text('Fred').font({ size: 2.2, family: 'Arial', weight: 'bold' }).center(3.5, 4.5).attr({ fill: '#000000', 'data-layer': id });
    Object.assign(lay, { profile: 'vbit', angle: 90, depth: 0.25, edgeFilletRadius: 0, blur: 0 });
  } else return 'unknown ' + kind;
  (await import('./editor/editor-commit.js')).commitEdit(ed); await W(800);
  L.setLayerCarve(ed, id, true); await W(800);
  document.getElementById('editorApply').click();
  for (let i = 0; i < 120 && shown(); i++) await W(250);
  await W(12000);
  const S = await import('./core/state.js');
  const layers = (ed._layers || []).map((l) => ({ id: l.id, name: l.name, profile: l.profile, depth: l.depth, fillet: l.edgeFilletRadius, carve: l.carve, mask: !!l._mask, brick: !!l._brickMask }));
  window.__probeBoardP = JSON.stringify({ P: JSON.parse(JSON.stringify(S.P)) });
  return JSON.stringify({ kind, W: S.P.widthIn, H: S.P.heightIn, spacing: S.P.spacing, nx: S.lastResult?.nx, nz: S.lastResult?.nz, layers });
})()
