// Save a built board through the app's own Save As, then reload it in a NEW browser and shoot it (3D + 2D + thumbnail).
import { startBrowser, waitApp, settle, click, saveAs, loadProject, APP, WD, sleep } from './lib.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { TOPVIEW } from './topview.mjs';

export const HEIGHTS_HASH = `(async()=>{ const m=await import('./core/state.js'); const h=m.lastResult?.heights; if(!h) return 'none'; let x=2166136261; for (let i=0;i<h.length;i++){ x^=Math.round(h[i]*1e4); x=Math.imul(x,16777619);} let lo=Infinity,hi=-Infinity; for (let i=0;i<h.length;i++){ if(h[i]<lo) lo=h[i]; if(h[i]>hi) hi=h[i]; } return JSON.stringify({ n:h.length, hash:(x>>>0).toString(36), lo:+lo.toFixed(4), hi:+hi.toFixed(4) }); })()`;

/** 3D view shot: the 3D mode, the board framed by the app's own view; then the 2D editor shot. */
export async function shots(b, base) {
  await b.js(`(()=>{ const x=document.querySelector('#continueBanner [data-a="x"]'); if(x) x.click(); return 1; })()`);
  await click(b, 'viewMode_3d', 2500); await settle(b);
  await b.shot(`${base}.png`);
  await click(b, 'viewMode_2d', 4000);
  await sleep(1500);
  await b.shot(`${base}-2d.png`);
  await click(b, 'editorCancel', 1500).catch(() => {});
  await b.js(`(()=>{ const c=document.getElementById('editorCancel')||[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Cancel'&&x.offsetParent); if(c) c.click(); return 1; })()`);
  await click(b, 'viewMode_3d', 1500);
}

export async function saveBoard(b, name) {
  await settle(b);
  const before = JSON.parse(await b.js(HEIGHTS_HASH));
  const body = await saveAs(b, name);
  const file = `${WD}/${name}.json`;
  writeFileSync(file, body);
  const d = JSON.parse(body);
  const thumb = d.thumbnail || '';
  if (/^data:image\/(jpeg|png);base64,/.test(thumb)) writeFileSync(`${WD}/${name}-thumb.jpg`, Buffer.from(thumb.split(',')[1], 'base64'));
  return { file, bytes: body.length, heights: before, thumbOk: /^data:image\//.test(thumb) };
}

/** Reload `name` from its captured JSON in a NEW browser (the app's own Projects load), shoot it, compare. */
export async function reloadCheck(name, built) {
  const body = readFileSync(`${WD}/${name}.json`, 'utf8');
  const b = await startBrowser({ preload: { [name]: body } });
  try {
    await b.send('Page.navigate', { url: APP });
    await waitApp(b); await settle(b);
    await loadProject(b, name, body);
    await settle(b, 120000); await sleep(2000); await settle(b);
    const after = JSON.parse(await b.js(HEIGHTS_HASH));
    const saved = JSON.parse(body).P;
    const now = JSON.parse(await b.js(`(async()=>{ const s=await import('./core/state.js'); return JSON.stringify(s.persistableP()); })()`));
    const keys = ['widthIn', 'heightIn', 'carveZ', 'shapeFlat', 'isolateSkeleton', 'surfaceHeightIn', 'thickness', 'thickenEnabled', 'seed', 'noiseType', 'textureStrength', 'textureRelief', 'scale', 'detailDensity', 'detailStrength', 'symmetry', 'mapZoom', 'seedOffsetX', 'seedOffsetY', 'smoothIntensity', 'smoothRadius', 'filterTweaks', 'anatomy', 'anatomyAmount'];
    const diff = keys.filter((k) => JSON.stringify(saved[k]) !== JSON.stringify(now[k])).map((k) => `${k}: ${saved[k]} -> ${now[k]}`);
    const frame = { templateId: now.frame && now.frame.templateId, bars: now.frame && now.frame.bars };
    if (JSON.stringify(saved.frame) !== JSON.stringify(now.frame)) diff.push('frame record differs');
    if ((saved.stlLayers || []).length !== (now.stlLayers || []).length) diff.push('stl count');
    if ((saved.heightLayers || []).length !== (now.heightLayers || []).length) diff.push('height count');
    if ((saved.editorSvg || '').length !== (now.editorSvg || '').length) diff.push(`editorSvg length ${(saved.editorSvg || '').length} -> ${(now.editorSvg || '').length}`);
    writeFileSync(`${WD}/${name}.reloaded-svg.txt`, now.editorSvg || '');
    try { const u = await b.js(TOPVIEW); writeFileSync(`${WD}/${name}.top.png`, Buffer.from(u.split(',')[1], 'base64')); } catch (e) { console.log('topview', String(e)); }
    const thinBadge = await b.js(`(()=>{ const m=[...document.querySelectorAll('body *')].filter(e=>e.children.length===0 && e.offsetParent && /^\\s*\\d+ (through|thin)/.test(e.textContent)); return m.map(e=>e.textContent.trim()).join(' | ') || 'none'; })()`);
    await shots(b, `${WD}/${name}`);
    const hReadout = await b.js(`(()=>{ const m=[...document.querySelectorAll('body *')].filter(e=>e.children.length===0 && e.offsetParent && /^\\s*H\\s+[0-9.]+/.test(e.textContent)); return m.map(e=>e.textContent.trim()).join(' | ') || 'none'; })()`);
    return { hReadout, thinBadge, heightsBuilt: built, heightsReloaded: after, same: built && after.hash === built.hash, diff, frame, pageErrors: b.pageErrors.slice(), consoleErrors: b.consoleErrors.slice(0, 5) };
  } finally { await b.close(); }
}
