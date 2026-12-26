// usage: node slidergain.mjs [filter] [seed] [style]  -> each body slider at its end: the board's change vs the default board (rms /
// max, in), Amount 1, 7 x 10 in, default settings (Fred's target: >= ~0.06 in rms)
const B = new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url).href;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { DEFAULT } = await import(B + 'core/state.js');
const { generateHeightmap } = await import(B + 'core/terrain.js');
const { ANATOMY_CONTROLS, controlApplies } = await import(B + 'core/noise/anatomy.js');
const [nt = 'simplex', seed = '1234', style = 'gaunt'] = process.argv.slice(2);
const base = { ...DEFAULT, noiseType: nt, seed: +seed, widthIn: 7, heightIn: 10, nx: 200, nz: 286, anatomy: style, anatomyAmount: 1 };
const h0 = generateHeightmap(base).heights;
console.log(`${style} on ${nt}, seed ${seed}`);
for (const c of ANATOMY_CONTROLS) {
  if (!controlApplies(c, base)) continue;
  const v = c.shape ? c.min : c.max, h = generateHeightmap({ ...base, [c.key]: v }).heights;
  let q = 0, m = 0; for (let i = 0; i < h.length; i++) { const d = h[i] - h0[i]; q += d * d; m = Math.max(m, Math.abs(d)); }
  console.log(`  ${c.label.padEnd(15)} gain ${c.gain ?? '-'} ${String(+v.toFixed(3)).padEnd(6)} rms ${Math.sqrt(q / h.length).toFixed(3)} in  max ${m.toFixed(2)} in`);
}
