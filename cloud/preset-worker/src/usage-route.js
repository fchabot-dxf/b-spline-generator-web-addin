// The owner's usage log (Fred 2026-12-31: "a logger that logs all my button presses so we know what I reach for").
// The app (main/usage-log.js) appends batches of control events per device; tools/usage-report.mjs reads them back.
//
//   PUT /usage/<deviceId>   body { label, events: [{ n, t, kind, id, label, panel, tier, view, w }] }  -> { ok, stored, added }
//   GET /usage/<deviceId>   -> { deviceId, label, events }          GET /usage -> { devices: [{ deviceId, label, count }] }
//
// Both need the edit password (edit-gate.js EDIT_GATE.readPaths / methods). Stored in the PRESETS namespace under
// 'usage::<deviceId>' -- a key the project index never lists (it is not indexed). An event number `n` at or below the
// stored last one is dropped (a retried upload adds nothing twice); the log keeps the newest USAGE_ROUTE.cap events.
import { readBoundedBody } from './body.js';

export const USAGE_ROUTE = Object.freeze({
  prefix: 'usage::',
  cap: 20000,
  maxBatch: 5000,
  deviceId: /^[a-z0-9-]{8,40}$/,
  maxLabel: 40,
});

/** A usage log is not a project: the project index hides it. */
export const isUsageKey = (key) => key.startsWith(USAGE_ROUTE.prefix);

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const str = (v, n) => String(v == null ? '' : v).slice(0, n);

/** One incoming event, trimmed to the declared fields (null = not an event). Values are never kept. */
function cleanEvent(e) {
  if (!e || !num(e.n) || !num(e.t)) return null;
  return { n: e.n, t: e.t, kind: e.kind === 'change' ? 'change' : 'tap', id: str(e.id, 80), label: str(e.label, 60), panel: str(e.panel, 40), tier: e.tier === 'full' ? 'full' : 'easy', view: str(e.view, 12), w: num(e.w) ? e.w : 0 };
}

/** null for any URL that is not /usage; else the Response. `json(obj, status)` = the worker's helper. */
export async function handleUsage(request, env, method, path, json) {
  const m = path.match(/^\/usage(?:\/([^/]+))?$/);
  if (!m) return null;
  const id = m[1] ? decodeURIComponent(m[1]) : null;
  if (!id) {
    if (method !== 'GET') return json({ error: 'method not allowed' }, 405);
    const { keys } = await env.PRESETS.list({ prefix: USAGE_ROUTE.prefix });
    const devices = [];
    for (const k of keys) {
      const doc = JSON.parse((await env.PRESETS.get(k.name)) || '{}');
      devices.push({ deviceId: k.name.slice(USAGE_ROUTE.prefix.length), label: doc.label || '', count: (doc.events || []).length });
    }
    return json({ devices });
  }
  if (!USAGE_ROUTE.deviceId.test(id)) return json({ error: 'bad device id' }, 400);
  const key = USAGE_ROUTE.prefix + id;
  if (method === 'GET') {
    const raw = await env.PRESETS.get(key);
    if (raw === null) return json({ error: 'not found' }, 404);
    return json({ deviceId: id, ...JSON.parse(raw) });
  }
  if (method === 'PUT') {
    const r = await readBoundedBody(request); if (r.error) return r.error;
    let body;
    try { body = JSON.parse(r.body); } catch { return json({ error: 'invalid JSON' }, 400); }
    if (!body || !Array.isArray(body.events)) return json({ error: 'expected { events: [...] }' }, 400);
    if (body.events.length > USAGE_ROUTE.maxBatch) return json({ error: 'too many events in one batch', max: USAGE_ROUTE.maxBatch }, 413);
    const raw = await env.PRESETS.get(key);
    const doc = raw ? JSON.parse(raw) : { label: '', events: [] };
    const last = doc.events.length ? doc.events[doc.events.length - 1].n : 0;
    const add = body.events.map(cleanEvent).filter((e) => e && e.n > last).sort((a, b) => a.n - b.n);
    doc.events = doc.events.concat(add).slice(-USAGE_ROUTE.cap);
    doc.label = str(body.label, USAGE_ROUTE.maxLabel) || doc.label;
    doc.savedAt = Date.now();
    await env.PRESETS.put(key, JSON.stringify(doc), { metadata: { savedAt: doc.savedAt, size: doc.events.length } });
    return json({ ok: true, stored: doc.events.length, added: add.length });
  }
  return json({ error: 'method not allowed' }, 405);
}
