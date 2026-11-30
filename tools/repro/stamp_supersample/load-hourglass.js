(async () => {
  const W = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && !window.svgEditor; i++) await W(250);
  const name = 'Tapered Hourglass 7x9 2026-11-23';
  const r = await fetch(`${window.BSPLINE_PRESETS_API_URL}/projects/${encodeURIComponent(name)}`);
  if (!r.ok) return 'HTTP ' + r.status;
  const snap = await r.json();
  window.__hourglass = JSON.parse(JSON.stringify(snap));
  const { COORD_SYSTEM } = await import('./core/coords.js');
  if (snap?.P && Array.isArray(snap.P.points)) snap.P.points = snap.P.points.map((pt) => { const ui = COORD_SYSTEM.toUI(pt[0], pt[1]); return [ui.x, ui.y]; });
  const { applySnapshot } = await import('./main/snapshot-manager.js');
  const { AppState } = await import('./main/app-state.js');
  await applySnapshot(snap, AppState.preview, { source: 'load', historyLabel: 'probe load' });
  await W(12000);
  const S = await import('./core/state.js');
  const ed = window.svgEditor;
  const layers = (ed._layers || []).map((l) => ({ id: l.id, name: l.name, profile: l.profile, depth: l.depth, angle: l.angle, blur: l.blur, fillet: l.edgeFilletRadius, carve: l.carve, visible: l.visible, mask: !!l._mask, brick: !!l._brickMask }));
  return JSON.stringify({ W: S.P.widthIn, H: S.P.heightIn, spacing: S.P.spacing, nx: S.lastResult?.nx, nz: S.lastResult?.nz, layers, blocked: window.__blockedWrites });
})()
