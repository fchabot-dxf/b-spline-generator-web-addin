// In-page timing of the stamp mask build (this page's own core/stamp/index.js rasterizeSvg -- old or new), on the
// current board's first carved art layer, at the display grid and at the finest RESOLUTIONS entry. Each call gets a
// unique SVG (a trailing comment) so the distance cache never hits. Median of 7 after 2 warm-ups.
(async () => {
  const ed = window.svgEditor; const S = await import('./core/state.js'); const P = S.P;
  const { rasterizeSvg } = await import('./core/stamp/index.js');
  const { applyLayerTransform } = await import('./core/stamp/transform.js');
  const { getLayerSvg } = await import('./editor/editor-io.js');
  const layer = ed._layers.find((l) => l._mask);
  const svg = applyLayerTransform(getLayerSvg(ed, layer.id), { tx: 0, ty: 0, rotation: 0, scale: 1, mirrorX: false, mirrorY: false }, P.widthIn, P.heightIn);
  let n = 0;
  const one = async (nx, nz) => { const t0 = performance.now(); await rasterizeSvg(svg.replace('</svg>', `<!-- t${++n} --></svg>`), nx, nz, 0, P.widthIn, P.heightIn, layer.profile, layer.depth, layer.angle ?? 90, layer.edgeFilletRadius || 0, 2.2); return performance.now() - t0; };
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const grids = { display: [S.lastResult.nx, S.lastResult.nz], finest: [Math.round(P.widthIn / 0.011) + 1, Math.round(P.heightIn / 0.011) + 1] };
  let SS = null; try { SS = await import('./core/stamp/supersample.js'); } catch (_) { /* the old code */ }
  const out = {};
  for (const [k, [nx, nz]] of Object.entries(grids)) {
    for (let i = 0; i < 2; i++) await one(nx, nz);
    const ts = []; for (let i = 0; i < 7; i++) ts.push(await one(nx, nz));
    out[k] = { nx, nz, s: SS ? SS.stampSupersampleFor(nx, nz) : 1, medianMs: +med(ts).toFixed(1), minMs: +Math.min(...ts).toFixed(1), maxMs: +Math.max(...ts).toFixed(1) };
  }
  // the pieces at the display grid, new code only: render, distance field + sampling, profile loop
  if (SS) {
    const RS = await import('./core/stamp/render-svg.js'); const { buildStampMask } = await import('./core/stamp/mask.js');
    for (const [k, [nx, nz]] of Object.entries(grids)) for (const f of [1, 2, 4]) {
      const { s, bufferW, bufferH } = SS.stampBufferSize(nx, nz, f, Infinity);
      const r = [], d = [], m = [];
      for (let i = 0; i < 5; i++) {
        const cv = document.createElement('canvas'); cv.width = bufferW; cv.height = bufferH; const ctx = cv.getContext('2d', { willReadFrequently: true });
        let t = performance.now(); await RS.renderSvgNative(ctx, RS.prepareSvgForRaster(RS.sanitizeSvgForRaster(svg), bufferW, bufferH), bufferW, bufferH);
        const data = ctx.getImageData(0, 0, bufferW, bufferH).data; r.push(performance.now() - t);
        t = performance.now(); const dist = SS.gridDistancesFromRaster(data, bufferW, bufferH, nx, nz, P.widthIn, true); d.push(performance.now() - t);
        t = performance.now(); buildStampMask(dist.distIn, nx, nz, dist.maxInsideIn, { stampProfile: layer.profile, stampDepth: layer.depth, stampVBitAngle: layer.angle, edgeFilletRadius: layer.edgeFilletRadius, filletPower: 2.2 }); m.push(performance.now() - t);
        cv.width = 0; cv.height = 0;
      }
      out[`${k}_s${s}_pieces`] = { bufferPx: bufferW * bufferH, renderMs: +med(r).toFixed(1), distanceMs: +med(d).toFixed(1), profileMs: +med(m).toFixed(1) };
    }
  }
  return JSON.stringify(out);
})()
