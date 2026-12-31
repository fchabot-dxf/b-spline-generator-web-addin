// Frame layer outline + hover on a board with Rosette corner stones + curve-end stones (Fred's 2nd shot, 2026-12-31).
// Usage: node tools/repro/frame_outline_select_stones.mjs <outdir> <tag> [template_id]
import path from 'node:path';
import { startSession, sleep } from './selection_outline/cdp.mjs';
const OUT = path.resolve(process.argv[2]), TAG = process.argv[3] || 'x', TPL = process.argv[4] || 'template_10';
const S = await startSession({ out: OUT, http: Number(process.env.HP || 8971), cdp: Number(process.env.CDP || 9571) });
await S.boot(1400, 900, false);
const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
const click = (id, wait = 800) => S.ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(id)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
const set = (id, v, w = 1500) => S.ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(id)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,${w})); return 'ok'; })()`);
await set('widthIn', 4.5); await set('heightIn', 6.5);
console.log('2d', await click('viewMode_2d', 3000));
for (let i = 0; i < 40 && !(await S.ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(500);
await S.ev(`(async()=>{ const S=${LS}; await S.pickAddType('brick', S.ADD_PICKERS[1]); await new Promise(r=>setTimeout(r,2500)); })()`);
console.log('tpl', await set('editorFrameTemplate', TPL, 2500));
await S.ev(`(async()=>{ const B=await import('/b-spline-gen/html/main/brick-panel.js'); B.selectBrickRegion('frame'); await new Promise(r=>setTimeout(r,900)); B.setFrameBandPreset('arch_bead_all'); await new Promise(r=>setTimeout(r,1500)); })()`);
console.log('quoin', await click('brickFrameQuoin_rosette', 1500), await click('brickFrameQuoinParam_curveEnds_on', 1500));
console.log('gen', await click('brickGenerate', 4000));
if (!(await S.ev('!!document.getElementById("svgEditorModal") && getComputedStyle(document.getElementById("svgEditorModal")).display!=="none"'))) { console.log('re-enter 2d', await click('viewMode_2d', 3500)); for (let i = 0; i < 40 && !(await S.ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(500); }
console.log(await S.ev(`(async()=>{ const S=${LS}; const l=window.svgEditor._layers.find(l=>l.brickKind==='frame'); const ok=await S.selectEditorRow('bricks', String(l.id)); await new Promise(r=>setTimeout(r,2500));
 const sk=window.svgEditor._sketchLayer.node; const by={}; for (const n of sk.querySelectorAll('[data-layer="'+l.id+'"]')){ const k=n.tagName+'|fill='+n.getAttribute('fill')+'|'+(n.getAttribute('data-brick-role')||'')+'|'+(n.getAttribute('data-brick-id')||'').replace(/\\d+$/,''); by[k]=(by[k]||0)+1; }
 return JSON.stringify({ok, by}); })()`));
await S.shot(path.join(OUT, `${TAG}_${TPL}_select.png`), { x: 0, y: 0, width: 1400, height: 900, scale: 0.8 });
// hover: real pointer over the first piece of each kind in `kinds` (the piece's centre on screen), Select tool
const kinds = (process.argv[5] || 'curve-end,corner').split(',');
const pieces = JSON.parse(await S.ev(`(()=>{ const sk=window.svgEditor._sketchLayer.node; const out={}; for (const n of sk.querySelectorAll('polygon[data-brick=frame], path[data-brick=frame]')) { const id=n.getAttribute('data-brick-id')||'', role=n.getAttribute('data-brick-role')||''; const k=role+'|'+id.replace(/\\d+/g,'#'); const r=n.getBoundingClientRect(); if(!r.width) continue; (out[k]=out[k]||[]).push({id, cx:r.x+r.width/2, cy:r.y+r.height/2, w:r.width}); } return JSON.stringify(Object.fromEntries(Object.entries(out).map(([k,v])=>[k,{n:v.length, first:v[0]}]))); })()`));
console.log('piece kinds', JSON.stringify(pieces));
globalThis.__pieces = pieces;
await S.ev(`document.getElementById('toolSelect')?.click()`);
for (const k of Object.keys(pieces).filter((x) => kinds.some((s) => x.includes(s)))) {
  const p = pieces[k].first;
  await S.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.cx, y: p.cy }); await sleep(900);
  const h = await S.ev(`(()=>{ const ed=window.svgEditor; const hh=ed._hoverHighlight; if(!hh) return 'none'; const n=hh.node; return JSON.stringify({tag:n.tagName, fill:n.getAttribute('fill'), stroke:n.getAttribute('stroke'), sw:n.getAttribute('stroke-width'), cls:n.getAttribute('class'), pts:(n.getAttribute('points')||n.getAttribute('d')||'').slice(0,160), cfill:getComputedStyle(n).fill, cstroke:getComputedStyle(n).stroke, csw:getComputedStyle(n).strokeWidth, cop:getComputedStyle(n).opacity, so:n.getAttribute('stroke-opacity'), par:n.parentNode.id, attrs:[...n.attributes].map(a=>a.name).join(',')}); })()`);
  console.log('hover', k, h);
  await S.shot(path.join(OUT, `${TAG}_${TPL}_hover_${k.replace(/[^a-z0-9]+/gi, '-')}.png`), { x: 0, y: 0, width: 1400, height: 900, scale: 0.8 });
}
console.log('errors', JSON.stringify(S.errors));
process.exit(0);
