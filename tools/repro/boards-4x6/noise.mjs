// The TERRAIN TEXTURE / TERRAIN SHAPE / ANATOMY controls, set through their own DOM controls (value + input + change).
import { setValue, settle, sleep } from './lib.mjs';

const P = (b) => b.js(`import('./core/state.js').then((s)=>JSON.stringify({ noiseType: s.P.noiseType, textureStrength: s.P.textureStrength, scale: s.P.scale, detailDensity: s.P.detailDensity, detailStrength: s.P.detailStrength, textureRelief: s.P.textureRelief, symmetry: s.P.symmetry, mapZoom: s.P.mapZoom, seedOffsetX: s.P.seedOffsetX, seedOffsetY: s.P.seedOffsetY, smoothIntensity: s.P.smoothIntensity, smoothRadius: s.P.smoothRadius, anatomy: s.P.anatomy, anatomyAmount: s.P.anatomyAmount, filterTweaks: s.P.filterTweaks, macroScale: s.P.macroScale, peakShape: s.P.peakShape, carveZ: s.P.carveZ }))`).then(JSON.parse);

/** Tweak keys are the CURRENT filter's Edit Filter rows (core/noise/<filter>.js `tweaks`), plus 'filterTerrain' (the
 *  TERRAIN TEXTURE > Filter Terrain row, core/noise/filter-terrain.js). A key with no row throws (no silent skips).
 *  n = { type, strength, relief:'raised'|'carved', scale, detailDensity, detailStrength, symmetry, mapZoom, panX, panY,
 *  smooth:[intensity, radius], tweaks:{key:value}, anatomy:{style, amount, rows:{key:value}}, shape:{macroScale, peakShape, density, clustering} } */
export async function applyNoise(b, n) {
  const res = {};
  const sv = async (id, v, ev = 'change') => { const r = await setValue(b, id, v, ev); res[id] = r; if (r !== 'ok') throw new Error(`${id} ${r}`); await sleep(250); };
  if (n.seed != null) { // the header's random-seed die (#btnRandomSeed), its Math.random pinned for one click -> seed n.seed
    res.seed = await b.js(`(async()=>{ const e=document.getElementById('btnRandomSeed'); if(!e) return 'MISSING'; const R=Math.random; Math.random=()=>(${n.seed}+0.5)/99999; try { e.click(); } finally { Math.random=R; } await new Promise(r=>setTimeout(r,500)); const s=await import('./core/state.js'); return s.P.seed; })()`);
    if (res.seed !== n.seed) throw new Error('seed ' + res.seed);
    await settle(b, 150000);
  }
  if (n.type) { await sv('noiseType', n.type); await sleep(600); }
  if (n.strength != null) await sv('textureStrength', n.strength);
  if (n.relief) { const r = await b.js(`(()=>{ const e=document.getElementById('textureReliefBtn_${n.relief}'); if(!e) return 'MISSING'; e.click(); return 'ok'; })()`); res.relief = r; await sleep(400); }
  if (n.scale != null) await sv('scale', n.scale);
  if (n.detailDensity != null) await sv('detailDensity', n.detailDensity);
  if (n.detailStrength != null) await sv('detailStrength', n.detailStrength);
  if (n.symmetry) await sv('symmetry', n.symmetry);
  if (n.mapZoom != null) await sv('mapZoom', n.mapZoom);
  if (n.panX != null) await sv('seedOffsetX', n.panX);
  if (n.panY != null) await sv('seedOffsetY', n.panY);
  if (n.smooth) { await sv('smoothIntensity', n.smooth[0]); await sv('smoothRadius', n.smooth[1]); }
  if (n.shape) for (const [k, v] of Object.entries(n.shape)) await sv(k, v);
  if (n.tweaks) {
    for (const [k, v] of Object.entries(n.tweaks)) {
      const r = await b.js(`(()=>{ const row=document.querySelector('#filterTweaksBody [data-tweak-key=${JSON.stringify(k)}], #filterTerrainBody [data-tweak-key=${JSON.stringify(k)}]'); if(!row) return 'MISSING row'; const e=row.querySelector('input[type=number]'); if(!e) return 'MISSING input'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return 'ok'; })()`);
      res['tweak.' + k] = r; if (r !== 'ok') throw new Error(`tweak ${k} ${r}`);
      await sleep(250);
    }
  }
  if (n.anatomy) {
    await sv('anatomy', n.anatomy.style); await sleep(600);
    if (n.anatomy.amount != null) await sv('anatomyAmount', n.anatomy.amount);
    for (const [k, v] of Object.entries(n.anatomy.rows || {})) await sv(k, v);
  }
  await sleep(800); await settle(b, 150000);
  const got = await P(b);
  got.seed = await b.js(`import('./core/state.js').then((s)=>s.P.seed)`);
  return { set: res, state: got };
}

/** Heights summary of the live result: lo / hi (inches). */
export const heightsRange = (b) => b.js(`import('./core/state.js').then((m)=>{ const h=m.lastResult?.heights; if(!h) return 'none'; let lo=Infinity,hi=-Infinity; for(const v of h){ if(v<lo)lo=v; if(v>hi)hi=v; } return JSON.stringify([+lo.toFixed(3), +hi.toFixed(3)]); })`).then((s) => (s === 'none' ? null : JSON.parse(s)));
