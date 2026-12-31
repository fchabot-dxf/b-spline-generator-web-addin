// node outlines.mjs : one PNG per frame template (the editor's own drawing of it on a 4 x 6 board) into <out>/outlines.
import { startBrowser, waitApp, settle, click, setValue, APP, WD, sleep, writeProbeMarker, dropProbeMarker, stopServer } from './lib.mjs';
import { newBoard, terrain } from './steps.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
writeProbeMarker();
const b = await startBrowser();
mkdirSync(`${WD}/outlines`, { recursive: true });
try {
  await b.send('Page.navigate', { url: APP });
  await waitApp(b); await settle(b);
  await newBoard(b);
  await terrain(b, { shapeFlat: true, textureFlat: true, surfaceIn: 1 });
  const spec = await b.js(`(async()=>{ const F = await import('./main/frame-panel.js'); const s = F.currentFrameSolidSpec(4, 6); return JSON.stringify(s, (k, v) => (Array.isArray(v) && v.length > 40 ? '[' + v.length + ']' : v)).slice(0, 3000); })()`);
  console.log('spec', spec);
  const ids = JSON.parse(await b.js(`(async()=>{ const f = await import('./core/frame-record.js'); return JSON.stringify(f.FRAME_DEFS.templates.filter(t=>!t.hidden).map(t=>t.id)); })()`));
  await click(b, 'viewMode_2d', 4000);
  for (const id of ids) {
    await b.js(`(async()=>{ const F = await import('./main/frame-panel.js'); F.editFrameNow({ templateId: ${JSON.stringify(id)}, params: {} }); return 1; })()`);
    await sleep(2500);
    const r = JSON.parse(await b.js(`JSON.stringify((()=>{ const svg=window.svgEditor._sketchLayer.node.ownerSVGElement; const r=svg.getBoundingClientRect(); return {x:r.left,y:r.top,w:r.width,h:r.height}; })())`));
    await b.shot(`${WD}/outlines/${id}.png`, { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.w, 1400), height: Math.min(r.h, 900 - r.y) });
  }
  console.log('errors', JSON.stringify(b.pageErrors));
} finally { await b.close(); dropProbeMarker(); stopServer(); }
