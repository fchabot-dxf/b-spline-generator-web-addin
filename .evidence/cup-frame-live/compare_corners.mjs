// App inner mitre corners vs Fusion's resolved inner corners (from <case>_result.json), 9x12, inches.
import { readFileSync } from 'node:fs';
import FRAME_DEFS from '../../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { frameCutProfile, frameInnerProfile, frameMiters } from '../../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
const EV = new URL('.', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const P = JSON.parse(readFileSync(EV + 'payloads.json', 'utf8'));
for (const c of ['goblet', 'tulip', 'martini', 'toggle']) {
  const rec = P[c].record, b = { widthIn: 9, heightIn: 12 };
  const o = frameCutProfile(FRAME_DEFS, rec, b), i = frameInnerProfile(FRAME_DEFS, rec, b);
  const app = frameMiters(o.primitives, i.primitives).map((m) => [m.inner.x - 4.5, -(m.inner.y - 6)]);
  const R = JSON.parse(readFileSync(EV + c + '_result.json', 'utf8'));
  let worst = 0;
  for (const l of R.corners) {
    const m = l.match(/CORNER (\w+): resolved \S+ at \(([-\d.]+), ([-\d.]+)\)/); if (!m) continue;
    const f = [Number(m[2]) / 2.54, Number(m[3]) / 2.54];
    const d = Math.min(...app.map((a) => Math.hypot(a[0] - f[0], a[1] - f[1])));
    worst = Math.max(worst, d);
  }
  console.log(c, 'corners', R.corners.length, 'worst app-vs-Fusion inner corner (in, Fusion log is 3 decimals of cm):', worst.toFixed(4));
}
