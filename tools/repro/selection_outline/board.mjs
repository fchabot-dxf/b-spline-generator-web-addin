// The mock's board: Bricks (a generated Wall), a two-layer Vector (a filled shape layer + a text layer), a generated
// Lattice and a Mesh (a dome STL), built from the editor's '+' as a user would. Returns { vectorKey, shapeLayer, textLayer }.
import { sleep } from './cdp.mjs';

const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
const DOME_JS = `(() => { const tris = []; const R = 30, H = 14, N = 18, M = 6;
  const pt = (a, k) => { const t = k / M, r = R * Math.cos(t * Math.PI / 2), z = H * Math.sin(t * Math.PI / 2); return [r * Math.cos(a), r * Math.sin(a), z]; };
  for (let i = 0; i < N; i++) { const a0 = i / N * 2 * Math.PI, a1 = (i + 1) / N * 2 * Math.PI;
    tris.push([[0, 0, 0], pt(a1, 0), pt(a0, 0)]);
    for (let k = 0; k < M; k++) { const p00 = pt(a0, k), p01 = pt(a1, k), p10 = pt(a0, k + 1), p11 = pt(a1, k + 1); tris.push([p00, p01, p11]); if (k < M - 1) tris.push([p00, p11, p10]); } }
  const b = new ArrayBuffer(84 + 50 * tris.length), v = new DataView(b); v.setUint32(80, tris.length, true);
  tris.forEach((t, i) => { const o = 84 + 50 * i; t.forEach((p, j) => p.forEach((c, k) => v.setFloat32(o + 12 + j * 12 + k * 4, c, true))); }); return b; })()`;

export async function buildBoard({ ev, settle }) {
  const click = (sel, wait = 700) => ev(`(async()=>{ const b=document.querySelector(${JSON.stringify(sel)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
  const addType = (type) => ev(`(async () => { const S = ${LS}; const k = await S.pickAddType(${JSON.stringify(type)}, S.ADD_PICKERS[1]); await new Promise(r => setTimeout(r, 2500)); return String(k); })()`);
  console.log('2d', await click('#viewMode_2d', 3000));
  for (let i = 0; i < 40 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(500);
  console.log('brick', await addType('brick'), await click('#brickTool_wall', 800), await click('#brickGenerate', 4000));
  console.log('draw', await addType('draw'));
  const vec = JSON.parse(await ev(`(async()=>{
    const L = await import('/b-spline-gen/html/editor/layers.js'); const S = ${LS}; const C = await import('/b-spline-gen/html/editor/editor-commit.js');
    const ed = window.svgEditor; const st = await import('/b-spline-gen/html/core/state.js');
    const W = ed._mW || st.P.widthIn, H = ed._mH || st.P.heightIn;
    const a = L.getActiveLayer(ed);
    // the shape layer: a filled oval and a star-ish path near the top
    ed._sketchLayer.ellipse(W * 0.5, H * 0.2).center(W * 0.5, H * 0.3).attr({ 'data-layer': a, fill: '#b5651d', stroke: '#b5651d', 'stroke-width': 0.02 });
    C.commitEdit(ed);
    const t = await S.addVectorLayer();
    ed._sketchLayer.text('FRED').font({ family: 'Arial', size: H * 0.1, weight: 'bold', anchor: 'middle' }).attr({ 'data-layer': t.id, fill: '#2e7d32', x: W * 0.5, y: H * 0.62 });
    C.commitEdit(ed);
    const key = S.stackItems().find((i) => i.type === 'draw' && (i.ref.id === a || (i.ref.layers||[]).includes?.(a)))?.key || ('layer:' + a);
    return JSON.stringify({ W, H, shapeLayer: String(a), textLayer: String(t.id), key });
  })()`));
  console.log('vector', JSON.stringify(vec));
  await sleep(2000);
  console.log('lattice', await addType('lattice'), await click('#toolLattice', 1200), await click('#latticeGenerate', 7000));
  // Pixel: a patch with two painted layers (a mound lower-left, a mound right), as editor_tree_probe's addPixel2
  console.log('pixel', await addType('height'), await ev(`(async()=>{ const H = await import('/b-spline-gen/html/main/height-panel.js'); const Ra = await import('/b-spline-gen/html/core/height/raster.js');
    if (!H.activeHeightLayer()) return 'no patch';
    while ((H.activeHeightLayer().layers || []).length < 2) await H.addPaintLayer();
    const rec = H.activeHeightLayer();
    for (const [i, l] of rec.layers.entries()) {
      const cols = l.raster.cols, rows = l.raster.rows, d = new Float32Array(cols * rows);
      const cx = cols * (0.28 + 0.44 * i), cy = rows * (0.78 - 0.1 * i), r = Math.min(cols, rows) * 0.14;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const q = Math.hypot(x - cx, y - cy) / r; if (q < 1) d[y * cols + x] = 0.3 * (1 - q * q); }
      H.selectPatchLayer(l.id); H.setPatchLayerField(l.id, 'raster', await Ra.encodeRaster(d, cols, rows));
    }
    await new Promise(r=>setTimeout(r,1500)); return JSON.stringify({ patch: rec.id, layers: rec.layers.map(l => ({ id: l.id, kind: l.kind, cols: l.raster.cols, rows: l.raster.rows })), keys: Object.keys(rec) }); })()`));
  console.log('mesh', await ev(`(async () => { const M = await import('/b-spline-gen/html/main/stl-panel.js'); const r = M.addStlFromBuffer(${DOME_JS}, 'Dome.stl'); await new Promise(r => setTimeout(r, 2500)); return String(r && (r.id || r)); })()`));
  console.log('3d', await click('#viewMode_3d', 3000));
  await settle();
  const rows = JSON.parse(await ev(`(async()=>{ const S=${LS}; return JSON.stringify(S.stackListRows()); })()`) || '[]');
  console.log('rows', JSON.stringify(rows));
  return { ...vec, rows };
}
