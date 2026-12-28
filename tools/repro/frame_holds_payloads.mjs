// frame-holds-shape live check: the T1 [Send] frame payload (framePayload + frameSeedGeometry with the record, the
// exact pure calls frameSendPayload makes) and the app's own laid outline at other board sizes, without a browser.
//   node tools/repro/frame_holds_payloads.mjs <html root> <out.json> <cases.json>
//   cases: [{key, rec, W, H, then: [[W2, H2], ...]}]   (rec = a raw frame record)
// <html root> picks the code: the branch's own, or an origin/main worktree's for the "before" payload.
import { writeFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const [ROOT, OUT, CASES] = process.argv.slice(2);
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const FRAME_DEFS = (await imp('data/frame-defs.js')).default;
const { normalizeFrameRecord, framePayload, findFrameTemplate } = await imp('core/frame-record.js');
const { frameCutProfile } = await imp('editor/editor-frame-profile.js');
const { frameSeedGeometry } = await imp('editor/frame-handles.js');

/** The outline as the app lays it, in Fusion sketch inches (F(p) = [x - W/2, H/2 - y]). */
function lays(rec, W, H) {
  const p = frameCutProfile(FRAME_DEFS, rec, { widthIn: W, heightIn: H });
  return p.primitives.map((q, i) => (q.type === 'A'
    ? { i, type: 'A', cx: q.cx - W / 2, cy: H / 2 - q.cy, r: q.rx }
    : { i, type: q.type, p0: q.p0 && [q.p0.x - W / 2, H / 2 - q.p0.y], p1: q.p1 && [q.p1.x - W / 2, H / 2 - q.p1.y] }));
}

const out = {};
for (const c of JSON.parse(readFileSync(CASES, 'utf8'))) {
  const rec = normalizeFrameRecord(c.rec);
  const payload = framePayload(FRAME_DEFS, rec);
  const prof = frameCutProfile(FRAME_DEFS, rec, { widthIn: c.W, heightIn: c.H });
  payload.seedGeometry = frameSeedGeometry(findFrameTemplate(FRAME_DEFS, rec.templateId), prof, c.W, c.H, rec);
  out[c.key] = { W: c.W, H: c.H, payload, lays: { [`${c.W}x${c.H}`]: lays(rec, c.W, c.H) } };
  for (const [W, H] of c.then || []) out[c.key].lays[`${W}x${H}`] = lays(rec, W, H);
}
writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log('wrote', OUT, Object.keys(out));
