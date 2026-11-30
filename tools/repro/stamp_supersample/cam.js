// window.__cam = { ex, ez, r, at?: [bx, by] (board inches, y down), from?: 'layer' }: the carved layers' colour drape off
// (display-only, so the shading reads), the camera framed on the probe layer (or `at`), the canvas rect stored for a clip.
(async () => {
  const W = (ms) => new Promise((r) => setTimeout(r, ms));
  const c = window.__cam; const ed = window.svgEditor; const S = await import('./core/state.js'); const P = S.P;
  const L = await import('./editor/layers.js'); const { AppState } = await import('./main/app-state.js');
  for (const l of ed._layers) if (l._mask && l.showColor !== false) L.setLayerShowColor(ed, l.id, false);
  await W(4000);
  let bx, by;
  if (c.at) [bx, by] = c.at;
  else {
    // the centroid of the carved mask (grid row 0 = the board's bottom)
    const m = ed._layers.find((l) => l._mask)._mask; const nx = S.lastResult.nx, nz = S.lastResult.nz;
    let sx = 0, sy = 0, n = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (m.body[j * nx + i] > 0) { sx += i / (nx - 1) * P.widthIn; sy += P.heightIn * (1 - j / (nz - 1)); n++; }
    bx = sx / n + (c.dx || 0); by = sy / n + (c.dy || 0);
  }
  const p = AppState.preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(c.ex, 0, c.ez, 'ZXY'));
  o._targetOrb.r = c.r;
  o._targetOrb.target.set(bx - P.widthIn / 2, P.heightIn / 2 - by, c.tz ?? 0.3);
  o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
  const pos = new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q);
  p._camera.position.addVectors(o._orb.target, pos); p._camera.quaternion.copy(o._orb.q);
  if (typeof p.updateFrustum === 'function') p.updateFrustum(); else if (typeof o.updateFrustum === 'function') o.updateFrustum();
  // the "saved on another device" notice: hidden for the shot (never clicked)
  for (const d of [...document.querySelectorAll('body *')].filter((e) => /on another device/.test(e.textContent || '') && e.querySelector('button'))) { if (![...d.querySelectorAll('*')].some((k) => k !== d && /on another device/.test(k.textContent || '') && k.querySelector('button'))) d.style.visibility = 'hidden'; }
  p._needsRender = true; await W(1500);
  const rc = p._canvas.getBoundingClientRect();
  // optional: the TRUE drawn edge (board inches) projected through this camera, as a thin red overlay line
  if (c.edge) {
    let ov = document.getElementById('__edgeOverlay');
    if (!ov) { ov = document.createElement('canvas'); ov.id = '__edgeOverlay'; document.body.appendChild(ov); }
    Object.assign(ov.style, { position: 'fixed', left: rc.x + 'px', top: rc.y + 'px', width: rc.width + 'px', height: rc.height + 'px', pointerEvents: 'none', zIndex: 99999 });
    ov.width = rc.width; ov.height = rc.height; const g = ov.getContext('2d');
    const pr = ([bx2, by2]) => { const v = new T.Vector3(bx2 - P.widthIn / 2, P.heightIn / 2 - by2, c.edgeZ ?? 0.3).project(p._camera); return [(v.x + 1) / 2 * rc.width, (1 - v.y) / 2 * rc.height]; };
    const [a, b] = c.edge.map(pr); g.strokeStyle = '#e00000'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
  }
  window.__clip = { x: rc.x, y: rc.y, width: rc.width, height: rc.height, scale: 1 };
  return JSON.stringify({ target: [bx, by], clip: window.__clip, threeKey: !!T });
})()
