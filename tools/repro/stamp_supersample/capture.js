// For every carved art layer with a mask: re-render its alpha through the app's own path (the args updateStampMasks
// resolves), rebuild the mask from it with the shipped functions, and check the hashes equal the app's own layer._mask
// (window hole cleared the same way). Returns fixture entries (alpha as base64).
(async () => {
  const ed = window.svgEditor; const S = await import('./core/state.js'); const P = S.P;
  const { applyLayerTransform } = await import('./core/stamp/transform.js');
  const { getLayerSvg } = await import('./editor/editor-io.js');
  const MM = await import('./main/stamp-mask-manager.js');
  const RS = await import('./core/stamp/render-svg.js');
  const SS = await import('./core/stamp/supersample.js');
  const { buildStampMask } = await import('./core/stamp/mask.js');
  const { frameWindowGeometry } = await import('./editor/contour-from-frame.js');
  const { frameContext } = await import('./editor/editor-frame-profile.js');
  const fnv = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
  const hashes = (m) => ({ body: fnv(m.body), fillet: fnv(m.fillet), isStamped: fnv(m.isStamped) });
  const nx = S.lastResult.nx, nz = S.lastResult.nz;
  const hole = frameWindowGeometry(frameContext(ed))?.hole || null;
  const out = [];
  for (const layer of ed._layers) {
    if (!layer._mask) continue;
    const l = MM.resolveLegacyStampLayer(layer);
    const blurIn = layer.blur ?? l.blur ?? 0;
    const tool = {
      profile: layer.profile ?? l.profile ?? P.stampProfile, depth: layer.depth ?? l.depth ?? P.stampDepth,
      angle: layer.angle ?? l.angle ?? P.stampVBitAngle, fillet: layer.edgeFilletRadius ?? l.edgeFilletRadius ?? P.stampEdgeFilletRadius ?? 0,
      power: layer.filletPower ?? l.filletPower ?? P.stampFilletPower ?? 2.2 };
    const tr = { tx: layer.tx ?? l.tx ?? 0, ty: layer.ty ?? l.ty ?? 0, rotation: layer.rotation ?? l.rotation ?? 0, scale: layer.scale ?? l.scale ?? 1,
      mirrorX: layer.mirrorX !== undefined ? !!layer.mirrorX : !!l.mirrorX, mirrorY: layer.mirrorY !== undefined ? !!layer.mirrorY : !!l.mirrorY };
    const svg = applyLayerTransform(getLayerSvg(ed, layer.id), tr, P.widthIn, P.heightIn);
    const { s, bufferW, bufferH } = SS.stampBufferSize(nx, nz);
    const cv = document.createElement('canvas'); cv.width = bufferW; cv.height = bufferH;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, bufferW, bufferH); ctx.filter = blurIn > 0 ? `blur(${blurIn * s}px)` : 'none';
    await RS.renderSvgNative(ctx, RS.prepareSvgForRaster(RS.sanitizeSvgForRaster(svg), bufferW, bufferH), bufferW, bufferH);
    const data = ctx.getImageData(0, 0, bufferW, bufferH).data;
    const d = SS.gridDistancesFromRaster(data, bufferW, bufferH, nx, nz, P.widthIn, !(blurIn > 0));
    const m = buildStampMask(d.distIn, nx, nz, d.maxInsideIn, { stampProfile: tool.profile, stampDepth: tool.depth, stampVBitAngle: tool.angle, edgeFilletRadius: tool.fillet, filletPower: tool.power });
    if (hole) MM.clearStampMaskInWindow(m, hole, nx, nz, P.widthIn, P.heightIn);
    const alpha = new Uint8Array(bufferW * bufferH); for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    let bin = ''; for (let i = 0; i < alpha.length; i += 0x8000) bin += String.fromCharCode.apply(null, alpha.subarray(i, i + 0x8000));
    out.push({ layer: layer.name, nx, nz, s, bufferW, bufferH, widthIn: P.widthIn, heightIn: P.heightIn, blurIn, tool, hole: !!hole,
      app: hashes(layer._mask), replay: hashes(m), metrics: layer._mask.metrics, alphaB64: btoa(bin) });
  }
  return JSON.stringify(out);
})()
